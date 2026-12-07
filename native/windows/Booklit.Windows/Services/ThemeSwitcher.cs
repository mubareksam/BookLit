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
    /// Every brush in Theme.xaml, in all four stocks: Warm Paper, Night Reading,
    /// Eye-Care and Paper/E-Ink. The order is (paper stock, nigh stock, sepia,
    /// e-ink) so a run of values reads like a column of the same ink on four
    /// different papers.
    /// </summary>
    private static readonly Dictionary<string, (Color Paper, Color Night, Color Sepia, Color Eink)> Palette = new()
    {
        ["PaperBrush"] = (Hex(0xFBF7EF), Hex(0x12100C), Hex(0xF2E4CB), Hex(0xF4F4F1)),
        ["SurfaceBrush"] = (Hex(0xFFFDF8), Hex(0x18150F), Hex(0xF7ECD8), Hex(0xFAFAF8)),
        ["SurfaceAltBrush"] = (Hex(0xF5EFE3), Hex(0x211C14), Hex(0xEBDCC0), Hex(0xEEEEEA)),
        ["LineBrush"] = (Hex(0xE7DECE), Hex(0x2C261C), Hex(0xDDCAA8), Hex(0xC9C9C2)),
        ["LineStrongBrush"] = (Hex(0xD6CAB6), Hex(0x3A3324), Hex(0xC9B28C), Hex(0x9A9A92)),
        ["InkBrush"] = (Hex(0x1B1712), Hex(0xF2EBDC), Hex(0x3B2E1F), Hex(0x14140F)),
        ["InkSoftBrush"] = (Hex(0x5B5347), Hex(0xC9BFAC), Hex(0x6B5943), Hex(0x43433C)),
        ["InkMuteBrush"] = (Hex(0x8A7F6E), Hex(0x9A8F7B), Hex(0x8D7A61), Hex(0x6A6A61)),
        ["AccentBrush"] = (Hex(0x2F6B57), Hex(0x74BCA1), Hex(0x7A5A2A), Hex(0x14140F)),
        ["AccentDeepBrush"] = (Hex(0x204738), Hex(0xA9DDC5), Hex(0x5C421C), Hex(0x000000)),
        ["AccentSoftBrush"] = (Hex(0xD7E8E0), Hex(0x223229), Hex(0xE6D3AD), Hex(0xE6E6E1)),
        ["OnAccentBrush"] = (Hex(0xFBF7EF), Hex(0x12100C), Hex(0xF7ECD8), Hex(0xFAFAF8)),
        ["WarnBrush"] = (Hex(0xB4761F), Hex(0xE0A860), Hex(0x8A5F1C), Hex(0x43433C)),
        ["DangerBrush"] = (Hex(0xA33A2A), Hex(0xE48D7B), Hex(0x8C3A2A), Hex(0x14140F)),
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
