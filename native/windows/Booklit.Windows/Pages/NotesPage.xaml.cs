using Microsoft.UI.Text;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Shapes;

namespace Booklit.Windows;

/// <summary>
/// The desk: stickies above, page notes below. Both kinds live in the same
/// account bucket the website reads, so a note written here is on the phone.
/// </summary>
public sealed partial class NotesPage : Page
{
    private const string Spruce = "spruce";
    private const string Ochre = "ochre";
    private const string Rose = "rose";
    private const string Slate = "slate";

    private static readonly string[] Tints = { Spruce, Ochre, Rose, Slate };

    private Snapshot _snapshot = new();

    public NotesPage()
    {
        InitializeComponent();
        Loaded += async (_, _) => await LoadAsync();
    }

    private static ApiClient Api => App.Api;

    private async Task LoadAsync()
    {
        if (!Api.IsSignedIn)
        {
            StatusLabel.Text = "Sign in to keep notes — they follow you to the phone and the web desk.";
            NotesHost.Children.Clear();
            return;
        }

        try
        {
            _snapshot = await Api.GetSnapshotAsync();
            StatusLabel.Text = _snapshot.Notes.Count == 0
                ? "The desk is empty. A sticky takes ten seconds."
                : $"{_snapshot.Notes.Count(n => n.IsSticky)} stickies · {_snapshot.Notes.Count(n => !n.IsSticky)} notes";
        }
        catch (Exception ex)
        {
            StatusLabel.Text = $"Could not reach the server: {ex.Message}";
            return;
        }

        Render();
    }

    private void Render()
    {
        NotesHost.Children.Clear();
        foreach (var note in _snapshot.Notes)
        {
            NotesHost.Children.Add(BuildCard(note));
        }
    }

    private UIElement BuildCard(Note note)
    {
        var card = new Border
        {
            CornerRadius = new CornerRadius(note.IsSticky ? 4 : 12),
            BorderThickness = new Thickness(note.IsSticky ? 0 : 1),
            BorderBrush = TodayPage.Brush("LineBrush"),
            Background = Tint(note.Color),
            Padding = new Thickness(14, 12, 12, 12),
            MaxWidth = 560,
            HorizontalAlignment = HorizontalAlignment.Left,
            // Sticky notes sit slightly off square, the way paper does.
            RenderTransform = new RotateTransform { Angle = note.IsSticky ? -0.9 : 0, CenterX = 280, CenterY = 0 },
        };

        var content = new StackPanel { Spacing = 4 };

        var head = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 8 };
        head.Children.Add(new TextBlock
        {
            Text = note.IsSticky ? "STICKY" : "NOTE",
            FontSize = 9,
            FontWeight = FontWeights.SemiBold,
            CharacterSpacing = 90,
            Foreground = TodayPage.Brush("InkMuteBrush"),
            VerticalAlignment = VerticalAlignment.Center,
        });
        if (!note.IsSticky)
        {
            head.Children.Add(new TextBlock
            {
                Text = note.MetaLabel,
                FontFamily = new FontFamily("Consolas"),
                FontSize = 10,
                Foreground = TodayPage.Brush("InkSoftBrush"),
                VerticalAlignment = VerticalAlignment.Center,
            });
        }

