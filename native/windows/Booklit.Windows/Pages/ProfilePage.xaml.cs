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

    private void SignOut_Click(object sender, RoutedEventArgs e)
    {
        App.Sessions.Clear();
        App.Api.UseSession(null, null);
        MainWindow.Shell?.SetReader(null);
        // Back to the guest shelf, not to a wall: the app stays open.
        MainWindow.Shell?.ShowApp();
    }
}
