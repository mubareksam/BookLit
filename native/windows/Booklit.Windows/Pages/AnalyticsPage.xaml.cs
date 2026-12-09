using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Shapes;

namespace Booklit.Windows;

/// <summary>
/// Fourteen days of pages, on the desktop.
///
/// The bars are drawn from the session rows the server holds — the same rows the
/// phone charts and the website reads — so there is nothing here to keep in sync
/// but the arithmetic. Unverified time is shown rather than hidden, and never
/// counted as reading.
/// </summary>
public sealed partial class AnalyticsPage : Page
{
    private const int ChartDays = 14;

    public AnalyticsPage()
    {
        InitializeComponent();
        Loaded += async (_, _) => await LoadAsync();
    }

    private async Task LoadAsync()
    {
        RecentPanel.Children.Clear();
        ChartGrid.Children.Clear();
        EmptyLabel.Visibility = Visibility.Collapsed;
        RecentLabel.Visibility = Visibility.Collapsed;

        Snapshot snapshot;
        try
        {
            snapshot = await App.Api.GetSnapshotAsync();
        }
        catch (Exception ex)
        {
            EmptyLabel.Text = ex.Message;
            EmptyLabel.Visibility = Visibility.Visible;
            return;
        }

        var books = snapshot.Books;
        var sessions = snapshot.Sessions;
        var today = DateTimeOffset.Now.Date;
        var perDay = new List<(DateTime Day, double Minutes)>();

        for (var offset = ChartDays - 1; offset >= 0; offset--)
        {
            var day = today.AddDays(-offset);
            var minutes = sessions
                .Where(session => DayOf(session.EndedAt) == day)
                .Sum(session => session.Minutes);
            perDay.Add((day, minutes));
        }

        MinutesLabel.Text = $"{Math.Round(sessions.Sum(session => session.Minutes)):0}";
        PagesLabel.Text = $"{sessions.Sum(session => Math.Max(0, session.EndPage - session.StartPage))}";
        SessionsLabel.Text = $"{sessions.Count}";

        var peak = perDay.Count == 0 ? 0 : perDay.Max(entry => entry.Minutes);
        DrawChart(perDay, peak);
        PeakLabel.Text = peak <= 0
            ? "No sessions yet. The chart fills itself."
            : $"Peak {Math.Round(peak)} min · {perDay.First(entry => entry.Minutes == peak).Day:d MMM}";

        var verified = sessions.Count(session => session.Verified);
        var share = sessions.Count == 0 ? 0 : (verified * 100) / sessions.Count;
        VerifiedLabel.Text = $"{verified} of {sessions.Count} sessions verified";
        VerifiedNote.Text = $"{share}% carry a live page scan or e-reader checkpoint.";

        var reading = books.Count(book => book.Status == "reading");
        var finished = books.Count(book => book.Status == "finished");
        var waiting = books.Count(book => book.Status == "tbr");
        ShelfLabel.Text = $"{reading} reading · {finished} finished · {waiting} waiting";

        var recent = sessions
            .OrderByDescending(session => session.EndedAt, StringComparer.Ordinal)
            .Take(12)
            .ToList();
        if (recent.Count > 0)
        {
            RecentLabel.Visibility = Visibility.Visible;
            foreach (var session in recent)
            {
                RecentPanel.Children.Add(BuildRecent(session, books));
            }
        }
    }

    private static DateTime? DayOf(string iso) =>
        DateTimeOffset.TryParse(iso, out var when) ? when.ToLocalTime().Date : null;

    private void DrawChart(List<(DateTime Day, double Minutes)> days, double peak)
    {
        ChartGrid.ColumnDefinitions.Clear();
        for (var i = 0; i < days.Count; i++)
        {
            ChartGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        }

        for (var i = 0; i < days.Count; i++)
        {
            var ratio = peak <= 0 ? 0 : Math.Clamp(days[i].Minutes / peak, 0, 1);
            var bar = new Rectangle
            {
                // The bar is the shape of the day: two minutes of reading is a
                // line, not nothing, and no reading is no bar at all.
                Height = Math.Max(2, ratio * 100),
                Fill = TodayPage.Brush(ratio > 0.66 ? "AccentBrush" : "AccentSoftBrush"),
                RadiusX = 3,
                RadiusY = 3,
                VerticalAlignment = VerticalAlignment.Bottom,
                HorizontalAlignment = HorizontalAlignment.Stretch,
                Margin = new Thickness(2, 0, 2, 0),
                Opacity = days[i].Minutes > 0 ? 1 : 0.25,
            };
            ToolTipService.SetToolTip(bar, $"{days[i].Day:d MMM} · {Math.Round(days[i].Minutes)} min");
            Grid.SetColumn(bar, i);
            ChartGrid.Children.Add(bar);
        }
    }

    private static UIElement BuildRecent(ReadingSession session, IReadOnlyList<Book> books)
    {
        var title = books.FirstOrDefault(book => book.Id == session.BookId)?.Title ?? "A book";
        var row = new Border
        {
            CornerRadius = new CornerRadius(10),
            Padding = new Thickness(12, 8, 12, 8),
            Background = TodayPage.Brush(session.Verified ? "AccentSoftBrush" : "SurfaceAltBrush"),
        };
        var grid = new Grid();
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

        var stack = new StackPanel { Spacing = 1 };
        stack.Children.Add(new TextBlock
        {
            Text = title,
            FontSize = 13,
            TextTrimming = TextTrimming.CharacterEllipsis,
            Foreground = TodayPage.Brush("InkBrush"),
        });
        stack.Children.Add(new TextBlock
        {
            Text = $"{Math.Round(session.Minutes)} min · p.{session.StartPage}→{session.EndPage} · " +
                   $"{(session.Verified ? "verified" : "not verified")}",
            FontSize = 10,
            Foreground = TodayPage.Brush("InkMuteBrush"),
        });
        if (session.EvidenceLine is { } proof)
        {
            // Not a badge: the record's own account of what proved the session.
            stack.Children.Add(new TextBlock
            {
                Text = proof,
                FontSize = 10,
                TextWrapping = TextWrapping.Wrap,
                Foreground = TodayPage.Brush("InkSoftBrush"),
            });
        }
        grid.Children.Add(stack);

        var trust = new TextBlock
        {
            Text = $"{session.TrustScore}",
            FontSize = 11,
            FontWeight = Microsoft.UI.Text.FontWeights.SemiBold,
            VerticalAlignment = VerticalAlignment.Center,
            Foreground = TodayPage.Brush(session.Verified ? "AccentBrush" : "InkMuteBrush"),
        };
        Grid.SetColumn(trust, 1);
        grid.Children.Add(trust);

        row.Child = grid;
        return row;
    }

    private async void Refresh_Click(object sender, RoutedEventArgs e) => await LoadAsync();
}
