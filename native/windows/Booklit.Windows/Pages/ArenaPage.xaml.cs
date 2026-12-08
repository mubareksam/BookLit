using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;

namespace Booklit.Windows;

/// <summary>
/// The arena on the desktop: the challenges the server keeps score for, and the
/// duels this reader is in or invited to.
///
/// Nothing here computes a score. The participants' own verified minutes and
/// pages arrive from the server, joins and answers are writes it performs, and
/// the page reloads afterwards so the number on screen is the number in the
/// database.
/// </summary>
public sealed partial class ArenaPage : Page
{
    public ArenaPage()
    {
        InitializeComponent();
        Loaded += async (_, _) => await LoadAsync();
    }

    private async Task LoadAsync()
    {
        DuelPanel.Children.Clear();
        ChallengePanel.Children.Clear();
        DuelLabel.Visibility = Visibility.Collapsed;
        ChallengeLabel.Visibility = Visibility.Collapsed;
        EmptyLabel.Visibility = Visibility.Collapsed;

        if (!App.Api.IsSignedIn)
        {
            EmptyLabel.Text = "The arena keeps score across accounts, so it needs one. " +
                "Sign in and your shelf comes with you.";
            EmptyLabel.Visibility = Visibility.Visible;
            return;
        }

        IReadOnlyList<DuelRow> duels;
        IReadOnlyList<ChallengeRow> challenges;
        try
        {
            duels = await App.Api.GetDuelsAsync();
            challenges = await App.Api.GetChallengesAsync();
        }
        catch (Exception ex)
        {
            EmptyLabel.Text = ex.Message;
            EmptyLabel.Visibility = Visibility.Visible;
            return;
        }

        if (duels.Count > 0)
        {
            DuelLabel.Visibility = Visibility.Visible;
            foreach (var duel in duels)
            {
                DuelPanel.Children.Add(BuildDuel(duel));
            }
        }

        if (challenges.Count > 0)
        {
            ChallengeLabel.Visibility = Visibility.Visible;
            foreach (var challenge in challenges)
            {
                ChallengePanel.Children.Add(BuildChallenge(challenge));
            }
        }

        if (duels.Count == 0 && challenges.Count == 0)
        {
            EmptyLabel.Text = "Nothing is open right now. Start a challenge or invite a reader from the website — " +
                "it will be waiting here, and on your phone.";
            EmptyLabel.Visibility = Visibility.Visible;
        }
    }

    private static Border Card(string title, string detail)
    {
        var stack = new StackPanel { Spacing = 3 };
        stack.Children.Add(new TextBlock
        {
            Text = title,
            FontSize = 14,
            FontWeight = Microsoft.UI.Text.FontWeights.SemiBold,
            TextWrapping = TextWrapping.Wrap,
            Foreground = TodayPage.Brush("InkBrush"),
        });
        stack.Children.Add(new TextBlock
        {
            Text = detail,
            FontSize = 11,
            TextWrapping = TextWrapping.Wrap,
            Foreground = TodayPage.Brush("InkMuteBrush"),
        });
        return new Border
        {
            CornerRadius = new CornerRadius(12),
            Padding = new Thickness(12, 10, 12, 10),
            Background = TodayPage.Brush("SurfaceAltBrush"),
            BorderBrush = TodayPage.Brush("LineBrush"),
            BorderThickness = new Thickness(1),
            Child = stack,
        };
    }

    private UIElement BuildChallenge(ChallengeRow challenge)
    {
        var progress = challenge.Joined
            ? $"you: {challenge.MyValue} of {challenge.TargetValue} {challenge.MetricLabel}"
            : $"{challenge.Participants} reading" +
              (challenge.Participants == 1 ? string.Empty : "s");
        var card = (Border)Card(challenge.Title,
            $"{challenge.TargetValue} {challenge.MetricLabel} · {(challenge.Strict ? "verified only" : "any session")} · " +
            $"ends {ShortDate(challenge.EndsAt)} · {progress}");
        var stack = (StackPanel)card.Child;

        if (challenge.Description.Length > 0)
        {
            stack.Children.Add(new TextBlock
            {
                Text = challenge.Description,
                FontSize = 11,
                TextWrapping = TextWrapping.Wrap,
                Foreground = TodayPage.Brush("InkSoftBrush"),
            });
        }

        if (challenge.Joined)
        {
            stack.Children.Add(new TextBlock
            {
                Text = "You are in this one.",
                FontSize = 11,
                Foreground = TodayPage.Brush("AccentBrush"),
            });
            return card;
        }

        var join = new Button
        {
            Content = "Join",
            Style = (Style)Application.Current.Resources["GhostButton"],
            HorizontalAlignment = HorizontalAlignment.Left,
            Margin = new Thickness(0, 4, 0, 0),
        };
        join.Click += async (_, _) =>
        {
            join.IsEnabled = false;
            join.Content = "Joining…";
            try
            {
                await App.Api.JoinChallengeAsync(challenge.Id);
                await LoadAsync();
            }
            catch (Exception ex)
            {
                join.IsEnabled = true;
                join.Content = "Join";
                stack.Children.Add(new TextBlock
                {
                    Text = ex.Message,
                    FontSize = 10,
                    Foreground = TodayPage.Brush("AccentBrush"),
                });
            }
        };
        stack.Children.Add(join);
        return card;
    }

