using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;

namespace Booklit.Windows;

/// <summary>
/// Add a book. A ContentDialog with a debounced fuzzy search against the same
/// catalog endpoint the website uses, so both shelves hold identical records.
/// </summary>
public static class AddBookDialog
{
    public static async Task ShowAsync(XamlRoot root, Func<Task> onSaved)
    {
        var query = new TextBox
        {
            PlaceholderText = "Title, author or ISBN — typos are fine",
            Style = (Style)Application.Current.Resources["InkTextBox"],
        };

        var results = new StackPanel { Spacing = 2, Margin = new Thickness(0, 4, 0, 0) };
        var status = new TextBlock
        {
            Text = "Type at least two letters.",
            FontSize = 11,
            Foreground = TodayPage.Brush("InkMuteBrush"),
        };

        var body = new StackPanel { Spacing = 8, MinWidth = 420 };
        body.Children.Add(query);
        body.Children.Add(status);
        body.Children.Add(new ScrollViewer { Content = results, MaxHeight = 320 });

        var dialog = new ContentDialog
        {
            Title = "Add a book",
            Content = body,
            CloseButtonText = "Close",
            XamlRoot = root,
        };

        AddResultRows(results, status, dialog, onSaved, Array.Empty<SearchHit>(), () => query.Text);

        using var timer = new System.Timers.Timer(260) { AutoReset = false };
        timer.Elapsed += async (_, _) =>
        {
            var text = string.Empty;
            query.DispatcherQueue.TryEnqueue(() => text = query.Text);
            await Task.Delay(20);
            IReadOnlyList<SearchHit> hits;
            try
            {
                hits = await App.Api.SearchAsync(text);
            }
            catch
            {
                return;
            }
            query.DispatcherQueue.TryEnqueue(() =>
            {
                AddResultRows(results, status, dialog, onSaved, hits, () => query.Text);
                status.Text = hits.Count == 0
                    ? "No match. Add it manually with the button below."
                    : $"{hits.Count} matches";
            });
        };
        query.TextChanged += (_, _) =>
        {
            timer.Stop();
            timer.Start();
        };

        await dialog.ShowAsync();
    }

    private static void AddResultRows(
        StackPanel results,
        TextBlock status,
        ContentDialog dialog,
        Func<Task> onSaved,
        IReadOnlyList<SearchHit> hits,
        Func<string> typed)
    {
        results.Children.Clear();

        foreach (var hit in hits)
        {
            var row = new Button
            {
                Style = (Style)Application.Current.Resources["RailButton"],
                HorizontalContentAlignment = HorizontalAlignment.Stretch,
                Content = BuildRow(hit.Title, hit.Subtitle),
            };
            row.Click += async (_, _) =>
            {
                try
                {
                    await App.Api.AddBookAsync(hit);
                    dialog.Hide();
                    await onSaved();
                }
                catch (Exception ex)
                {
                    status.Text = ex.Message;
                }
            };
            results.Children.Add(row);
        }

        // A final escape hatch: add what the reader typed, unchanged.
        var manual = new Button
        {
            Content = "Add the book I typed",
            Style = (Style)Application.Current.Resources["GhostButton"],
            Margin = new Thickness(0, 8, 0, 0),
        };
        manual.Click += async (_, _) =>
        {
            var title = typed().Trim() is { Length: > 0 } value ? value : "Untitled";
            try
            {
                await App.Api.AddBookAsync(new SearchHit(title, "Unknown Author", "", 300, new[] { "general_nonfiction" }, 3, ""));
                dialog.Hide();
                await onSaved();
            }
            catch (Exception ex)
            {
                status.Text = ex.Message;
            }
        };
        results.Children.Add(manual);
    }

    private static UIElement BuildRow(string title, string subtitle)
    {
        var stack = new StackPanel { Spacing = 1 };
        stack.Children.Add(new TextBlock
        {
            Text = title,
            FontSize = 13,
            FontWeight = Microsoft.UI.Text.FontWeights.SemiBold,
            Foreground = TodayPage.Brush("InkBrush"),
            TextWrapping = TextWrapping.Wrap,
        });
        stack.Children.Add(new TextBlock
        {
            Text = subtitle,
            FontSize = 11,
            Foreground = TodayPage.Brush("InkMuteBrush"),
        });
        return stack;
    }
}

/// <summary>Log a self-reported session — never claims verification.</summary>
public static class SessionDialog
{
    public static async Task ShowAsync(XamlRoot root, Book book, Func<Task> onSaved)
    {
        var from = new TextBox
        {
            Text = book.CurrentPage.ToString(),
            Style = (Style)Application.Current.Resources["InkTextBox"],
            Header = "Start page",
        };
        var to = new TextBox
        {
            Text = Math.Min(book.CurrentPage + 12, Math.Max(book.PageCount, book.CurrentPage + 1)).ToString(),
            Style = (Style)Application.Current.Resources["InkTextBox"],
            Header = "End page",
        };
        var minutes = new TextBox
        {
            Text = "25",
            Style = (Style)Application.Current.Resources["InkTextBox"],
            Header = "Minutes read",
        };

        var body = new StackPanel { Spacing = 8, MinWidth = 360 };
        body.Children.Add(new TextBlock
        {
            Text = book.Title,
            FontFamily = new("Georgia"),
            FontSize = 15,
            Foreground = TodayPage.Brush("InkBrush"),
            TextWrapping = TextWrapping.Wrap,
        });
        body.Children.Add(from);
        body.Children.Add(to);
        body.Children.Add(minutes);
        body.Children.Add(new TextBlock
        {
            Text = "Self-reported sessions are stored as unverified: 740/1000 honesty, no challenge credit. A live page scan on the website is what makes a session count.",
            FontSize = 10,
            TextWrapping = TextWrapping.Wrap,
            Foreground = TodayPage.Brush("InkMuteBrush"),
        });

        var dialog = new ContentDialog
        {
            Title = "Log a session",
            Content = body,
            PrimaryButtonText = "Save to my log",
            CloseButtonText = "Cancel",
            DefaultButton = ContentDialogButton.Primary,
            XamlRoot = root,
        };

        dialog.PrimaryButtonClick += async (_, args) =>
        {
            var start = int.TryParse(from.Text, out var s) ? s : book.CurrentPage;
            var end = int.TryParse(to.Text, out var e) ? e : start;
            var mins = double.TryParse(minutes.Text, out var m) ? m : 0;
            if (mins <= 0 || end < start)
            {
                args.Cancel = true;
                return;
            }
            try
            {
                await App.Api.LogSessionAsync(book, start, end, mins);
                await onSaved();
            }
            catch (Exception ex)
            {
                args.Cancel = true;
                body.Children.Add(new TextBlock
                {
                    Text = ex.Message,
                    FontSize = 11,
                    Foreground = TodayPage.Brush("DangerBrush"),
                    TextWrapping = TextWrapping.Wrap,
                });
            }
        };

        await dialog.ShowAsync();
    }
}
