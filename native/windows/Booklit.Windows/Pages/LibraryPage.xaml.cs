using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Shapes;

namespace Booklit.Windows;

public sealed partial class LibraryPage : Page
{
    private Snapshot _snapshot = new();
    private string _filter = "reading";

    public LibraryPage()
    {
        InitializeComponent();
        Loaded += async (_, _) => await LoadAsync();
    }

    private static ApiClient Api => App.Api;

    private async Task LoadAsync()
    {
        if (!Api.IsSignedIn)
        {
            ShelfPanel.Children.Clear();
            EmptyLabel.Text = "Sign in to start a shelf — searching the catalog and saving books needs an account.";
            EmptyLabel.Visibility = Visibility.Visible;
            return;
        }

        try
        {
            _snapshot = await Api.GetSnapshotAsync();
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
        var visible = _snapshot.Books
            .Where(b => _filter == "all" || b.Status == _filter)
            .ToList();

        ShelfPanel.Children.Clear();
        EmptyLabel.Visibility = visible.Count == 0 ? Visibility.Visible : Visibility.Collapsed;
        if (_snapshot.Books.Count == 0)
        {
            EmptyLabel.Text = "Your shelf is empty. Search the catalog — fuzzy search finds a book from half its title.";
        }

        foreach (var book in visible)
        {
            ShelfPanel.Children.Add(BuildShelfCard(book));
        }
    }

    private UIElement BuildShelfCard(Book book)
    {
        var card = new Border { Style = (Style)Application.Current.Resources["PaperCard"], Padding = new Thickness(12) };
        var grid = new Grid();
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });

        // Cloth spine: two boards, a paper label, a printed rule. No cover scraping.
        var spine = new Grid { Width = 46, Height = 66 };
        var cloth = book.Title.Length % 3 == 1
            ? TodayPage.Brush("InkBrush")
            : TodayPage.Brush("AccentDeepBrush");
        var label = book.Title.Length % 3 == 1
            ? TodayPage.Brush("PaperBrush")
            : TodayPage.Brush("OnAccentBrush");
        spine.Children.Add(new Rectangle { Fill = cloth, RadiusX = 3, RadiusY = 3 });
        spine.Children.Add(new Rectangle { Fill = label, Height = 1.5, Width = 26, VerticalAlignment = VerticalAlignment.Center, Opacity = 0.5 });
        spine.Children.Add(new TextBlock
        {
            Text = book.Title,
            FontSize = 7,
            Foreground = label,
            TextWrapping = TextWrapping.Wrap,
            Margin = new Thickness(8, 8, 4, 0),
            MaxHeight = 44,
        });
        grid.Children.Add(spine);

        var info = new StackPanel { Spacing = 4, Margin = new Thickness(12, 0, 0, 0) };
        info.Children.Add(new TextBlock
        {
            Text = book.Title,
            FontFamily = new("Georgia"),
            FontSize = 15,
            FontWeight = Microsoft.UI.Text.FontWeights.SemiBold,
            Foreground = TodayPage.Brush("InkBrush"),
            TextWrapping = TextWrapping.Wrap,
        });
        info.Children.Add(new TextBlock { Text = book.Author, FontSize = 11, Foreground = TodayPage.Brush("InkMuteBrush") });
        info.Children.Add(new ProgressBar
        {
            Value = book.Progress * 100,
            Minimum = 0,
            Maximum = 100,
            Height = 4,
            Foreground = TodayPage.Brush("AccentBrush"),
            Background = TodayPage.Brush("SurfaceAltBrush"),
        });
        info.Children.Add(new TextBlock
        {
            Text = book.Status == "finished" ? "finished" : book.ProgressLabel,
            FontFamily = new("Consolas"),
            FontSize = 10,
            Foreground = TodayPage.Brush("InkSoftBrush"),
        });
        info.Children.Add(new Button
        {
            Content = "Start a session",
            Style = (Style)Application.Current.Resources["GhostButton"],
            HorizontalAlignment = HorizontalAlignment.Left,
            Margin = new Thickness(0, 4, 0, 0),
        });
        if (info.Children[^1] is Button logButton)
        {
            logButton.Click += async (_, _) => await SessionDialog.StartAsync(XamlRoot, book);
        }
        // The shelf's own actions: moved bookmark, closed book, waiting pile.
        // Each one is a server write, so the phone and the website agree.
        var actions = new StackPanel
        {
            Orientation = Orientation.Horizontal,
            Spacing = 6,
            Margin = new Thickness(0, 4, 0, 0),
        };
        actions.Children.Add(ShelfButton("Move the bookmark", async () =>
        {
            var box = new TextBox
            {
                Text = book.CurrentPage.ToString(),
                Header = $"Page you are on (of {book.PageCount})",
                Style = (Style)Application.Current.Resources["InkTextBox"],
            };
            var dialog = new ContentDialog
            {
                Title = book.Title,
                Content = box,
                PrimaryButtonText = "Save",
                CloseButtonText = "Not now",
                DefaultButton = ContentDialogButton.Primary,
                XamlRoot = XamlRoot,
            };
            if (await dialog.ShowAsync() != ContentDialogResult.Primary) return;
            if (!int.TryParse(box.Text, out var page) || page < 0) return;
            await App.Api.UpdateBookAsync(book.Id, currentPage: page);
            Render();
        }));
        actions.Children.Add(ShelfButton(book.Status == "finished" ? "Re-read" : "Finished", async () =>
        {
            await App.Api.UpdateBookAsync(book.Id, status: "finished");
            Render();
        }));
        actions.Children.Add(ShelfButton("Waiting pile", async () =>
        {
            await App.Api.UpdateBookAsync(book.Id, status: "tbr");
            Render();
        }));
        info.Children.Add(actions);

        Grid.SetColumn(info, 1);
        grid.Children.Add(info);

        card.Child = grid;
        return card;
    }

    private static Button ShelfButton(string label, Func<Task> onClick)
    {
        var button = new Button
        {
            Content = label,
            Style = (Style)Application.Current.Resources["GhostButton"],
            HorizontalAlignment = HorizontalAlignment.Left,
        };
        button.Click += async (_, _) => await onClick();
        return button;
    }

    private void Reading_Click(object sender, RoutedEventArgs e) { _filter = "reading"; Render(); }
    private void Finished_Click(object sender, RoutedEventArgs e) { _filter = "finished"; Render(); }
    private void All_Click(object sender, RoutedEventArgs e) { _filter = "all"; Render(); }

    private void AddBook_Click(object sender, RoutedEventArgs e)
    {
        if (!Api.IsSignedIn)
        {
            MainWindow.Shell?.ShowAuth();
            return;
        }
        _ = AddBookDialog.ShowAsync(XamlRoot, onSaved: LoadAsync);
    }
}
