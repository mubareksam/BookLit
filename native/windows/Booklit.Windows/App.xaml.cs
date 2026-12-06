using Microsoft.UI.Xaml;

namespace Booklit.Windows;

/// <summary>
/// One process, one account. The session token is protected with DPAPI for the
/// current Windows user, so another account on the machine cannot read it.
/// </summary>
public partial class App : Application
{
    private Window? _window;

    public App()
    {
        InitializeComponent();
    }

    public static SessionStore Sessions { get; } = new();
    public static ApiClient Api { get; } = new();

    protected override void OnLaunched(LaunchActivatedEventArgs args)
    {
        var (token, userId, baseUrl) = Sessions.Load();
        Api.BaseUrl = baseUrl;
        Api.UseSession(token, userId);

        // Stock before window: the app never flashes light paper on a dark desk.
        ThemeSwitcher.Apply(ThemeSwitcher.Load());

        _window = new MainWindow();
        _window.Activate();
    }
}
