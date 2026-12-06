using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;

namespace Booklit.Windows;

public sealed partial class AuthPage : Page
{
    public AuthPage()
    {
        InitializeComponent();
        ServerUrl.Text = App.Api.BaseUrl;
    }

    private static ApiClient Api => App.Api;

    private void SignInTab_Click(object sender, RoutedEventArgs e) => ShowPanel(SignInPanel);
    private void CreateTab_Click(object sender, RoutedEventArgs e) => ShowPanel(CreatePanel);
    private void ShowRecover_Click(object sender, RoutedEventArgs e) => ShowPanel(RecoverPanel);
    private void Back_Click(object sender, RoutedEventArgs e) => ShowPanel(SignInPanel);

    private void ShowPanel(StackPanel panel)
    {
        SignInPanel.Visibility = panel == SignInPanel ? Visibility.Visible : Visibility.Collapsed;
        CreatePanel.Visibility = panel == CreatePanel ? Visibility.Visible : Visibility.Collapsed;
        RecoverPanel.Visibility = panel == RecoverPanel ? Visibility.Visible : Visibility.Collapsed;
        Message.Text = "";
    }

    private async void SignIn_Click(object sender, RoutedEventArgs e)
    {
        await Run(async () =>
        {
            var result = await Api.SignInAsync(SignInIdentifier.Text.Trim(), SignInPassword.Password);
            OnAuthenticated(result);
        });
    }

    private async void Create_Click(object sender, RoutedEventArgs e)
    {
        await Run(async () =>
        {
            var result = await Api.RegisterAsync(
                CreateEmail.Text.Trim(),
                CreateUsername.Text.Trim(),
                CreateName.Text.Trim(),
                CreatePassword.Password);
            OnAuthenticated(result);
        });
    }

    private async void Recover_Click(object sender, RoutedEventArgs e)
    {
        await Run(async () =>
        {
            var result = await Api.RecoverAsync(
                RecoverEmail.Text.Trim(),
                RecoverCode.Text.Trim(),
                RecoverPassword.Password);
            OnAuthenticated(result);
            await ShowRecoveryCodeAsync(result.RecoveryCode);
        });
    }

    private void Server_Click(object sender, RoutedEventArgs e)
    {
        var url = ServerUrl.Text.Trim().TrimEnd('/');
        if (!url.StartsWith("http", StringComparison.OrdinalIgnoreCase))
        {
            Message.Text = "The server address must start with https://";
            return;
        }
        Api.BaseUrl = url;
        App.Sessions.Save(Api.Token, Api.UserId, url);
        Message.Text = $"Server set to {url}";
    }

    private void OnAuthenticated(AuthResult result)
    {
        App.Sessions.Save(result.Token, result.Reader.Id, Api.BaseUrl);
        Message.Text = "";
        var shell = MainWindow.Shell;
        shell?.SetReader(result.Reader);
        shell?.ShowApp();
    }

    private async Task ShowRecoveryCodeAsync(string? code)
    {
        if (string.IsNullOrWhiteSpace(code)) return;

        var dialog = new ContentDialog
        {
            Title = "Your recovery code",
            Content = new StackPanel
            {
                Spacing = 8,
                Children =
                {
                    new TextBlock
                    {
                        Text = "Shown once. Write it on paper, not in a screenshot.",
                        TextWrapping = TextWrapping.Wrap,
                        FontSize = 12,
                    },
                    new TextBlock
                    {
                        Text = code,
                        FontFamily = new("Consolas"),
                        FontSize = 20,
                        FontWeight = Microsoft.UI.Text.FontWeights.SemiBold,
                        IsTextSelectionEnabled = true,
                        TextWrapping = TextWrapping.Wrap,
                    },
                    new TextBlock
                    {
                        Text = "This code plus your email resets your password with no mail server.",
                        TextWrapping = TextWrapping.Wrap,
                        FontSize = 12,
                    },
                },
            },
            CloseButtonText = "I saved it",
            XamlRoot = XamlRoot,
        };
        await dialog.ShowAsync();
    }

    private async Task Run(Func<Task> action)
    {
        Message.Text = "Working…";
        try
        {
            await action();
            Message.Text = "";
        }
        catch (ApiException ex)
        {
            Message.Text = ex.Message;
        }
        catch (Exception ex)
        {
            Message.Text = $"Network problem: {ex.Message}";
        }
    }
}