    private UIElement BuildDuel(DuelRow duel)
    {
        var rival = duel.OpponentName
            ?? (duel.InvitedUsername is { } invited ? $"{invited} (invited)" : "no opponent yet");
        var standing = $"{duel.ChallengerName} vs {rival}";
        var card = (Border)Card(duel.Title,
            $"{standing} · first to {duel.TargetValue} {duel.MetricLabel} in {duel.DurationHours}h");
        var stack = (StackPanel)card.Child;

        if (duel.IsMine)
        {
            stack.Children.Add(new TextBlock
            {
                Text = $"You {duel.MyProgress} · them {duel.RivalProgress} · {StatusWord(duel)}",
                FontSize = 11,
                TextWrapping = TextWrapping.Wrap,
                Foreground = TodayPage.Brush("InkSoftBrush"),
            });
        }

        if (duel.AwaitingMe)
        {
            var row = new StackPanel
            {
                Orientation = Orientation.Horizontal,
                Spacing = 8,
                Margin = new Thickness(0, 4, 0, 0),
            };
            var accept = new Button
            {
                Content = "Accept",
                Style = (Style)Application.Current.Resources["GhostButton"],
            };
            var decline = new Button
            {
                Content = "Decline",
                Style = (Style)Application.Current.Resources["GhostButton"],
            };
            accept.Click += async (_, _) => await AnswerAsync(duel, true, accept, decline);
            decline.Click += async (_, _) => await AnswerAsync(duel, false, accept, decline);
            row.Children.Add(accept);
            row.Children.Add(decline);
            stack.Children.Add(row);
        }
        else if (!duel.IsMine)
        {
            stack.Children.Add(new TextBlock
            {
                Text = $"Open to {duel.MetricLabel}. The invitation goes to a reader, not to everyone.",
                FontSize = 11,
                TextWrapping = TextWrapping.Wrap,
                Foreground = TodayPage.Brush("InkSoftBrush"),
            });
        }

        return card;
    }

    private async Task AnswerAsync(DuelRow duel, bool accept, Button acceptButton, Button declineButton)
    {
        acceptButton.IsEnabled = false;
        declineButton.IsEnabled = false;
        try
        {
            await App.Api.AnswerDuelAsync(duel.Id, accept);
            await LoadAsync();
        }
        catch (Exception ex)
        {
            acceptButton.IsEnabled = true;
            declineButton.IsEnabled = true;
            if ((acceptButton.Parent as StackPanel)?.Parent is StackPanel stack)
            {
                stack.Children.Add(new TextBlock
                {
                    Text = ex.Message,
                    FontSize = 10,
                    Foreground = TodayPage.Brush("AccentBrush"),
                });
            }
        }
    }

    private static string StatusWord(DuelRow duel) => duel.WinnerId switch
    {
        null when duel.Status == "active" => "in progress",
        null when duel.Status == "open" => "waiting to be accepted",
        null => duel.Status,
        var winner => duel.MySide == "challenger"
            ? (winner == duel.ChallengerId ? "you won it" : "they won it")
            : (winner == duel.OpponentId ? "you won it" : "they won it"),
    };

    private static string ShortDate(string iso) =>
        DateTimeOffset.TryParse(iso, out var when)
            ? when.ToLocalTime().ToString("d MMM")
            : iso;

    private async void Refresh_Click(object sender, RoutedEventArgs e) => await LoadAsync();
}
