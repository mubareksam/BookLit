using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Media;
using Windows.UI;

namespace Booklit.Windows;

/// <summary>
/// Dark stock, without a second set of XAML.
///
/// Every brush in Theme.xaml is a <see cref="SolidColorBrush"/>, and a
/// StaticResource reference holds the brush object itself, not a copy of its
/// colour. So the whole app can change stock by rewriting those colours in
/// place: no torn-down view tree, no flash, and every page written before this
/// existed picks it up for free.
/// </summary>
public static class ThemeSwitcher
{
    public const string System = "system";
    public const string Light = "light";
    public const string Dark = "dark";
    /// <summary>Eye-care: the same paper, aged — lower contrast, warmer amber.</summary>
    public const string Sepia = "sepia";
    /// <summary>Paper / E-Ink: black on off-white, no texture, no shadows.</summary>
    public const string Eink = "eink";

    private static readonly string _file = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "Booklit",
        "appearance.txt");

    /// <summary>
    /// Every brush in Theme.xaml, in all four stocks: Chalk Folio, Night Reading,
    /// Eye-Care and Paper/E-Ink. The order is (day stock, night stock, sepia,
    /// e-ink) so a run of values reads like a column of the same ink on four
    /// different papers. The same hexes are in globals.css and Theme.kt;
    /// `scripts/verify-design.ts` fails the build if any of the three drifts.
    /// </summary>
    private static readonly Dictionary<string, (Color Paper, Color Night, Color Sepia, Color Eink)> Palette = new()
    {
        ["PaperBrush"] = (Hex(0xF3EFE6), Hex(0x0F1216), Hex(0xF1E3C8), Hex(0xF4F4F1)),
        ["SurfaceBrush"] = (Hex(0xFEFCF7), Hex(0x161B21), Hex(0xF8EEDC), Hex(0xFAFAF8)),
        ["SurfaceAltBrush"] = (Hex(0xE9E3D6), Hex(0x1E242C), Hex(0xE9D9BB), Hex(0xEEEEEA)),
        ["LineBrush"] = (Hex(0xDBD3C3), Hex(0x2A323C), Hex(0xDCC8A5), Hex(0xC9C9C2)),
        ["LineStrongBrush"] = (Hex(0xC2B7A2), Hex(0x3A4552), Hex(0xC6B088), Hex(0x9A9A92)),
        ["InkBrush"] = (Hex(0x15181D), Hex(0xEDE7DA), Hex(0x2F2A20), Hex(0x14140F)),
        ["InkSoftBrush"] = (Hex(0x4C525B), Hex(0xBFC5CD), Hex(0x63563F), Hex(0x43433C)),
        ["InkMuteBrush"] = (Hex(0x7C828C), Hex(0x8E95A0), Hex(0x8B7C60), Hex(0x6A6A61)),
        ["AccentBrush"] = (Hex(0x1E4E63), Hex(0x7FB2C6), Hex(0x7A5320), Hex(0x14140F)),
        ["AccentDeepBrush"] = (Hex(0x143845), Hex(0xA3CCDB), Hex(0x5A3C14), Hex(0x000000)),
        ["AccentSoftBrush"] = (Hex(0xDCE9EE), Hex(0x1B333D), Hex(0xE8D3A9), Hex(0xE6E6E1)),
        ["OnAccentBrush"] = (Hex(0xF6F2E9), Hex(0x0B1418), Hex(0xF8EEDC), Hex(0xFAFAF8)),
        ["BrassBrush"] = (Hex(0xA97C26), Hex(0xD7B166), Hex(0x8C6A24), Hex(0x14140F)),
        ["BrassSoftBrush"] = (Hex(0xF0E3C6), Hex(0x33280F), Hex(0xE4D2A8), Hex(0xE6E6E1)),
        ["WarnBrush"] = (Hex(0xA8741E), Hex(0xDDA95C), Hex(0x8A5F1C), Hex(0x43433C)),
        ["DangerBrush"] = (Hex(0x9A3B2E), Hex(0xE08D7C), Hex(0x8C3A2A), Hex(0x14140F)),
    };

    public static string Mode { get; private set; } = System;

    public static bool IsDark { get; private set; }

    /// <summary>True when the flat Paper/E-Ink stock is in use.</summary>
    public static bool IsEink { get; private set; }

    /// <summary>Reads the stored choice. Called before the first window is built.</summary>
    public static string Load()
    {
        try
        {
            if (File.Exists(_file))
            {
                var mode = File.ReadAllText(_file).Trim().ToLowerInvariant();
                if (mode is System or Light or Dark or Sepia or Eink) return mode;
            }
        }
        catch
        {
            // A choice that cannot be read is not a reason to fail to start.
        }
        return System;
    }

    public static void Save(string mode)
    {
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(_file)!);
            File.WriteAllText(_file, mode);
        }
        catch
        {
            // Persisting the choice is a nicety; wearing it is not.
        }
    }

    public static void Apply(string mode)
    {
        Mode = mode is System or Light or Dark or Sepia or Eink ? mode : System;
        var systemDark = Application.Current?.RequestedTheme == ApplicationTheme.Dark;
        var resolved = Mode == System ? (systemDark ? Dark : Light) : Mode;
        IsDark = resolved == Dark;
        IsEink = resolved == Eink;

        if (Application.Current?.Resources is { } resources)
        {
            foreach (var (key, value) in Palette)
            {
                if (resources.TryGetValue(key, out var resource) && resource is SolidColorBrush brush)
                {
                    brush.Color = resolved switch
                    {
                        Dark => value.Night,
                        Sepia => value.Sepia,
                        Eink => value.Eink,
                        _ => value.Paper,
                    };
                }
            }

            // An e-ink panel renders the paper texture as grey smudge, and the
            // identity survives without it: rules and type carry the hierarchy.
            if (resources.TryGetValue("PaperTexture", out var texture) && texture is ImageBrush paper)
            {
                paper.Opacity = IsEink ? 0 : 0.85;
            }
        }

        MainWindow.Shell?.ApplyWindowChrome();
    }

    public static void Set(string mode)
    {
        Save(mode);
        Apply(mode);
    }

    private static Color Hex(uint rgb) => Color.FromArgb(
        255,
        (byte)((rgb >> 16) & 0xFF),
        (byte)((rgb >> 8) & 0xFF),
        (byte)(rgb & 0xFF));
}
