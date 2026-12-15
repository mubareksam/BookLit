using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;

namespace Booklit.Windows;

public sealed partial class ProfilePage : Page
{
    public ProfilePage()
    {
        InitializeComponent();
        Loaded += async (_, _) => await LoadAsync();
    }

    private async Task LoadAsync()
    {
        var reader = MainWindow.Shell?.CurrentReader;
        NameLabel.Text = reader?.DisplayName ?? "Reader";
        FillEditor(reader);
        HandleLabel.Text = reader is null ? "" : $"@{reader.Username} · {reader.Email}";
        BuildLabel.Text = "Booklit for Windows · WinUI 3 · native, no embedded browser";
        ServerLabel.Text = $"Server: {App.Api.BaseUrl}";

        if (!App.Api.IsSignedIn)
        {
            NameLabel.Text = "Not signed in";
            HandleLabel.Text = "Create an account to keep a shelf, a streak and your place in a book.";
            HonestyLabel.Text = "NO ACCOUNT";
            StatsLabel.Text = "Everything is readable signed out; nothing is saved.";
            RecoveryLabel.Text = "Sign in to mint a recovery code.";
            return;
        }

        try
        {
            var snapshot = await App.Api.GetSnapshotAsync();
            MainWindow.Shell?.SetReader(snapshot.Reader ?? reader);
            FillEditor(snapshot.Reader ?? reader);
            HonestyLabel.Text = $"{snapshot.AverageHonesty}/1000 HONEST";
            StatsLabel.Text = $"{snapshot.Books.Count} books · {snapshot.Sessions.Count} sessions · {snapshot.Reader?.StreakCount ?? reader?.StreakCount ?? 0}-day streak";
        }
        catch (Exception ex)
        {
            StatsLabel.Text = ex.Message;
        }
    }

    /// <summary>Fill the editor from the account the shell is holding.</summary>
    private void FillEditor(Reader? reader)
    {
        if (reader is null) return;
        NameBox.Text = reader.DisplayName;
        BioBox.Text = reader.Bio;
        GoalBox.Value = reader.GoalTarget;
        var visibility = string.IsNullOrWhiteSpace(reader.Visibility) ? "readers" : reader.Visibility;
        PublicChoice.IsChecked = visibility == "public";
        ReadersChoice.IsChecked = visibility == "readers";
        PrivateChoice.IsChecked = visibility == "private";
    }

    private string ChosenVisibility() =>
        PublicChoice.IsChecked == true ? "public"
        : PrivateChoice.IsChecked == true ? "private"
        : "readers";

    private async void SaveProfile_Click(object sender, RoutedEventArgs e)
    {
        var reader = MainWindow.Shell?.CurrentReader;
        if (reader is null || !App.Api.IsSignedIn)
        {
            ProfileStatus.Text = "Sign in to edit your page.";
            return;
        }

        var name = NameBox.Text.Trim();
        if (name.Length == 0)
        {
            ProfileStatus.Text = "A page needs a name.";
            return;
        }

        var goal = double.IsNaN(GoalBox.Value) ? reader.GoalTarget : (int)Math.Round(GoalBox.Value);
        SaveProfileButton.IsEnabled = false;
        ProfileStatus.Text = "Saving…";
        try
        {
            await App.Api.SaveProfileAsync(reader, name, BioBox.Text, ChosenVisibility(), Math.Clamp(goal, 5, 480));
            var snapshot = await App.Api.GetSnapshotAsync();
            if (snapshot.Reader is { } saved)
            {
                MainWindow.Shell?.SetReader(saved);
                FillEditor(saved);
                NameLabel.Text = saved.DisplayName;
            }
            ProfileStatus.Text = "Saved. The same page is on your phone and in the browser.";
        }
        catch (Exception ex)
        {
            ProfileStatus.Text = ex.Message;
        }
        finally
        {
            SaveProfileButton.IsEnabled = true;
        }
    }

    private async void Mint_Click(object sender, RoutedEventArgs e)
    {
        try
        {
            var code = await App.Api.MintRecoveryCodeAsync();
            RecoveryLabel.Text = code ?? "The server did not return a code.";
        }
        catch (Exception ex)
        {
            RecoveryLabel.Text = ex.Message;
        }
    }

    private async void Sync_Click(object sender, RoutedEventArgs e) => await LoadAsync();

