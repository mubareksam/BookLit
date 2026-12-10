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

        // Scan a book: the same on-device OCR that reads a page reads the ISBN
        // printed beside the barcode. No barcode library, and the photograph is
        // deleted as soon as it is read.
        var scanButton = new Button
        {
            Content = "Scan a book",
            HorizontalAlignment = HorizontalAlignment.Left,
        };
        var scanNote = new TextBlock
        {
            FontSize = 10,
            Foreground = TodayPage.Brush("InkMuteBrush"),
            TextWrapping = TextWrapping.Wrap,
            Text = "Hold the back cover up to the camera. Only the ISBN is kept.",
        };
        scanButton.Click += async (_, _) =>
        {
            scanButton.IsEnabled = false;
            scanNote.Text = "Reading the cover…";
            var scan = await PageScan.CaptureAsync();
            scanButton.IsEnabled = true;
            if (scan is null)
            {
                scanNote.Text = PageScan.UnavailableMessage;
                return;
            }
            var isbn = PageScan.FindIsbn(scan.Text);
            if (isbn is not null)
            {
                query.Text = isbn;
                scanNote.Text = $"ISBN {isbn} read from the cover.";
                return;
            }
            var guess = scan.Text
                .Split('\n')
                .Select(line => line.Trim())
                .Where(line => line.Length is >= 3 and <= 60)
                .OrderByDescending(line => line.Length)
                .FirstOrDefault();
            if (guess is not null)
            {
                query.Text = guess;
                scanNote.Text = "No ISBN in the frame. Searching the words it could read.";
            }
            else
            {
                scanNote.Text = "Nothing readable in that frame. Try the back cover, in good light.";
            }
        };

        var body = new StackPanel { Spacing = 8, MinWidth = 420 };
        body.Children.Add(query);
        body.Children.Add(scanButton);
        body.Children.Add(scanNote);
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
