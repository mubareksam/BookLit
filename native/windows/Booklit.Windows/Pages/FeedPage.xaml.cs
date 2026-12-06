using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;

namespace Booklit.Windows;

public sealed partial class FeedPage : Page
{
    public FeedPage()
    {
        InitializeComponent();
        Loaded += async (_, _) => await LoadAsync();
    }

    private async Task LoadAsync()
    {
        FeedPanel.Children.Clear();
        if (!App.Api.IsSignedIn)
        {
            EmptyLabel.Text = "The reading feed is for signed-in readers. Create an account to see who is reading what.";
            EmptyLabel.Visibility = Visibility.Visible;
            return;
        }

        IReadOnlyList<FeedEntry> feed;
        try
        {
            feed = await App.Api.GetFeedAsync();
        }
        catch (Exception ex)
        {
            EmptyLabel.Text = ex.Message;
            EmptyLabel.Visibility = Visibility.Visible;
            return;
        }

        EmptyLabel.Visibility = feed.Count == 0 ? Visibility.Visible : Visibility.Collapsed;
        foreach (var entry in feed.Take(30))
        {
            var stack = new StackPanel { Spacing = 1, Padding = new Thickness(0, 9, 0, 9) };
            stack.Children.Add(new TextBlock
            {
                Text = $"@{entry.Username}",
                FontSize = 13,
                FontWeight = Microsoft.UI.Text.FontWeights.SemiBold,
                Foreground = TodayPage.Brush("InkBrush"),
            });
            stack.Children.Add(new TextBlock
            {
                Text = entry.Summary,
                FontSize = 12,
                TextWrapping = TextWrapping.Wrap,
                Foreground = TodayPage.Brush("InkSoftBrush"),
            });
            stack.Children.Add(new TextBlock
            {
                Text = entry.When,
                FontSize = 10,
                Foreground = TodayPage.Brush("InkMuteBrush"),
            });
            stack.Children.Add(new Border { Height = 1, Background = TodayPage.Brush("LineBrush"), Margin = new Thickness(0, 8, 0, 0) });
            FeedPanel.Children.Add(stack);
        }
    }

    private async void Refresh_Click(object sender, RoutedEventArgs e) => await LoadAsync();
}
