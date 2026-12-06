using Microsoft.UI;
using Microsoft.UI.Windowing;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Windows.Graphics;

namespace Booklit.Windows;

public sealed partial class MainWindow : Window
{
    public static MainWindow? Shell { get; private set; }

    public MainWindow()
    {
        InitializeComponent();
        Shell = this;

        ExtendsContentIntoTitleBar = true;
        SetTitleBar(TitleBarArea);

        // Paper-coloured title bar buttons, whatever the system theme is.
        if (AppWindowTitleBar.IsCustomizationSupported())
        {
            AppWindow.TitleBar.ButtonBackgroundColor = Colors.Transparent;
            AppWindow.TitleBar.ButtonForegroundColor = global::Windows.UI.Color.FromArgb(255, 0x1B, 0x17, 0x12);
            AppWindow.TitleBar.ButtonHoverBackgroundColor = global::Windows.UI.Color.FromArgb(255, 0xE7, 0xDE, 0xCE);
        }

        var area = DisplayArea.GetFromWindowId(AppWindow.Id, DisplayAreaFallback.Primary);
        var width = 1180;
        var height = 800;
        AppWindow.MoveAndResize(new RectInt32(
            (area.WorkArea.Width - width) / 2,
            (area.WorkArea.Height - height) / 2,
            width,
            height));

        if (Api().IsSignedIn)
        {
            ShowApp();
        }
        else
        {
            ShowAuth();
        }
    }

    private static ApiClient Api() => App.Api;

    public void ShowAuth()
    {
        StatusLabel.Text = "signed out";
        ReaderName.Text = "Not signed in";
        ReaderHandle.Text = "";
        ContentFrame.Navigate(typeof(AuthPage));
    }

    public void ShowApp()
    {
        ReaderName.Text = CurrentReader?.DisplayName ?? "Reader";
        ReaderHandle.Text = CurrentReader is { } reader ? $"@{reader.Username}" : "";
        StatusLabel.Text = "synced";
        ContentFrame.Navigate(typeof(TodayPage));
    }

    public Reader? CurrentReader { get; private set; }

    public void SetReader(Reader? reader)
    {
        CurrentReader = reader;
        if (reader is not null)
        {
            ReaderName.Text = reader.DisplayName;
            ReaderHandle.Text = $"@{reader.Username} · {reader.StreakCount}-day streak";
        }
    }

    public void Navigate(Type page)
    {
        if (ContentFrame.CurrentSourcePageType != page)
        {
            ContentFrame.Navigate(page);
        }
    }

    private void TodayNav_Click(object sender, RoutedEventArgs e) => GuardedNavigate(typeof(TodayPage));
    private void LibraryNav_Click(object sender, RoutedEventArgs e) => GuardedNavigate(typeof(LibraryPage));
    private void FeedNav_Click(object sender, RoutedEventArgs e) => GuardedNavigate(typeof(FeedPage));
    private void ProfileNav_Click(object sender, RoutedEventArgs e) => GuardedNavigate(typeof(ProfilePage));

    private void GuardedNavigate(Type page)
    {
        if (!Api().IsSignedIn)
        {
            ShowAuth();
            return;
        }
        Navigate(page);
    }
}
