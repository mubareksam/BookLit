using System;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using Windows.Graphics.Imaging;
using Windows.Media.Capture;
using Windows.Media.MediaProperties;
using Windows.Media.Ocr;
using Windows.Storage.Streams;

namespace Booklit.Windows;

/// <summary>
/// One scan of one page, reduced to numbers.
///
/// The photograph never leaves the machine. What travels to the server is the
/// text the camera could read, plus five measurements of the page itself, so a
/// screenshot of a page cannot pass as the page.
///
/// The measurements are the same five the website computes in
/// <c>src/lib/domain/ocrService.ts</c> and the phone computes in
/// <c>PageScanner.kt</c>: gutter depth, edge evenness, glare, and how much the
/// baselines fan across the frame. Desktop apps have no camera entitlement
/// problems — Windows.Media.Capture works for unpackaged apps — but the privacy
/// setting "Let desktop apps access your camera" can still be off, and when it
/// is, this says so instead of pretending the session was scanned.
/// </summary>
public sealed record PageScan(
    int? DetectedPage,
    string Text,
    double Confidence,
    int PagePlanes,
    double SpineCurvature,
    double EdgeFlatness,
    double GlareRatio,
    double TextLineSkew)
{
    public const string UnavailableMessage =
        "The camera could not be opened. Windows needs the setting \"Let desktop apps access your camera\" " +
        "switched on (Settings → Privacy & security → Camera). Until then a session is logged, not verified.";

    /// <summary>
    /// Reads an ISBN out of the text on a book's back cover.
    ///
    /// The barcode itself is not text, but the ISBN is always printed beside it
    /// and the same recogniser reads it. Only a number with a valid ISBN-10 or
    /// ISBN-13 checksum is accepted, so a price or a publisher code cannot be
    /// mistaken for a book.
    /// </summary>
    public static string? FindIsbn(string? text)
    {
        if (string.IsNullOrWhiteSpace(text)) return null;
        foreach (System.Text.RegularExpressions.Match match in
            System.Text.RegularExpressions.Regex.Matches(
                text,
                @"(?:97[89][\s-]?)?[0-9][0-9\s-]{8,16}[0-9Xx]"))
        {
            var digits = new string(match.Value.Where(ch => char.IsDigit(ch) || ch is 'X' or 'x').ToArray())
                .ToUpperInvariant();
            if (IsIsbn13(digits) || IsIsbn10(digits)) return digits;
        }
        return null;
    }

    private static bool IsIsbn13(string value)
    {
        if (value.Length != 13 || !value.All(char.IsDigit)) return false;
        var sum = 0;
        for (var i = 0; i < 12; i++)
        {
            sum += (value[i] - '0') * (i % 2 == 0 ? 1 : 3);
        }
        return (10 - sum % 10) % 10 == value[12] - '0';
    }

    private static bool IsIsbn10(string value)
    {
        if (value.Length != 10) return false;
        var sum = 0;
        for (var i = 0; i < 10; i++)
        {
            var digit = value[i] switch
            {
                'X' => 10,
                _ when char.IsDigit(value[i]) => value[i] - '0',
                _ => -1,
            };
            if (digit < 0) return false;
            sum += (10 - i) * digit;
        }
        return sum % 11 == 0;
    }

    /// <summary>
    /// Take one frame and read it.
    ///
    /// Returns null when there is no camera or Windows refuses it; the caller
    /// shows <see cref="UnavailableMessage"/> and keeps the typed-line path,
    /// which is honest evidence but never a scan.
    /// </summary>
    public static async Task<PageScan?> CaptureAsync()
    {
        MediaCapture? capture = null;
        try
        {
            capture = new MediaCapture();
            await capture.InitializeAsync(new MediaCaptureInitializationSettings
            {
                StreamingCaptureMode = StreamingCaptureMode.Video,
                PhotoCaptureSource = PhotoCaptureSource.Photo,
                MemoryPreference = MediaCaptureMemoryPreference.Cpu,
                SharingMode = MediaCaptureSharingMode.ExclusiveControl,
            });

            // Give exposure and focus a moment to settle: a frame grabbed the
            // instant the camera opens is usually grey.
            await Task.Delay(650);

            using var stream = new InMemoryRandomAccessStream();
            await capture.CapturePhotoToStreamAsync(ImageEncodingProperties.CreateJpeg(), stream);
            stream.Seek(0);

            var decoder = await BitmapDecoder.CreateAsync(stream);
            using var frame = await decoder.GetSoftwareBitmapAsync(
                BitmapPixelFormat.Bgra8,
                BitmapAlphaMode.Ignore);

            var text = await ReadTextAsync(frame);
            var geometry = Measure(frame);

            return new PageScan(
                DetectedPage: FindPageNumber(text),
                Text: Trim(text, 700),
                Confidence: text.Length > 40 ? 0.85 : 0.4,
                PagePlanes: geometry.Planes,
                SpineCurvature: geometry.Curvature,
                EdgeFlatness: geometry.Flatness,
                GlareRatio: geometry.Glare,
                TextLineSkew: geometry.Skew);
        }
        catch (Exception)
        {
            return null;
        }
        finally
        {
            capture?.Dispose();
        }
    }

    private static async Task<string> ReadTextAsync(SoftwareBitmap frame)
    {
        try
        {
            var engine = OcrEngine.TryCreateFromUserProfileLanguages();
            if (engine is null) return string.Empty;
            var result = await engine.RecognizeAsync(frame);
            return Regex.Replace(result.Text, "\\s+", " ").Trim();
        }
        catch (Exception)
        {
            return string.Empty;
        }
    }

    private static int? FindPageNumber(string text)
    {
        foreach (Match match in Regex.Matches(text, @"(?<![\d])([1-9]\d{0,3})(?![\d])"))
        {
            if (int.TryParse(match.Value, out var value) && value is > 0 and <= 4000) return value;
        }
        return null;
    }

    private static string Trim(string value, int length) =>
        value.Length <= length ? value : value[..length];

    private readonly record struct Geometry(
        int Planes, double Curvature, double Flatness, double Glare, double Skew);

    /// <summary>
    /// The five numbers. A page of an open book darkens toward the gutter and its
    /// lines of type climb or fall across the frame; a monitor is evenly lit with
    /// level baselines.
    /// </summary>
    private static Geometry Measure(SoftwareBitmap frame)
    {
        var width = Math.Min(200, frame.PixelWidth);
        var height = Math.Max(120, frame.PixelHeight * width / Math.Max(1, frame.PixelWidth));

        // Scale by decoding again at the right size would need a second decoder;
        // sampling the source directly is enough for a profile.
        var source = new byte[frame.PixelWidth * frame.PixelHeight * 4];
        // `Windows` alone resolves to Booklit.Windows here, so the WinRT buffer is
        // named in full. It is not IDisposable in the .NET 8 projection.
        var buffer = new global::Windows.Storage.Streams.Buffer((uint)source.Length);
        frame.CopyToBuffer(buffer);
        using (var reader = DataReader.FromBuffer(buffer))
        {
            reader.ReadBytes(source);
        }

        var stepX = Math.Max(1, frame.PixelWidth / width);
        var stepY = Math.Max(1, frame.PixelHeight / height);

        var luma = new double[width * height];
        var glare = 0;
        for (var y = 0; y < height; y++)
        {
            for (var x = 0; x < width; x++)
            {
                var index = ((y * stepY) * frame.PixelWidth + (x * stepX)) * 4;
                var b = source[index];
                var g = source[index + 1];
                var r = source[index + 2];
                var value = 0.2126 * r + 0.7152 * g + 0.0722 * b;
                luma[y * width + x] = value;
                if (value > 246) glare++;
            }
        }

        var top = (int)(height * 0.15);
        var bottom = (int)(height * 0.85);
        var column = new double[width];
        for (var x = 0; x < width; x++)
        {
            var sum = 0.0;
            for (var y = top; y < bottom; y++) sum += luma[y * width + x];
            column[x] = sum / Math.Max(1, bottom - top);
        }

        var gutterMin = double.MaxValue;
        for (var x = (int)(width * 0.3); x < (int)(width * 0.7); x++)
        {
            var smoothed = (column[Math.Max(0, x - 2)] + column[x] + column[Math.Min(width - 1, x + 2)]) / 3.0;
            if (smoothed < gutterMin) gutterMin = smoothed;
        }

        double Band(double from, double to)
        {
            var sum = 0.0;
            var count = 0;
            for (var x = (int)(width * from); x < (int)(width * to); x++)
            {
                sum += column[x];
                count++;
            }
            return sum / Math.Max(1, count);
        }

        var leftEdge = Band(0.05, 0.2);
        var rightEdge = Band(0.8, 0.95);
        var sides = (leftEdge + rightEdge) / 2.0;
        var depth = sides > 1 ? Math.Max(0, (sides - gutterMin) / sides) : 0;
        var planes = depth > 0.05 ? 2 : 1;
        var curvature = Math.Min(1, depth / 0.35);

        const int strips = 10;
        var peaks = new System.Collections.Generic.List<double>();
        for (var strip = 0; strip < strips; strip++)
        {
            var x0 = width * strip / strips + 4;
            var x1 = width * (strip + 1) / strips - 4;
            if (x1 <= x0) continue;
            var bestRow = -1;
            var bestDark = double.MaxValue;
            for (var y = top; y < bottom; y += 2)
            {
                var sum = 0.0;
                for (var x = x0; x < x1; x++) sum += luma[y * width + x];
                var mean = sum / (x1 - x0);
                if (mean < bestDark)
                {
                    bestDark = mean;
                    bestRow = y;
                }
            }
            if (bestRow >= 0) peaks.Add((double)bestRow / height);
        }

        var skew = 0.0;
        if (peaks.Count >= 4)
        {
            var mean = 0.0;
            foreach (var peak in peaks) mean += peak;
            mean /= peaks.Count;
            var variance = 0.0;
            foreach (var peak in peaks) variance += (peak - mean) * (peak - mean);
            variance /= peaks.Count;
            skew = Math.Min(1, Math.Sqrt(variance) / 0.06);
        }

        var edgeVariance = (Math.Abs(leftEdge - sides) + Math.Abs(rightEdge - sides)) / Math.Max(1, sides * 2);
        var flatness = Math.Min(1, edgeVariance / 0.12);

        double Round(double value) => Math.Round(value * 1000) / 1000.0;

        return new Geometry(
            planes,
            Round(curvature),
            Round(flatness),
            Round((double)glare / (width * height)),
            Round(skew));
    }
}
