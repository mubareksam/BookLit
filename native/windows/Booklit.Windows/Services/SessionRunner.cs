using System.Diagnostics;

namespace Booklit.Windows;

/// <summary>
/// A session that is actually happening.
///
/// The old desktop flow asked the reader how many minutes they had read and
/// believed the answer. This keeps a stopwatch from the moment the start page is
/// entered, so the minutes sent to the scorer are the minutes that elapsed on
/// this machine — the same evidence the phone collects.
/// </summary>
public sealed class LiveSession
{
    private readonly Stopwatch _clock = Stopwatch.StartNew();

    public LiveSession(Book book, int startPage, string startLine)
    {
        Book = book;
        StartPage = startPage;
        StartLine = startLine;
        StartedAt = DateTimeOffset.UtcNow;
    }

    public Book Book { get; }
    public int StartPage { get; }
    public string StartLine { get; }

    /// <summary>
    /// What the camera read on the opening page, if the reader scanned it.
    /// Words and measurements only; the frame was deleted when it was read.
    /// </summary>
    public PageScan? StartScan { get; set; }
    public DateTimeOffset StartedAt { get; }

    public long ElapsedSeconds => (long)_clock.Elapsed.TotalSeconds;

    public double Minutes => Math.Round(ElapsedSeconds / 6.0) / 10.0;

    public string ClockLabel
    {
        get
        {
            var span = TimeSpan.FromSeconds(ElapsedSeconds);
            return span.TotalHours >= 1
                ? $"{(int)span.TotalHours}:{span.Minutes:00}:{span.Seconds:00}"
                : $"{span.Minutes}:{span.Seconds:00}";
        }
    }
}

public static class SessionRunner
{
    public static LiveSession? Current { get; private set; }

    /// <summary>Raised whenever a session starts or stops, so the shell can redraw its bar.</summary>
    public static event Action? Changed;

    public static bool Active => Current is not null;

    public static void Begin(Book book, int startPage, string startLine)
    {
        Current = new LiveSession(book, startPage, startLine);
        Changed?.Invoke();
    }

    public static void Cancel()
    {
        Current = null;
        Changed?.Invoke();
    }

    public static LiveSession? Finish()
    {
        var session = Current;
        Current = null;
        Changed?.Invoke();
        return session;
    }
}
