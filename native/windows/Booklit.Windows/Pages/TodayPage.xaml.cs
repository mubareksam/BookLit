using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Shapes;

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
    /// <summary>
    /// The Journey and the streak shelf: the same six titles and the same twelve
    /// spines as the phone and the browser, moved only by verified sessions and
    /// finished books.
    /// </summary>
    private void RenderJourney()
    {
        var verified = _snapshot.Sessions.Count(session => session.Verified);
        var finished = _snapshot.Books.Count(book => book.Status == "finished");
        var state = Journey.ForReader(verified, finished);

        JourneyTitle.Text = state.Level.Label;
        JourneyPoints.Text = $"{state.Points} pt";
        JourneyNote.Text = state.Next is null
            ? $"The top of the shelf. {state.Level.Blurb}"
            : $"{state.ToNext} point{(state.ToNext == 1 ? "" : "s")} to {state.Next.Label}. {state.Level.Blurb}";
        JourneyProgress.Value = state.Progress * 100;

        var streak = _snapshot.Reader?.StreakCount ?? MainWindow.Shell?.CurrentReader?.StreakCount ?? 0;
        var shelves = Journey.ShelfFor(streak);
        ShelfPanel.Children.Clear();
        foreach (var row in shelves.Rows)
        {
            var line = new StackPanel
            {
                Orientation = Orientation.Horizontal,
                Spacing = 2,
                Height = 92,
            };
            foreach (var spine in row)
            {
                line.Children.Add(new Rectangle
                {
                    Width = spine.Width,
                    Height = spine.Filled ? spine.Height : 8,
                    Fill = TodayPage.Brush(spine.Filled ? "AccentBrush" : "LineBrush"),
                    RadiusX = 2,
                    RadiusY = 2,
                    VerticalAlignment = VerticalAlignment.Bottom,
                    Opacity = spine.Filled ? 1 : 0.5,
                    RenderTransformOrigin = new global::Windows.Foundation.Point(0.5, 1),
                    RenderTransform = new RotateTransform { Angle = spine.Lean },
                });
            }
            ShelfPanel.Children.Add(line);
        }
        ShelfNote.Text = shelves.Days == 0
            ? "No streak yet. One verified session puts the first book on the shelf."
            : shelves.Uncounted > 0
                ? $"{shelves.Days}-day streak · {shelves.Uncounted} more days than the shelf draws."
                : $"{shelves.Days}-day streak, one book per day read.";
    }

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
        JourneyTitle.Text = "First Chapter";
        JourneyPoints.Text = "0 pt";
        JourneyNote.Text = "The Journey moves on verified sessions and finished books, so it starts at the first page.";
        JourneyProgress.Value = 0;
        ShelfPanel.Children.Clear();
        ShelfNote.Text = "The shelf fills one book per day you actually read.";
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

        RenderJourney();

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
        if (session.EvidenceLine is { } proof)
        {
            // The proof the database kept, not a badge this app decided on.
            left.Children.Add(new TextBlock
            {
                Text = proof,
                FontSize = 10,
                TextWrapping = TextWrapping.Wrap,
                Foreground = Brush("InkSoftBrush"),
            });
        }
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