    private async void ExportJson_Click(object sender, RoutedEventArgs e) => await SaveArchiveAsync("json");

    private async void ExportCsv_Click(object sender, RoutedEventArgs e) => await SaveArchiveAsync("csv");

    /// <summary>
    /// Save the server's archive to the reader's Documents folder. The file is
    /// written exactly as the server sent it — nothing reformatted, nothing
    /// dropped — and the path is shown so it can be found again.
    /// </summary>
    private async Task SaveArchiveAsync(string format)
    {
        ExportStatus.Text = "Asking the server for your archive…";
        try
        {
            var content = await App.Api.ExportArchiveAsync(format);
            var folder = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);
            var directory = Path.Combine(folder, "Booklit");
            Directory.CreateDirectory(directory);
            var path = Path.Combine(directory, $"booklit-archive-{DateTime.Now:yyyy-MM-dd}.{format}");
            await File.WriteAllTextAsync(path, content);
            var size = new FileInfo(path).Length;
            ExportStatus.Text = $"Saved {size / 1024.0:0.0} KB to {path}";
        }
        catch (Exception ex)
        {
            ExportStatus.Text = ex.Message;
        }
    }

    /// <summary>
    /// A file picker pinned to the window: an unpackaged WinUI app cannot open one
    /// without a window handle, and a picker that silently fails is worse than a
    /// picker that is not there.
    /// </summary>
    private async void Restore_Click(object sender, RoutedEventArgs e)
    {
        ExportStatus.Text = "Choose the archive to restore…";
        try
        {
            // `global::` because this app's own namespace is Booklit.Windows, and
            // `Windows.Storage` inside it would resolve to Booklit.Windows.Storage.
            var picker = new global::Windows.Storage.Pickers.FileOpenPicker();
            picker.FileTypeFilter.Add(".json");
            if (MainWindow.Shell is null)
            {
                ExportStatus.Text = "The window is not ready yet. Try again in a moment.";
                return;
            }
            var hwnd = global::WinRT.Interop.WindowNative.GetWindowHandle(MainWindow.Shell);
            global::WinRT.Interop.InitializeWithWindow.Initialize(picker, hwnd);
            var file = await picker.PickSingleFileAsync();
            if (file is null)
            {
                ExportStatus.Text = string.Empty;
                return;
            }

            var json = await File.ReadAllTextAsync(file.Path);
            ExportStatus.Text = "Restoring…";
            var result = await App.Api.ImportArchiveAsync(json);
            var counts = result["restored"];
            var parts = new List<string>();
            foreach (var key in new[] { "books", "sessions", "notes", "tbr", "verificationEvents" })
            {
                var value = counts?[key]?.GetValue<int>() ?? 0;
                if (value > 0) parts.Add($"{value} {key}");
            }
            ExportStatus.Text = parts.Count == 0 ? "That archive held nothing new." : $"Restored {string.Join(", ", parts)}.";
            await LoadAsync();
        }
        catch (Exception ex)
        {
            ExportStatus.Text = ex.Message;
        }
    }

    private void DeleteBox_TextChanged(object sender, TextChangedEventArgs e)
    {
        var armed = DeleteBox.Text.Trim().ToUpperInvariant() == "DELETE";
        DeleteAccountButton.IsEnabled = armed;
        DeleteAccountButton.Content = armed ? "Tear out this page" : "Locked";
        if (!armed) DeleteStatus.Text = string.Empty;
    }

    private async void DeleteAccount_Click(object sender, RoutedEventArgs e)
    {
        DeleteAccountButton.IsEnabled = false;
        DeleteStatus.Text = "Deleting…";
        try
        {
            await App.Api.DeleteAccountAsync();
            App.Sessions.Clear();
            MainWindow.Shell?.SetReader(null);
            MainWindow.Shell?.ShowApp();
            DeleteStatus.Text = "Deleted. There is no account here any more.";
        }
        catch (Exception ex)
        {
            DeleteStatus.Text = ex.Message;
            DeleteAccountButton.IsEnabled = true;
        }
    }

    private void SignOut_Click(object sender, RoutedEventArgs e)
    {
        App.Sessions.Clear();
        App.Api.UseSession(null, null);
        MainWindow.Shell?.SetReader(null);
        // Back to the guest shelf, not to a wall: the app stays open.
        MainWindow.Shell?.ShowApp();
    }
}
