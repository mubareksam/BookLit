using Microsoft.UI;
using Microsoft.UI.Dispatching;
using Microsoft.UI.Windowing;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Windows.Graphics;

namespace Booklit.Windows;

public sealed partial class MainWindow : Window
{
    public static MainWindow? Shell { get; private set; }

    private readonly DispatcherTimer _clockTick = new() { Interval = TimeSpan.FromSeconds(1) };

    public MainWindow()
    {
        InitializeComponent();
        Shell = this;

        ExtendsContentIntoTitleBar = true;
        SetTitleBar(TitleBarArea);

        // Paper or dark stock, decided before the first frame is drawn.
        ThemeSwitcher.Apply(ThemeSwitcher.Load());
        ApplyWindowChrome();

        // The session bar keeps its own clock: one tick a second, only while a
        // session is running.
        _clockTick.Tick += (_, _) =>
        {
            SessionRunner.Current?.Tick(DateTimeOffset.Now);
            UpdateSessionBar();
        };

        // Losing focus is the desktop's way of walking away from the book.
        Activated += (_, args) =>
        {
            SessionRunner.Current?.NoteForeground(
                args.WindowActivationState != WindowActivationState.Deactivated);
        };
        SessionRunner.Changed += () =>
        {
            DispatcherQueue.TryEnqueue(() =>
            {
                UpdateSessionBar();
                if (SessionRunner.Active) _clockTick.Start();
                else _clockTick.Stop();
            });
        };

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

    /// <summary>Title-bar chrome follows the stock, so dark paper gets light buttons.</summary>
    public void ApplyWindowChrome()
    {
        if (!AppWindowTitleBar.IsCustomizationSupported()) return;
        var dark = ThemeSwitcher.IsDark;
        AppWindow.TitleBar.ButtonBackgroundColor = Colors.Transparent;
        AppWindow.TitleBar.ButtonForegroundColor = dark
            ? global::Windows.UI.Color.FromArgb(255, 0xF2, 0xEB, 0xDC)
            : global::Windows.UI.Color.FromArgb(255, 0x1B, 0x17, 0x12);
        AppWindow.TitleBar.ButtonHoverBackgroundColor = dark
            ? global::Windows.UI.Color.FromArgb(255, 0x2C, 0x26, 0x1C)
            : global::Windows.UI.Color.FromArgb(255, 0xE7, 0xDE, 0xCE);
        AppWindow.TitleBar.ButtonHoverForegroundColor = dark
            ? global::Windows.UI.Color.FromArgb(255, 0xF2, 0xEB, 0xDC)
            : global::Windows.UI.Color.FromArgb(255, 0x1B, 0x17, 0x12);
    }

    private void FixServer_Click(object sender, RoutedEventArgs e) => ShowAuth();

    /// <summary>Shows or hides the running-session bar and keeps its label honest.</summary>
    public void ShowSessionBar() => UpdateSessionBar();

    private void UpdateSessionBar()
    {
        if (SessionRunner.Current is not { } live)
        {
            SessionBar.Visibility = Visibility.Collapsed;
            return;
        }
        var wasHidden = SessionBar.Visibility != Visibility.Visible;
        SessionBar.Visibility = Visibility.Visible;
        SessionBook.Text = $"{live.Book.Title} · from page {live.StartPage}";
        SessionClock.Text = live.IsEreader
            ? $"{live.ClockLabel} · {live.CreditedMinutes:0.0} min credited · {live.PageTurns.Count} pages turned"
                + (live.ProbeOpen ? $" · turn the page within {live.ProbeSecondsLeft}s" : string.Empty)
                + (live.SealNote is { } note ? $" · {note}" : string.Empty)
            : $"{live.ClockLabel} · {live.Minutes:0.0} min on the clock";
        TurnPageButton.Visibility = live.IsEreader ? Visibility.Visible : Visibility.Collapsed;
        if (wasHidden) _clockTick.Start();
    }

    private async void FinishSession_Click(object sender, RoutedEventArgs e)
    {
        await SessionDialog.FinishAsync(ContentFrame.XamlRoot, onSaved: async () =>
        {
            // Re-open the page that is showing so its numbers move with the session.
            if (ContentFrame.CurrentSourcePageType is { } page)
            {
                ContentFrame.Navigate(page);
            }
            await Task.CompletedTask;
        });
        UpdateSessionBar();
    }

    private void TurnPage_Click(object sender, RoutedEventArgs e)
    {
        SessionRunner.Current?.TurnPage();
        UpdateSessionBar();
    }

    private void DiscardSession_Click(object sender, RoutedEventArgs e)
    {
        SessionRunner.Cancel();
        UpdateSessionBar();
        StatusLabel.Text = "session thrown away";
    }

    private void Appearance_Click(object sender, RoutedEventArgs e)
    {
        if (sender is not FrameworkElement { Tag: string mode }) return;
        ThemeSwitcher.Set(mode);
        StatusLabel.Text = mode switch
        {
            ThemeSwitcher.Dark => "night reading",
            ThemeSwitcher.Light => "warm paper",
            ThemeSwitcher.Sepia => "eye-care",
            ThemeSwitcher.Eink => "paper · e-ink",
            _ => "following the system",
        };
    }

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
        UpdatePageHeading(page);
    }

    /// <summary>
    /// The running head names the page you are on, so the desktop masthead says
    /// where you are without a second title inside every page.
    /// </summary>
    private void UpdatePageHeading(Type page)
    {
        PageHeading.Text = page switch
        {
            var t when t == typeof(TodayPage) => "Today",
            var t when t == typeof(LibraryPage) => "Library",
            var t when t == typeof(PilePage) => "To read",
            var t when t == typeof(SessionsPage) => "Sessions",
            var t when t == typeof(AnalyticsPage) => "Analytics",
            var t when t == typeof(NotesPage) => "Notes",
            var t when t == typeof(FeedPage) => "Readers",
            var t when t == typeof(DiscoverPage) => "Discover",
            var t when t == typeof(ArenaPage) => "Arena",
            var t when t == typeof(ProfilePage) => "Profile",
            var t when t == typeof(AuthPage) => "Sign in",
            _ => "Booklit"
        };
    }

    private void TodayNav_Click(object sender, RoutedEventArgs e) => GuardedNavigate(typeof(TodayPage));
    private void LibraryNav_Click(object sender, RoutedEventArgs e) => GuardedNavigate(typeof(LibraryPage));
    private void FeedNav_Click(object sender, RoutedEventArgs e) => GuardedNavigate(typeof(FeedPage));
    private void ProfileNav_Click(object sender, RoutedEventArgs e) => GuardedNavigate(typeof(ProfilePage));
    private void PileNav_Click(object sender, RoutedEventArgs e) => GuardedNavigate(typeof(PilePage));
    private void DiscoverNav_Click(object sender, RoutedEventArgs e) => GuardedNavigate(typeof(DiscoverPage));
    private void ArenaNav_Click(object sender, RoutedEventArgs e) => GuardedNavigate(typeof(ArenaPage));
    private void AnalyticsNav_Click(object sender, RoutedEventArgs e) => GuardedNavigate(typeof(AnalyticsPage));
    private void NotesNav_Click(object sender, RoutedEventArgs e) => GuardedNavigate(typeof(NotesPage));
    private void SessionsNav_Click(object sender, RoutedEventArgs e) => GuardedNavigate(typeof(SessionsPage));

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
