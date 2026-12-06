using Microsoft.UI.Text;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;

namespace Booklit.Windows;

/// <summary>
/// The TBR queue as a pile: the book on top is the one to open, the rest are
/// spines under it. Same treatment as the phone — a pile you pick from, not a
/// list you tick off.
/// </summary>
public sealed partial class PilePage : Page
{
    private Snapshot _snapshot = new();

    public PilePage()
    {
        InitializeComponent();
        Loaded += async (_, _) => await LoadAsync();
    }

    private static ApiClient Api => App.Api;

    private async Task LoadAsync()
    {
        if (!Api.IsSignedIn)
        {
            HandNote.Text = "The pile follows your account. Sign in and it comes back.";
            PileHost.Children.Clear();
            EmptyLabel.Visibility = Visibility.Visible;
            return;
        }

        try
        {
            _snapshot = await Api.GetSnapshotAsync();
        }
        catch (Exception ex)
        {
            HandNote.Text = $"Could not reach the server: {ex.Message}";
            return;
        }

        Render();
    }

    private void Render()
    {
        var pile = _snapshot.Pile;
        PileHost.Children.Clear();
        EmptyLabel.Visibility = pile.Count == 0 ? Visibility.Visible : Visibility.Collapsed;

        if (pile.Count == 0)
        {
            HandNote.Text = "Nothing waiting. The pile is a promise, not a backlog.";
            return;
        }

        HandNote.Text = pile.Count == 1 ? "One book waiting." : $"{pile.Count} waiting.";

        // The top of the pile, given room.
        var top = pile[0];
        var card = new Border
        {
            Style = (Style)Application.Current.Resources["PaperCard"],
            MaxWidth = 620,
            HorizontalAlignment = HorizontalAlignment.Left,
            Padding = new Thickness(18, 16, 18, 16),
        };
        var stack = new StackPanel { Spacing = 6 };
        stack.Children.Add(new TextBlock
        {
            Text = "UP NEXT",
            FontSize = 9,
            FontWeight = FontWeights.SemiBold,
            CharacterSpacing = 90,
            Foreground = TodayPage.Brush("AccentBrush"),
        });
        stack.Children.Add(new TextBlock
        {
            Text = top.Book.Title,
            Style = (Style)Application.Current.Resources["HeadingText"],
            TextWrapping = TextWrapping.Wrap,
        });
        stack.Children.Add(new TextBlock
        {
            Text = $"{top.Book.Author} · {top.Book.PageCount} pages · about {top.EstimatedMinutes} minutes",
            FontFamily = new FontFamily("Consolas"),
            FontSize = 11,
            Foreground = TodayPage.Brush("InkSoftBrush"),
            TextWrapping = TextWrapping.Wrap,
        });
        var open = new Button
        {
            Content = "Open this one",
            Style = (Style)Application.Current.Resources["LetterpressButton"],
            Margin = new Thickness(0, 6, 0, 0),
        };
        open.Click += async (_, _) => await SessionDialog.StartAsync(XamlRoot, top.Book);
        stack.Children.Add(open);
        card.Child = stack;
        PileHost.Children.Add(card);

        foreach (var next in pile.Skip(1))
        {
            var row = new Border
            {
                Background = TodayPage.Brush("SurfaceBrush"),
                BorderBrush = TodayPage.Brush("LineBrush"),
                BorderThickness = new Thickness(0, 0, 0, 1),
                Padding = new Thickness(6, 9, 6, 9),
                MaxWidth = 620,
                HorizontalAlignment = HorizontalAlignment.Left,
            };
            var line = new Grid();
            line.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(4) });
            line.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            line.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

            line.Children.Add(new Border
            {
                Background = TodayPage.Brush("AccentBrush"),
                Opacity = 0.45,
                CornerRadius = new CornerRadius(2),
                Margin = new Thickness(0, 3, 0, 3),
            });

            var text = new StackPanel { Spacing = 1, Margin = new Thickness(10, 0, 10, 0) };
            text.Children.Add(new TextBlock
            {
                Text = next.Book.Title,
                FontFamily = (FontFamily)Application.Current.Resources["FontSerif"],
                FontSize = 14,
                Foreground = TodayPage.Brush("InkBrush"),
                TextTrimming = TextTrimming.CharacterEllipsis,
            });
            text.Children.Add(new TextBlock
            {
                Text = $"{next.Book.Author} · about {next.EstimatedMinutes} min",
                FontSize = 10,
                Foreground = TodayPage.Brush("InkMuteBrush"),
                TextTrimming = TextTrimming.CharacterEllipsis,
            });
            Grid.SetColumn(text, 1);
            line.Children.Add(text);

            var begin = new Button
            {
                Content = "Open",
                Style = (Style)Application.Current.Resources["GhostButton"],
                MinWidth = 84,
            };
            begin.Click += async (_, _) => await SessionDialog.StartAsync(XamlRoot, next.Book);
            Grid.SetColumn(begin, 2);
            line.Children.Add(begin);

            row.Child = line;
            PileHost.Children.Add(row);
        }
    }

    private async void AddBook_Click(object sender, RoutedEventArgs e)
    {
        if (!Api.IsSignedIn)
        {
            MainWindow.Shell?.ShowAuth();
            return;
        }
        await AddBookDialog.ShowAsync(XamlRoot, onSaved: LoadAsync);
    }

    private async void Refresh_Click(object sender, RoutedEventArgs e) => await LoadAsync();
}
