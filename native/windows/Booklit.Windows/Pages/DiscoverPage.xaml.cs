using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;

namespace Booklit.Windows;

/// <summary>
/// Discovery on the desktop: what the server thinks this reader's taste is, who
/// reads like them, and what they have not met yet.
///
/// The ranking happens on the server against the reader's own shelf, so the page
/// shows the same shortlist as the browser and the phone. Nothing here is a
/// recommendation the app made up, and shelving a suggestion goes through
/// `/api/books` like every other book write.
/// </summary>
public sealed partial class DiscoverPage : Page
{
    public DiscoverPage()
    {
        InitializeComponent();
        Loaded += async (_, _) => await LoadAsync();
    }

    private async Task LoadAsync()
    {
        ReaderPanel.Children.Clear();
        BookPanel.Children.Clear();
        EmptyLabel.Visibility = Visibility.Collapsed;
        ReaderLabel.Visibility = Visibility.Collapsed;
        BookLabel.Visibility = Visibility.Collapsed;

        if (!App.Api.IsSignedIn)
        {
            EmptyLabel.Text = "Discovery needs a shelf. Create an account and read something — " +
                "an empty account has no taste to match against.";
            EmptyLabel.Visibility = Visibility.Visible;
            return;
        }

        Discovery discovery;
        try
        {
            discovery = await App.Api.GetDiscoveryAsync();
        }
        catch (Exception ex)
        {
            EmptyLabel.Text = ex.Message;
            EmptyLabel.Visibility = Visibility.Visible;
            return;
        }

        if (discovery.Taste is { } taste)
        {
            TasteLabel.Text = string.IsNullOrWhiteSpace(taste.Summary)
                ? "Not enough read to say anything yet."
                : $"{taste.Summary} · {taste.FinishedCount} finished · about {taste.MinutesPerDay} " +
                  $"minutes a day · {Math.Round(taste.Confidence * 100)}% sure";
        }

        if (discovery.Readers.Count > 0)
        {
            ReaderLabel.Visibility = Visibility.Visible;
            foreach (var reader in discovery.Readers)
            {
                ReaderPanel.Children.Add(BuildReader(reader));
            }
        }

        if (discovery.Books.Count > 0)
        {
            BookLabel.Visibility = Visibility.Visible;
            foreach (var book in discovery.Books)
            {
                BookPanel.Children.Add(BuildBook(book));
            }
        }

        if (discovery.IsEmpty)
        {
            EmptyLabel.Text = "Nothing to suggest yet. Read something, or shelve a book, and this page fills itself in.";
            EmptyLabel.Visibility = Visibility.Visible;
        }
    }

    private static UIElement BuildReader(DiscoveredReader reader)
    {
        var stack = new StackPanel { Spacing = 2, Padding = new Thickness(0, 9, 0, 9) };
        stack.Children.Add(new TextBlock
        {
            Text = $"{reader.DisplayName} · {reader.Score}% match",
            FontSize = 13,
            FontWeight = Microsoft.UI.Text.FontWeights.SemiBold,
            Foreground = TodayPage.Brush("InkBrush"),
        });
        stack.Children.Add(new TextBlock
        {
            Text = $"{reader.Username} · {reader.VerifiedMinutesTotal}m verified" +
                (reader.StreakCount > 0 ? $" · {reader.StreakCount}d" : string.Empty) +
                (reader.IsTethered ? " · tethered" : string.Empty),
            FontSize = 10,
            Foreground = TodayPage.Brush("InkMuteBrush"),
        });
        var detail = reader.Reasons.FirstOrDefault()
            ?? (reader.CurrentlyReading.Count > 0
                ? $"reading {string.Join(", ", reader.CurrentlyReading.Take(2))}"
                : string.Empty);
        if (!string.IsNullOrWhiteSpace(detail))
        {
            stack.Children.Add(new TextBlock
            {
                Text = detail,
                FontSize = 11,
                TextWrapping = TextWrapping.Wrap,
                Foreground = TodayPage.Brush("InkSoftBrush"),
            });
        }
        stack.Children.Add(new Border
        {
            Height = 1,
            Background = TodayPage.Brush("LineBrush"),
            Margin = new Thickness(0, 8, 0, 0),
        });
        return stack;
    }

    private UIElement BuildBook(DiscoveredBook book)
    {
        var card = new Border
        {
            CornerRadius = new CornerRadius(12),
            Padding = new Thickness(12, 10, 12, 10),
            Background = TodayPage.Brush("SurfaceAltBrush"),
            BorderBrush = TodayPage.Brush("LineBrush"),
            BorderThickness = new Thickness(1),
        };
        var stack = new StackPanel { Spacing = 3 };
        stack.Children.Add(new TextBlock
        {
            Text = book.Title,
            FontSize = 14,
            FontWeight = Microsoft.UI.Text.FontWeights.SemiBold,
            TextWrapping = TextWrapping.Wrap,
            Foreground = TodayPage.Brush("InkBrush"),
        });
        stack.Children.Add(new TextBlock
        {
            Text = $"{book.Author} · {book.PageCount}p · about {book.EstimatedHours}h for you",
            FontSize = 11,
            Foreground = TodayPage.Brush("InkMuteBrush"),
        });
        if (book.Reasons.FirstOrDefault() is { } reason)
        {
            stack.Children.Add(new TextBlock
            {
                Text = reason,
                FontSize = 11,
                TextWrapping = TextWrapping.Wrap,
                Foreground = TodayPage.Brush("InkSoftBrush"),
            });
        }
        var shelve = new Button
        {
            Content = "Put it on the shelf",
            Style = (Style)Application.Current.Resources["GhostButton"],
            HorizontalAlignment = HorizontalAlignment.Left,
            Margin = new Thickness(0, 4, 0, 0),
        };
        shelve.Click += async (_, _) =>
        {
            shelve.IsEnabled = false;
            shelve.Content = "Shelving…";
            try
            {
                await App.Api.AddBookAsync(new SearchHit(
                    book.Title,
                    book.Author,
                    book.Isbn,
                    book.PageCount,
                    book.Genre,
                    book.Difficulty,
                    book.Description));
                card.Child = new TextBlock
                {
                    Text = $"{book.Title} is on your shelf.",
                    FontSize = 12,
                    Foreground = TodayPage.Brush("InkSoftBrush"),
                };
            }
            catch (Exception ex)
            {
                shelve.IsEnabled = true;
                shelve.Content = "Put it on the shelf";
                stack.Children.Add(new TextBlock
                {
                    Text = ex.Message,
                    FontSize = 10,
                    Foreground = TodayPage.Brush("AccentBrush"),
                });
            }
        };
        stack.Children.Add(shelve);
        card.Child = stack;
        return card;
    }

    private async void Refresh_Click(object sender, RoutedEventArgs e) => await LoadAsync();
}
