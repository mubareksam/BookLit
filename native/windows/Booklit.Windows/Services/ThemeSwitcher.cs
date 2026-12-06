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

    private static readonly string _file = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "Booklit",
        "appearance.txt");

    private static readonly Dictionary<string, (Color Paper, Color Ink)> Palette = new()
    {
        //                                       light                  dark
        ["PaperBrush"] = (Hex(0xFBF7EF), Hex(0x12100C)),
        ["SurfaceBrush"] = (Hex(0xFFFDF8), Hex(0x18150F)),
        ["SurfaceAltBrush"] = (Hex(0xF5EFE3), Hex(0x211C14)),
        ["LineBrush"] = (Hex(0xE7DECE), Hex(0x2C261C)),
        ["LineStrongBrush"] = (Hex(0xD6CAB6), Hex(0x3A3324)),
        ["InkBrush"] = (Hex(0x1B1712), Hex(0xF2EBDC)),
        ["InkSoftBrush"] = (Hex(0x5B5347), Hex(0xC9BFAC)),
        ["InkMuteBrush"] = (Hex(0x8A7F6E), Hex(0x9A8F7B)),
        ["AccentBrush"] = (Hex(0x2F6B57), Hex(0x74BCA1)),
        ["AccentDeepBrush"] = (Hex(0x204738), Hex(0xA9DDC5)),
        ["AccentSoftBrush"] = (Hex(0xD7E8E0), Hex(0x223229)),
        ["OnAccentBrush"] = (Hex(0xFBF7EF), Hex(0x12100C)),
        ["WarnBrush"] = (Hex(0xB4761F), Hex(0xE0A860)),
        ["DangerBrush"] = (Hex(0xA33A2A), Hex(0xE48D7B)),
    };

    public static string Mode { get; private set; } = System;

    public static bool IsDark { get; private set; }

    /// <summary>Reads the stored choice. Called before the first window is built.</summary>
    public static string Load()
    {
        try
        {
            if (File.Exists(_file))
            {
                var mode = File.ReadAllText(_file).Trim().ToLowerInvariant();
                if (mode is System or Light or Dark) return mode;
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
        Mode = mode is System or Light or Dark ? mode : System;
        var systemDark = Application.Current?.RequestedTheme == ApplicationTheme.Dark;
        IsDark = Mode == Dark || (Mode == System && systemDark);

        if (Application.Current?.Resources is { } resources)
        {
            foreach (var (key, value) in Palette)
            {
                if (resources.TryGetValue(key, out var resource) && resource is SolidColorBrush brush)
                {
                    brush.Color = IsDark ? value.Ink : value.Paper;
                }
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
