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
/// <summary>One page turned while reading, and how far into the session.</summary>
public sealed record PageTurn(long At, int Page);

/// <summary>A few words typed from the page just finished.</summary>
public sealed record RecallAnchor(int Page, long At, string Text);

public sealed class LiveSession
{
    private readonly Stopwatch _clock = Stopwatch.StartNew();
    private readonly Random _random = new();

    private long _foregroundSeconds;
    private bool _windowActive = true;
    private DateTimeOffset _nextProbeAt = DateTimeOffset.UtcNow.AddMinutes(4);
    private DateTimeOffset _probeDeadline = DateTimeOffset.MinValue;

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

    /// <summary>"physical" or "ebook". The two are proved by different things.</summary>
    public string Medium { get; set; } = "physical";

    public bool IsEreader => Medium == "ebook";

    /// <summary>Pages turned in the app. This is the e-reader's evidence.</summary>
    public List<PageTurn> PageTurns { get; } = new();

    public List<RecallAnchor> Anchors { get; } = new();

    /// <summary>Seconds this window was actually in front. Background time is not reading.</summary>
    public long ForegroundSeconds => _foregroundSeconds;

    public int ProbesAsked { get; private set; }

    public int ProbesPassed { get; private set; }

    public bool ProbeOpen { get; private set; }

    public int ProbeSecondsLeft { get; private set; }

    public bool AnchorsDue { get; private set; }

    public string? SealNote { get; private set; }

    /// <summary>
    /// The passage check the server set when this session opened. The prompt and
    /// the choices live here; the answer lives inside the signed token, which this
    /// process can carry but cannot read.
    /// </summary>
    public string? CheckPrompt { get; set; }
    public List<string> CheckOptions { get; } = new();
    public string? CheckToken { get; set; }
    public int? CheckPage { get; set; }
    public int? CheckChoice { get; set; }

    /// <summary>The signed receipt from a voice check taken during this session.</summary>
    public string? VoiceReceipt { get; set; }
    public string? VoiceNote { get; set; }

    /// <summary>Where the reader is now, according to the turns they recorded.</summary>
    public int PageNow => StartPage + PageTurns.Count + 1;

    /// <summary>
    /// What the seal would credit *right now*: the same sum the server performs
    /// with the same turns. Foreground time alone is not credit — the clock says
    /// how long the window was awake, the pages say how much was read.
    /// </summary>
    public long CreditedSeconds => EreaderCredit.CreditedSeconds(PageTurns, ElapsedSeconds, _foregroundSeconds);

    public double CreditedMinutes => Math.Round(CreditedSeconds / 6.0) / 10.0;

    /// <summary>
    /// Called when the window is activated or deactivated. A book you are not
    /// looking at is not being read, and the seal measures that instead of trusting it.
    /// </summary>
    public void NoteForeground(bool active) => _windowActive = active;

    /// <summary>Driven by the shell's clock tick: counts foreground seconds and probes.</summary>
    public void Tick(DateTimeOffset now)
    {
        if (IsEreader && _windowActive) _foregroundSeconds++;

        if (!IsEreader) return;

        if (ProbeOpen)
        {
            ProbeSecondsLeft = Math.Max(0, (int)Math.Ceiling((_probeDeadline - now).TotalSeconds));
            if (now >= _probeDeadline)
            {
                ProbeOpen = false;
                SealNote = "A timed check was missed.";
            }
            return;
        }

        if (now >= _nextProbeAt && ElapsedSeconds >= 60)
        {
            ProbesAsked++;
            ProbeOpen = true;
            ProbeSecondsLeft = 120;
            _probeDeadline = now.AddSeconds(120);
            SealNote = "Turn the page to keep this session sealed.";
            _nextProbeAt = now.AddMinutes(4 + _random.Next(5));
        }
    }

    /// <summary>
    /// A page turn: the one action an e-reader reader actually performs.
    ///
    /// It records when and where, answers a timed check if one is open, and every
    /// fourth turn asks for the opening words of the page just left.
    /// </summary>
    public void TurnPage()
    {
        if (!IsEreader) return;
        var page = PageNow;
        var answered = ProbeOpen;
        PageTurns.Add(new PageTurn(ElapsedSeconds, page));
        if (answered)
        {
            ProbesPassed++;
            ProbeOpen = false;
            ProbeSecondsLeft = 0;
            SealNote = "Timed check answered by turning the page.";
        }
        // The same cadence test the server runs on this list before it seals the
        // session: a manufactured rhythm is worth knowing about now, not later.
        if (EreaderCredit.MetronomicCadence(PageTurns))
        {
            SealNote = "Your page turns are perfectly even — that reads like a timer, not a reader.";
            return;
        }
        AnchorsDue = PageTurns.Count % 4 == 0;
        if (AnchorsDue) SealNote = $"Type the opening words of page {page - 1}.";
    }

    /// <summary>Records a recall anchor. Returns false when the words are too few.</summary>
    public bool RecordAnchor(string text)
    {
        var trimmed = (text ?? string.Empty).Trim();
        if (!SealAnchor.LooksLikeProse(trimmed))
        {
            SealNote = "That does not look like a line from the page. Type the actual words — four or more of them.";
            return false;
        }
        Anchors.Add(new RecallAnchor(Math.Max(1, PageNow - 1), ElapsedSeconds, trimmed));
        AnchorsDue = false;
        SealNote = null;
        return true;
    }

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