        var actions = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 4, HorizontalAlignment = HorizontalAlignment.Right };
        var edit = new Button { Content = "Edit", Style = (Style)Application.Current.Resources["GhostButton"] };
        edit.Click += async (_, _) => await EditAsync(note);
        var remove = new Button { Content = "Delete", Style = (Style)Application.Current.Resources["GhostButton"] };
        remove.Click += async (_, _) => await DeleteAsync(note);
        actions.Children.Add(edit);
        actions.Children.Add(remove);

        var top = new Grid();
        top.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        top.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        top.Children.Add(head);
        Grid.SetColumn(actions, 1);
        top.Children.Add(actions);
        content.Children.Add(top);

        if (!string.IsNullOrWhiteSpace(note.Title))
        {
            content.Children.Add(new TextBlock
            {
                Text = note.Title,
                FontFamily = note.IsSticky ? new FontFamily("Georgia") : (FontFamily)Application.Current.Resources["FontSansBold"],
                FontSize = 14.5,
                Foreground = TodayPage.Brush("InkBrush"),
                TextWrapping = TextWrapping.Wrap,
            });
        }

        content.Children.Add(new TextBlock
        {
            Text = note.Body,
            FontFamily = note.IsSticky
                ? (FontFamily)Application.Current.Resources["FontHand"]
                : (FontFamily)Application.Current.Resources["FontSerif"],
            FontSize = note.IsSticky ? 18 : 13.5,
            LineHeight = note.IsSticky ? 22 : 20,
            Foreground = note.IsSticky ? TodayPage.Brush("InkBrush") : TodayPage.Brush("InkSoftBrush"),
            TextWrapping = TextWrapping.Wrap,
        });

        content.Children.Add(new TextBlock
        {
            Text = note.UpdatedAt.Length >= 10 ? $"updated {note.UpdatedAt[..10]}" : "",
            FontSize = 9,
            Foreground = TodayPage.Brush("InkMuteBrush"),
        });

        card.Child = content;

        // A sticky hangs from a strip of tape; a note is ruled paper.
        if (!note.IsSticky)
        {
            var grid = new Grid();
            grid.Children.Add(card);
            var rules = new Rectangle
            {
                Fill = TodayPage.Brush("AccentBrush"),
                Opacity = 0.18,
                Width = 2,
                HorizontalAlignment = HorizontalAlignment.Left,
                Margin = new Thickness(0, 10, 0, 10),
            };
            grid.Children.Add(rules);
            return grid;
        }

        var taped = new StackPanel { Spacing = 0 };
        taped.Children.Add(new Border
        {
            Width = 74,
            Height = 9,
            Background = TodayPage.Brush("SurfaceAltBrush"),
            Opacity = 0.9,
            CornerRadius = new CornerRadius(2),
            HorizontalAlignment = HorizontalAlignment.Center,
            Margin = new Thickness(0, 0, 0, -6),
        });
        taped.Children.Add(card);
        return taped;
    }

    /// <summary>Paper tints by day, ink washes by night — one hue per note colour.</summary>
    private static SolidColorBrush Tint(string color)
    {
        var dark = ThemeSwitcher.IsDark;
        return color switch
        {
            Ochre => Wash(dark ? 0x3A2F1B : 0xF6ECD4),
            Rose => Wash(dark ? 0x3A2320 : 0xF7E7E4),
            Slate => Wash(dark ? 0x232A36 : 0xE9EDF4),
            _ => Wash(dark ? 0x1F2C26 : 0xE6F0EA),
        };
    }

    private static SolidColorBrush Wash(int rgb) => new(global::Windows.UI.Color.FromArgb(
        255, (byte)((rgb >> 16) & 0xFF), (byte)((rgb >> 8) & 0xFF), (byte)(rgb & 0xFF)));

    private async void NewSticky_Click(object sender, RoutedEventArgs e) => await CreateAsync("sticky");

    private async void NewNote_Click(object sender, RoutedEventArgs e) => await CreateAsync("note");

    private async Task CreateAsync(string kind)
    {
        if (!Api.IsSignedIn)
        {
            MainWindow.Shell?.ShowAuth();
            return;
        }
        await EditAsync(null, kind);
    }

    private async Task EditAsync(Note? existing, string? kind = null)
    {
        if (!Api.IsSignedIn)
        {
            MainWindow.Shell?.ShowAuth();
            return;
        }

        var noteKind = existing?.Kind ?? kind ?? "note";
        var isSticky = noteKind == "sticky";

        var title = new TextBox
        {
            Text = existing?.Title ?? "",
            Style = (Style)Application.Current.Resources["InkTextBox"],
            Header = isSticky ? "A short line (optional)" : "Title",
            MaxLength = 90,
        };
        var body = new TextBox
        {
            Text = existing?.Body ?? "",
            Style = (Style)Application.Current.Resources["InkTextBox"],
            Header = isSticky ? "The thought" : "The note",
            AcceptsReturn = true,
            TextWrapping = TextWrapping.Wrap,
            Height = isSticky ? 92 : 170,
        };
        var colors = new ComboBox { Header = "Ink colour", SelectedIndex = Array.IndexOf(Tints, existing?.Color ?? Spruce) };
        foreach (var tint in Tints) colors.Items.Add(tint);
        if (colors.SelectedIndex < 0) colors.SelectedIndex = 0;

        var page = new TextBox
        {
            Text = existing?.Page?.ToString() ?? "",
            Style = (Style)Application.Current.Resources["InkTextBox"],
            Header = "Page (optional)",
        };
        var pinned = new CheckBox
        {
            Content = "Pin to the top of the desk",
            IsChecked = existing?.Pinned ?? isSticky,
        };

        var form = new StackPanel { Spacing = 8, MinWidth = 380 };
        form.Children.Add(title);
        form.Children.Add(body);
        form.Children.Add(colors);
        if (!isSticky) form.Children.Add(page);
        form.Children.Add(pinned);

        var dialog = new ContentDialog
        {
            Title = existing is null ? (isSticky ? "New sticky" : "New note") : "Edit",
            Content = new ScrollViewer { Content = form, MaxHeight = 480 },
            PrimaryButtonText = "Keep it",
            CloseButtonText = "Cancel",
            DefaultButton = ContentDialogButton.Primary,
            XamlRoot = XamlRoot,
        };

        if (await dialog.ShowAsync() != ContentDialogResult.Primary) return;

        var text = body.Text.Trim();
        if (text.Length == 0)
        {
            StatusLabel.Text = "An empty note is not a note. Nothing was saved.";
            return;
        }

        var now = DateTimeOffset.UtcNow.ToString("o");
        var note = new Note(
            Id: existing?.Id ?? $"note-{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds():x}-{Random.Shared.Next(0x1000, 0xffff):x}",
            Kind: noteKind,
            Title: title.Text.Trim(),
            Body: text,
            Color: colors.SelectedItem as string ?? Spruce,
            BookId: existing?.BookId,
            Page: int.TryParse(page.Text, out var parsedPage) ? parsedPage : existing?.Page,
            Pinned: pinned.IsChecked == true,
            CreatedAt: existing?.CreatedAt ?? now,
            UpdatedAt: now);

        try
        {
            await Api.SaveNoteAsync(note);
            await LoadAsync();
        }
        catch (Exception ex)
        {
            StatusLabel.Text = ex.Message;
        }
    }

    private async Task DeleteAsync(Note note)
    {
        var dialog = new ContentDialog
        {
            Title = "Delete this note?",
            Content = new TextBlock
            {
                Text = note.IsSticky ? note.Body : note.Title,
                TextWrapping = TextWrapping.Wrap,
                MaxHeight = 160,
            },
            PrimaryButtonText = "Delete",
            CloseButtonText = "Keep it",
            DefaultButton = ContentDialogButton.Close,
            XamlRoot = XamlRoot,
        };
        if (await dialog.ShowAsync() != ContentDialogResult.Primary) return;

        try
        {
            await Api.DeleteNoteAsync(note.Id);
            await LoadAsync();
        }
        catch (Exception ex)
        {
            StatusLabel.Text = ex.Message;
        }
    }

    private async void Sync_Click(object sender, RoutedEventArgs e) => await LoadAsync();
}
