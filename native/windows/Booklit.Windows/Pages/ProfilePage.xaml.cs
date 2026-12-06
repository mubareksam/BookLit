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
        HandleLabel.Text = reader is null ? "" : $"@{reader.Username} · {reader.Email}";
        BuildLabel.Text = "Booklit for Windows · WinUI 3 · native, no embedded browser";
        ServerLabel.Text = $"Server: {App.Api.BaseUrl}";

        try
        {
            var snapshot = await App.Api.GetSnapshotAsync();
            MainWindow.Shell?.SetReader(snapshot.Reader ?? reader);
            HonestyLabel.Text = $"{snapshot.AverageHonesty}/1000 HONEST";
            StatsLabel.Text = $"{snapshot.Books.Count} books · {snapshot.Sessions.Count} sessions · {snapshot.Reader?.StreakCount ?? reader?.StreakCount ?? 0}-day streak";
        }
        catch (Exception ex)
        {
            StatsLabel.Text = ex.Message;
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
        MainWindow.Shell?.ShowAuth();
    }
}
