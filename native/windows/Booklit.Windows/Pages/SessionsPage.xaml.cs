using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;

namespace Booklit.Windows;

/// <summary>
/// The whole record, session by session.
///
/// The website has listed every session with its flags and evidence since the
/// start; the desktop showed six on the desk and twelve on the charts. This is the
/// rest of it — the list a reader scrolls when they want to know what counted, and
/// the list a moderator would read if a session were ever questioned.
///
/// Nothing is computed here. The rows come from the server, the flags were decided
/// by the engine, and the evidence line is quoted from the record.
/// </summary>
public sealed partial class SessionsPage : Page
{
    private enum Filter
    {
        All,
        Verified,
        Unverified,
    }

    private Filter _filter = Filter.All;
    private Snapshot _snapshot = new();

    public SessionsPage()
    {
        InitializeComponent();
        Loaded += async (_, _) => await LoadAsync();
    }

    private async Task LoadAsync()
    {
        SessionPanel.Children.Clear();
        EmptyLabel.Visibility = Visibility.Collapsed;

        if (!App.Api.IsSignedIn)
        {
            EmptyLabel.Text = "Sessions are stored on your account. Sign in to read them back.";
            EmptyLabel.Visibility = Visibility.Visible;
            CountLabel.Text = string.Empty;
            return;
        }

        try
        {
            _snapshot = await App.Api.GetSnapshotAsync();
        }
        catch (Exception ex)
        {
            EmptyLabel.Text = ex.Message;
            EmptyLabel.Visibility = Visibility.Visible;
            return;
        }

        Render();
    }

    private void Render()
    {
        var sessions = _snapshot.Sessions
            .OrderByDescending(session => session.EndedAt, StringComparer.Ordinal)
            .Where(session => _filter switch
            {
                Filter.Verified => session.Verified,
                Filter.Unverified => !session.Verified,
                _ => true,
            })
            .ToList();

        var verified = _snapshot.Sessions.Count(session => session.Verified);
        CountLabel.Text =
            $"{sessions.Count} of {_snapshot.Sessions.Count} sessions · {verified} verified · " +
            $"{Math.Round(_snapshot.Sessions.Where(s => s.Verified).Sum(s => s.Minutes)):0} verified minutes";

        SessionPanel.Children.Clear();
        EmptyLabel.Visibility = sessions.Count == 0 ? Visibility.Visible : Visibility.Collapsed;
        EmptyLabel.Text = _snapshot.Sessions.Count == 0
            ? "No sessions yet. The first one is the first page turned."
            : "Nothing matches that filter.";

        foreach (var session in sessions)
        {
            SessionPanel.Children.Add(BuildRow(session));
        }
    }

    private UIElement BuildRow(ReadingSession session)
    {
        var title = _snapshot.Books.FirstOrDefault(book => book.Id == session.BookId)?.Title ?? "A book";
        var card = new Border
        {
            CornerRadius = new CornerRadius(12),
            Padding = new Thickness(14, 10, 14, 10),
            Background = TodayPage.Brush(session.Verified ? "AccentSoftBrush" : "SurfaceAltBrush"),
            BorderBrush = TodayPage.Brush("LineBrush"),
            BorderThickness = new Thickness(1),
        };

        var grid = new Grid();
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

        var stack = new StackPanel { Spacing = 2 };
        stack.Children.Add(new TextBlock
        {
            Text = title,
            FontSize = 14,
            FontWeight = Microsoft.UI.Text.FontWeights.SemiBold,
            TextTrimming = TextTrimming.CharacterEllipsis,
            Foreground = TodayPage.Brush("InkBrush"),
        });
        stack.Children.Add(new TextBlock
        {
            Text = $"{When(session.EndedAt)} · p.{session.StartPage}→{session.EndPage} · " +
                   $"{Math.Round(session.Minutes)} min",
            FontSize = 11,
            Foreground = TodayPage.Brush("InkMuteBrush"),
        });
        if (session.EvidenceLine is { } proof)
        {
            stack.Children.Add(new TextBlock
            {
                Text = proof,
                FontSize = 11,
                TextWrapping = TextWrapping.Wrap,
                Foreground = TodayPage.Brush("InkSoftBrush"),
            });
        }
        grid.Children.Add(stack);

        var badge = new Border
        {
            CornerRadius = new CornerRadius(6),
            Padding = new Thickness(7, 3, 7, 3),
            VerticalAlignment = VerticalAlignment.Top,
            Background = TodayPage.Brush(session.Verified ? "AccentBrush" : "SurfaceBrush"),
            Child = new TextBlock
            {
                Text = session.Verified ? "verified" : "self-logged",
                FontSize = 9,
                FontWeight = Microsoft.UI.Text.FontWeights.SemiBold,
                Foreground = TodayPage.Brush(session.Verified ? "PaperBrush" : "InkMuteBrush"),
            },
        };
        Grid.SetColumn(badge, 1);
        grid.Children.Add(badge);

        card.Child = grid;
        return card;
    }

    private static string When(string iso) =>
        DateTimeOffset.TryParse(iso, out var when)
            ? when.ToLocalTime().ToString("d MMM yyyy, HH:mm")
            : iso;

    private async void Refresh_Click(object sender, RoutedEventArgs e) => await LoadAsync();

    private async void All_Click(object sender, RoutedEventArgs e) => await SetFilterAsync(Filter.All);

    private async void Verified_Click(object sender, RoutedEventArgs e) => await SetFilterAsync(Filter.Verified);

    private async void Unverified_Click(object sender, RoutedEventArgs e) => await SetFilterAsync(Filter.Unverified);

    private async Task SetFilterAsync(Filter filter)
    {
        _filter = filter;
        await LoadAsync();
    }
}
