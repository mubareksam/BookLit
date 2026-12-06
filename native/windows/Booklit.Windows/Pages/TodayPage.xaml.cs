using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;

namespace Booklit.Windows;

public sealed partial class TodayPage : Page
{
    private Snapshot _snapshot = new();

    public TodayPage()
    {
        InitializeComponent();
        Loaded += async (_, _) => await LoadAsync();
    }

    private static ApiClient Api => App.Api;

    private async Task LoadAsync()
    {
        var now = DateTime.Now;
        TodayLabel.Text = now.ToString("dddd d MMMM").ToUpperInvariant();
        Greeting.Text = $"{Salutation(now.Hour)}, {FirstName(MainWindow.Shell?.CurrentReader?.DisplayName)}.";

        if (!Api.IsSignedIn)
        {
            ShowGuestShelf();
            return;
        }

        try
        {
            _snapshot = await Api.GetSnapshotAsync();
            MainWindow.Shell?.SetReader(_snapshot.Reader ?? MainWindow.Shell?.CurrentReader);
        }
        catch (Exception ex)
        {
            HandNote.Text = $"Could not reach the server: {ex.Message}";
            return;
        }
        Render();
    }

    /// <summary>
    /// No session yet: the page still opens, with an empty shelf and one honest
    /// pointer to the sign-in door instead of an error from the API.
    /// </summary>
    private void ShowGuestShelf()
    {
        HandNote.Text = "Look around first. Sign in when you want a shelf and a streak that follow you.";
        HonestyText.Text = "NO ACCOUNT";
        StreakChip.Text = "no streak yet";
        SyncChip.Text = "0 books · 0 sessions";
        GoalPercent.Text = "0%";
        GoalMinutes.Text = "30m goal once you sign in";
        GoalProgress.Value = 0;
        ActiveBookPanel.Visibility = Visibility.Collapsed;
        EmptyShelfPanel.Visibility = Visibility.Visible;
        LogPanel.Children.Clear();
        LogEmpty.Visibility = Visibility.Visible;
        LogEmpty.Text = "Sessions you log will be listed here.";
    }

    private void Render()
    {
        var reader = _snapshot.Reader ?? MainWindow.Shell?.CurrentReader;
        var goal = reader?.GoalTarget ?? 30;
        var minutes = _snapshot.MinutesToday;
        var percent = Math.Clamp((int)Math.Round(minutes / Math.Max(1, goal) * 100), 0, 100);

        HandNote.Text = minutes >= goal
            ? "Goal met. Anything now is gravy."
            : _snapshot.ActiveBook is not null
                ? $"{Math.Max(0, goal - (int)minutes)}m left to close today's page."
                : "Pick up a book and start the clock.";

        HonestyText.Text = $"{_snapshot.AverageHonesty}/1000 HONEST";
        StreakChip.Text = $"{reader?.StreakCount ?? 0}-day streak";
        SyncChip.Text = $"{_snapshot.Books.Count} books · {_snapshot.Sessions.Count} sessions";

        GoalPercent.Text = $"{percent}%";
        GoalMinutes.Text = $"{minutes:0}m logged of {goal}m";
        GoalProgress.Value = percent;

        var active = _snapshot.ActiveBook;
        ActiveBookPanel.Visibility = active is null ? Visibility.Collapsed : Visibility.Visible;
        EmptyShelfPanel.Visibility = active is null ? Visibility.Visible : Visibility.Collapsed;
        if (active is not null)
        {
            ActiveTitle.Text = active.Title;
            ActiveAuthor.Text = active.Author;
            ActivePages.Text = $"{active.ProgressLabel}  ·  {active.Progress:P0}";
            ActiveProgress.Value = active.Progress * 100;
        }

        LogPanel.Children.Clear();
        LogEmpty.Visibility = _snapshot.Sessions.Count == 0 ? Visibility.Visible : Visibility.Collapsed;
        foreach (var session in _snapshot.Sessions.Take(6))
        {
            LogPanel.Children.Add(BuildLogRow(session));
        }
    }

    private UIElement BuildLogRow(ReadingSession session)
    {
        var title = _snapshot.Books.FirstOrDefault(b => b.Id == session.BookId)?.Title ?? "Book";
        var row = new Grid { Padding = new Thickness(0, 9, 0, 9) };
        row.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

        var left = new StackPanel { Spacing = 1 };
        left.Children.Add(new TextBlock
        {
            Text = title,
            FontSize = 13,
            Foreground = Brush("InkBrush"),
        });
        left.Children.Add(new TextBlock
        {
            Text = $"{session.EndedAt.Split('T').FirstOrDefault()} · p.{session.StartPage}→{session.EndPage} · {session.Minutes:0}m",
            FontSize = 10,
            Foreground = Brush("InkMuteBrush"),
        });
        row.Children.Add(left);

        var badge = new Border
        {
            CornerRadius = new CornerRadius(6),
            Padding = new Thickness(7, 3, 7, 3),
            Background = Brush(session.Verified ? "AccentSoftBrush" : "SurfaceAltBrush"),
            Child = new TextBlock
            {
                Text = session.Verified ? "verified" : "self-logged",
                FontSize = 9,
                FontWeight = Microsoft.UI.Text.FontWeights.SemiBold,
                Foreground = Brush(session.Verified ? "AccentDeepBrush" : "InkMuteBrush"),
            },
        };
        Grid.SetColumn(badge, 1);
        row.Children.Add(badge);

        var stack = new StackPanel();
        stack.Children.Add(row);
        stack.Children.Add(new Border
        {
            Height = 1,
            Background = Brush("LineBrush"),
            HorizontalAlignment = HorizontalAlignment.Stretch,
        });
        return stack;
    }

    internal static SolidColorBrush Brush(string key) =>
        (SolidColorBrush)Application.Current.Resources[key];

    private static string FirstName(string? name) =>
        string.IsNullOrWhiteSpace(name) ? "reader" : name.Trim().Split(' ')[0];

    private static string Salutation(int hour) => hour < 12 ? "Morning" : hour < 18 ? "Afternoon" : "Evening";

    private void StartSession_Click(object sender, RoutedEventArgs e)
    {
        if (!Api.IsSignedIn)
        {
            MainWindow.Shell?.ShowAuth();
            return;
        }
        if (_snapshot.ActiveBook is { } book)
        {
            // The clock starts on the start page; the rail bar finishes it.
            _ = SessionDialog.StartAsync(XamlRoot, book);
        }
    }

    private void AddBook_Click(object sender, RoutedEventArgs e)
    {
        if (!Api.IsSignedIn)
        {
            MainWindow.Shell?.ShowAuth();
            return;
        }
        _ = AddBookDialog.ShowAsync(XamlRoot, onSaved: LoadAsync);
    }

    private async void Library_Click(object sender, RoutedEventArgs e)
    {
        MainWindow.Shell?.Navigate(typeof(LibraryPage));
        await Task.CompletedTask;
    }

    private async void Refresh_Click(object sender, RoutedEventArgs e)
    {
        await LoadAsync();
    }
}
