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

        // The window always opens onto the app. Without a session it is a guest
        // shelf: readable, but nothing is saved until the reader signs in.
        ShowApp();
        _ = CheckServerAsync();
    }

    /// <summary>
    /// A build pointed at a dead host cannot sign in, so the first thing the
    /// window does is ask the address whether it is awake.
    /// </summary>
    public async Task CheckServerAsync()
    {
        var reachable = await Api().ProbeAsync();
        OfflineBanner.Visibility = reachable ? Visibility.Collapsed : Visibility.Visible;
        OfflineText.Text = $"No answer from {Api().HostLabel}. Set the Booklit address to sign in.";
        if (!reachable)
        {
            StatusLabel.Text = "no server";
        }
    }

    private void FixServer_Click(object sender, RoutedEventArgs e) => ShowAuth();

    private static ApiClient Api() => App.Api;

    public void ShowAuth()
    {
        StatusLabel.Text = "signed out";
        ContentFrame.Navigate(typeof(AuthPage));
    }

    /// <summary>Keeps the rail in step with the session, sign-in or out.</summary>
    public void RefreshAccount()
    {
        if (Api().IsSignedIn)
        {
            AccountButton.Content = "Account & recovery";
            StatusLabel.Text = "synced";
        }
        else
        {
            AccountButton.Content = "Sign in / create account";
            ReaderName.Text = "Not signed in";
            ReaderHandle.Text = "You can look around without one";
            StatusLabel.Text = "guest";
        }
    }

    public void ShowApp()
    {
        RefreshAccount();
        _ = CheckServerAsync();
        if (!Api().IsSignedIn)
        {
            ContentFrame.Navigate(typeof(TodayPage));
            return;
        }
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

    private void GuardedNavigate(Type page) => Navigate(page);

    private void Account_Click(object sender, RoutedEventArgs e)
    {
        if (Api().IsSignedIn)
        {
            Navigate(typeof(ProfilePage));
            return;
        }
        ShowAuth();
    }
}
