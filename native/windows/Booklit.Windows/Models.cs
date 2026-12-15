using System.Text.Json;

namespace Booklit.Windows;

public sealed record Reader(
    string Id,
    string Username,
    string DisplayName,
    string Email,
    string GoalType,
    int GoalTarget,
    int StreakCount,
    int StrikeCount,
    string Bio = "",
    string Visibility = "readers")
{
    public static Reader? From(JsonElement? element)
    {
        if (element is not { } json || json.ValueKind != JsonValueKind.Object) return null;
        return new Reader(
            Id: Text(json, "id"),
            Username: Text(json, "username"),
            DisplayName: Text(json, "display_name") is { Length: > 0 } name ? name : Text(json, "username"),
            Email: Text(json, "email"),
            GoalType: Text(json, "reading_goal_type", "minutes_day"),
            GoalTarget: Int(json, "reading_goal_target", 30),
            StreakCount: Int(json, "streak_count"),
            StrikeCount: Int(json, "strike_count"),
            Bio: Text(json, "bio"),
            Visibility: Text(json, "profile_visibility", "readers") is { Length: > 0 } visibility
                ? visibility
                : "readers");
    }

    /// <summary>
    /// The row this reader would write to `profiles` — the same field names the
    /// website and the phone send, so one page is the same page everywhere.
    /// </summary>
    public System.Text.Json.Nodes.JsonObject ToPatch(
        string displayName,
        string bio,
        string visibility,
        int goalTarget) => new()
    {
        ["id"] = Id,
        ["display_name"] = displayName.Trim(),
        ["bio"] = bio.Trim().Length > 120 ? bio.Trim()[..120] : bio.Trim(),
        ["profile_visibility"] = visibility,
        ["reading_goal_target"] = goalTarget,
    };

    internal static string Text(JsonElement json, string name, string fallback = "") =>
        json.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String
            ? value.GetString() ?? fallback
            : fallback;

    internal static int Int(JsonElement json, string name, int fallback = 0) =>
        json.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.Number
            ? value.GetInt32()
            : fallback;
}

public sealed record Book(
    string Id,
    string Title,
    string Author,
    int PageCount,
    int CurrentPage,
    string Status,
    int Difficulty,
    /// <summary>
    /// The way this copy is read. An e-book is sealed by page turns, a paper book
    /// proved by a photograph — starting in the wrong mode asks a reader to scan a
    /// screen.
    /// </summary>
    string MediumDefault = "physical")
{
    public bool IsEbookByDefault => MediumDefault == "ebook";

    public double Progress => PageCount <= 0 ? 0 : Math.Clamp((double)CurrentPage / PageCount, 0, 1);
    public string ProgressLabel => $"p.{CurrentPage} / {PageCount}";

    public static Book From(JsonElement json) => new(
        Id: Reader.Text(json, "id"),
        Title: Reader.Text(json, "title", "Untitled"),
        Author: Reader.Text(json, "author", "Unknown"),
        PageCount: Reader.Int(json, "page_count"),
        CurrentPage: Reader.Int(json, "current_page"),
        Status: Reader.Text(json, "status", "reading"),
        Difficulty: Reader.Int(json, "difficulty_band", 3),
        MediumDefault: Reader.Text(json, "medium_default", "physical") is { Length: > 0 } medium
            ? medium
            : "physical");
}

public sealed record ReadingSession(
    string Id,
    string BookId,
    string EndedAt,
    double Minutes,
    int StartPage,
    int EndPage,
    bool Verified,
    int TrustScore,
    /// <summary>What proved this session, in one line. Null when nothing did.</summary>
    string? EvidenceLine = null)
{
    public static ReadingSession From(JsonElement json) => new(
        Id: Reader.Text(json, "id"),
        BookId: Reader.Text(json, "book_id"),
        EndedAt: Reader.Text(json, "ended_at"),
        Minutes: json.TryGetProperty("actual_minutes", out var m) && m.ValueKind == JsonValueKind.Number ? m.GetDouble() : 0,
        StartPage: Reader.Int(json, "start_page"),
        EndPage: Reader.Int(json, "end_page"),
        Verified: json.TryGetProperty("verified", out var v) && v.ValueKind == JsonValueKind.True,
        TrustScore: Reader.Int(json, "trust_score"),
        EvidenceLine: SessionEvidence.Line(
            json.TryGetProperty("evidence", out var e) && e.ValueKind == JsonValueKind.Object ? e : null));
}

/// <summary>
/// The proof in a sentence: the seal's numbers, the scan's verdict, the possession
/// answer, or the in-app page coverage. Mirrors `describeSessionEvidence` in
/// `src/lib/domain/evidence.ts` and `ReadingSession.evidenceLineOf` on Android —
/// the evidence is stored beside the session, so this is the record talking.
/// </summary>
public static class SessionEvidence
{
    private static double Percent(JsonElement json, string name)
    {
        if (!json.TryGetProperty(name, out var value) || value.ValueKind != JsonValueKind.Number) return 0;
        var ratio = value.GetDouble();
        return Math.Round(Math.Clamp(ratio, 0, 1) * 100);
    }

    private static bool Flag(JsonElement json, string name) =>
        json.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.True;

    public static string? Line(JsonElement? evidence)
    {
        if (evidence is not { } json) return null;

        if (json.TryGetProperty("ereaderSeal", out var seal) && seal.ValueKind == JsonValueKind.Object)
        {
            return $"{Reader.Text(seal, "verdict", "thin")} · {Reader.Int(seal, "turns")} turns · " +
                   $"{Percent(seal, "coverage")}% in front · {Reader.Int(seal, "medianDwellSeconds")}s a page";
        }

        if (json.TryGetProperty("scan", out var scan) && scan.ValueKind == JsonValueKind.Object)
        {
            if (scan.TryGetProperty("challenge", out var challenge) &&
                challenge.ValueKind == JsonValueKind.Object &&
                Flag(challenge, "attempted"))
            {
                var page = Reader.Int(challenge, "page");
                var where = page > 0 ? $"p.{page}" : "an earlier page";
                return $"possession {(Flag(challenge, "passed") ? "answered" : "missed")} · {where}";
            }

            foreach (var side in new[] { "start", "end" })
            {
                if (!scan.TryGetProperty(side, out var page) || page.ValueKind != JsonValueKind.Object) continue;
                var matched = Percent(page, "textMatchRatio");
                var verdict = Reader.Text(page, "verdict", "checked");
                return matched > 0 ? $"scan {verdict} · {matched}% of the words matched" : $"scan {verdict}";
            }

            if (Flag(scan, "underReview")) return "scan under review by a reader";
        }

        if (json.TryGetProperty("digital", out var digital) && digital.ValueKind == JsonValueKind.Object)
        {
            var visible = Percent(digital, "visiblePageRatio");
            if (visible > 0) return $"in-app · {visible}% of pages visible";
            if (digital.TryGetProperty("chunkDwellSatisfied", out var dwell) && dwell.ValueKind == JsonValueKind.False)
            {
                return "in-app · pages moved faster than they were read";
            }
        }

        return null;
    }
}

/// <summary>
/// Two kinds, one desk: a sticky is a thought kept in sight, a note is a page.
/// The same shape the web client stores, so the desk is shared.
/// </summary>
public sealed record Note(
    string Id,
    string Kind,
    string Title,
    string Body,
    string Color,
    string? BookId,
    int? Page,
    bool Pinned,
    string CreatedAt,
    string UpdatedAt)
{
    public bool IsSticky => Kind == "sticky";

    public string MetaLabel => IsSticky
        ? "sticky"
        : Page is { } page ? $"p.{page}" : "note";

    public static Note From(JsonElement json)
    {
        var kind = Reader.Text(json, "kind", "note");
        if (kind != "sticky" && kind != "note") kind = "note";

        string? bookId = null;
        if (json.TryGetProperty("book_id", out var book) && book.ValueKind == JsonValueKind.String)
        {
            bookId = book.GetString();
        }

        int? page = null;
        if (json.TryGetProperty("page", out var pageJson) && pageJson.ValueKind == JsonValueKind.Number)
        {
            page = pageJson.GetInt32();
        }

        var created = Reader.Text(json, "created_at", DateTimeOffset.UtcNow.ToString("o"));

        return new Note(
            Id: Reader.Text(json, "id"),
            Kind: kind,
            Title: Reader.Text(json, "title"),
            Body: Reader.Text(json, "body"),
            Color: Reader.Text(json, "color", "spruce"),
            BookId: bookId,
            Page: page,
            Pinned: json.TryGetProperty("pinned", out var pinned) && pinned.ValueKind == JsonValueKind.True,
            CreatedAt: created,
            UpdatedAt: Reader.Text(json, "updated_at", created));
    }
}

/// <summary>What the server decided about a session. The client never invents this.</summary>
/// <summary>
/// One line of the server's reasoning: the label, the sentence that explains it,
/// and what to do next. The window prints them as given, so the desktop and the
/// phone cannot disagree about why a session lost its seal.
/// </summary>
public sealed record VerdictFlag(string Code, string Label, string Explanation, string CureHint, string Severity);

public sealed record SessionVerdict(
    bool Verified,
    string Tier,
    int TrustScore,
    string Message,
    int HonestyBefore,
    int HonestyAfter,
    int HonestyDelta,
    double MinutesLogged,
    int WordsPerMinute,
    double ExpectedMinutes,
    bool ChallengeEligible,
    bool StrikeIssued,
    bool HasLineEvidence,
    IReadOnlyList<VerdictFlag> Flags)
{
    public string TierLabel => Verified ? "verified" : Tier switch
    {
        "none" => "logged, not scanned",
        _ => Tier,
    };

    public string HonestyLabel => HonestyDelta == 0
        ? $"{HonestyAfter}/1000 · unchanged"
        : $"{HonestyAfter}/1000 · {(HonestyDelta > 0 ? "+" : "")}{HonestyDelta}";
}

public sealed record FeedEntry(string Username, string Summary, string When);

public sealed record SearchHit(
    string Title,
    string Author,
    string Isbn,
    int PageCount,
    IReadOnlyList<string> Genre,
    int Difficulty,
    string Description)
{
    public string Subtitle => $"{Author} · {PageCount}p";
}

public sealed class Snapshot
{
    public Reader? Reader { get; init; }
    public IReadOnlyList<Book> Books { get; init; } = Array.Empty<Book>();
    public IReadOnlyList<ReadingSession> Sessions { get; init; } = Array.Empty<ReadingSession>();
    public IReadOnlyList<Note> Notes { get; init; } = Array.Empty<Note>();

    public IReadOnlyList<TbrCard> Pile =>
        Books.Where(b => b.Status == "tbr")
              .Select(b => new TbrCard(b))
              .ToList();

    public int VerifiedSessions => Sessions.Count(s => s.Verified);

    public int TotalPages => Sessions.Sum(s => Math.Max(0, s.EndPage - s.StartPage));

    public Book? ActiveBook => Books.FirstOrDefault(b => b.Status == "reading");

    public double MinutesToday =>
        Sessions.Where(s => s.EndedAt.StartsWith(DateTime.Now.ToString("yyyy-MM-dd"), StringComparison.Ordinal))
                .Sum(s => s.Minutes);

    public int AverageHonesty =>
        Sessions.Count == 0 ? 1000 : (int)Sessions.Take(12).Average(s => s.TrustScore);

    public static Snapshot From(JsonElement? snapshot)
    {
        if (snapshot is not { } json || json.ValueKind != JsonValueKind.Object)
            return new Snapshot();

        var books = new List<Book>();
        if (json.TryGetProperty("books", out var booksJson) && booksJson.ValueKind == JsonValueKind.Object)
        {
            foreach (var entry in booksJson.EnumerateObject())
            {
                books.Add(Book.From(entry.Value));
            }
        }

        var sessions = new List<ReadingSession>();
        if (json.TryGetProperty("sessions", out var sessionsJson) && sessionsJson.ValueKind == JsonValueKind.Object)
        {
            foreach (var entry in sessionsJson.EnumerateObject())
            {
                sessions.Add(ReadingSession.From(entry.Value));
            }
        }

        var notes = new List<Note>();
        if (json.TryGetProperty("notes", out var notesJson) && notesJson.ValueKind == JsonValueKind.Object)
        {
            foreach (var entry in notesJson.EnumerateObject())
            {
                if (entry.Value.ValueKind == JsonValueKind.Object) notes.Add(Note.From(entry.Value));
            }
        }

        Reader? reader = null;
        if (json.TryGetProperty("profile", out var profile))
        {
            reader = Reader.From(profile);
        }

        return new Snapshot
        {
            Reader = reader,
            Books = books.OrderBy(b => b.Title, StringComparer.OrdinalIgnoreCase).ToList(),
            Sessions = sessions.OrderByDescending(s => s.EndedAt, StringComparer.Ordinal).ToList(),
            // Stickies first, then newest page notes: the desk, not a filing cabinet.
            Notes = notes
                .OrderByDescending(n => n.Pinned)
                .ThenByDescending(n => n.IsSticky)
                .ThenByDescending(n => n.UpdatedAt, StringComparer.Ordinal)
                .ToList(),
        };
    }
}

public sealed record AuthResult(string Token, Reader Reader, Snapshot Snapshot, string? RecoveryCode);

/// <summary>The next book in the pile, with the one number that matters: how long.</summary>
public sealed record TbrCard(Book Book)
{
    /// <summary>Minutes at an unhurried 238 words per minute, ~280 words a page.</summary>
    public int EstimatedMinutes => Math.Max(15, (int)Math.Round(Book.PageCount * 280 / 238.0));
}

/// <summary>
/// The server's shortlist: what this reader's taste is, who reads like them, and
/// what they have not met yet. Mirrors `ReaderMatch` and `BookMatch` in
/// `src/lib/domain/discovery.ts` — the ranking is the server's, not this app's.
/// </summary>
public sealed record TasteSummary(
    IReadOnlyList<string> TopGenres,
    string Summary,
    double Confidence,
    int MinutesPerDay,
    int FinishedCount)
{
    public static TasteSummary? From(JsonElement? element)
    {
        if (element is not { } json || json.ValueKind != JsonValueKind.Object) return null;
        return new TasteSummary(
            TopGenres: Strings(json, "topGenres"),
            Summary: Reader.Text(json, "summary"),
            Confidence: json.TryGetProperty("confidence", out var c) && c.ValueKind == JsonValueKind.Number ? c.GetDouble() : 0,
            MinutesPerDay: Reader.Int(json, "minutesPerDay"),
            FinishedCount: Reader.Int(json, "finishedCount"));
    }

    internal static List<string> Strings(JsonElement json, string name)
    {
        if (!json.TryGetProperty(name, out var value) || value.ValueKind != JsonValueKind.Array) return new();
        return value.EnumerateArray()
            .Where(item => item.ValueKind == JsonValueKind.String)
            .Select(item => item.GetString() ?? string.Empty)
            .Where(text => text.Length > 0)
            .ToList();
    }
}

public sealed record DiscoveredReader(
    string UserId,
    string Username,
    string DisplayName,
    int Score,
    IReadOnlyList<string> SharedGenres,
    IReadOnlyList<string> Reasons,
    IReadOnlyList<string> CurrentlyReading,
    bool IsTethered,
    int VerifiedMinutesTotal,
    int StreakCount)
{
    public static DiscoveredReader From(JsonElement json) => new(
        UserId: Reader.Text(json, "userId"),
        Username: Reader.Text(json, "username"),
        DisplayName: Reader.Text(json, "displayName") is { Length: > 0 } name ? name : Reader.Text(json, "username"),
        Score: json.TryGetProperty("score", out var score) && score.ValueKind == JsonValueKind.Number
            ? (int)Math.Round(score.GetDouble())
            : 0,
        SharedGenres: TasteSummary.Strings(json, "sharedGenres"),
        Reasons: TasteSummary.Strings(json, "reasons"),
        CurrentlyReading: TasteSummary.Strings(json, "currentlyReading"),
        IsTethered: json.TryGetProperty("isTethered", out var tethered) && tethered.ValueKind == JsonValueKind.True,
        VerifiedMinutesTotal: json.TryGetProperty("verifiedMinutesTotal", out var minutes) && minutes.ValueKind == JsonValueKind.Number
            ? (int)Math.Round(minutes.GetDouble())
            : 0,
        StreakCount: Reader.Int(json, "streakCount"));
}

public sealed record DiscoveredBook(
    string Title,
    string Author,
    string Isbn,
    int PageCount,
    IReadOnlyList<string> Genre,
    int Difficulty,
    string Description,
    int EstimatedMinutes,
    IReadOnlyList<string> Reasons)
{
    public double EstimatedHours => Math.Round(EstimatedMinutes / 6.0) / 10.0;

    public static DiscoveredBook? From(JsonElement json)
    {
        if (!json.TryGetProperty("seed", out var seed) || seed.ValueKind != JsonValueKind.Object) return null;
        return new DiscoveredBook(
            Title: Reader.Text(seed, "title"),
            Author: Reader.Text(seed, "author", "Unknown"),
            Isbn: Reader.Text(seed, "isbn"),
            PageCount: Reader.Int(seed, "page_count"),
            Genre: TasteSummary.Strings(seed, "genre"),
            Difficulty: Reader.Int(seed, "difficulty_band", 3),
            Description: Reader.Text(seed, "description"),
            EstimatedMinutes: Reader.Int(json, "estimatedMinutes"),
            Reasons: TasteSummary.Strings(json, "reasons"));
    }
}

/// <summary>
/// One challenge as the server ranks it: what is being counted, how much of it,
/// and what this reader has actually earned. The participant list is the truth —
/// a challenge has no score of its own that a client could inflate.
/// </summary>
public sealed record ChallengeRow(
    string Id,
    string Title,
    string Description,
    string CreatorName,
    string Metric,
    int TargetValue,
    bool Strict,
    string EndsAt,
    int Participants,
    bool Joined,
    int MyValue)
{
    public string MetricLabel => Metric == "verified_pages" ? "pages" : "minutes";

    public string TargetLabel => $"{TargetValue} {MetricLabel}";

    public static ChallengeRow From(JsonElement json, string? userId)
    {
        var count = 0;
        var joined = false;
        var mine = 0;
        var metric = Reader.Text(json, "metric", "verified_minutes");
        if (json.TryGetProperty("participants", out var parts) && parts.ValueKind == JsonValueKind.Array)
        {
            foreach (var part in parts.EnumerateArray())
            {
                if (part.ValueKind != JsonValueKind.Object) continue;
                count++;
                var partUser = Reader.Text(part, "userId");
                if (userId is null || partUser != userId) continue;
                joined = true;
                mine = metric == "verified_pages"
                    ? Reader.Int(part, "verifiedPages")
                    : Reader.Int(part, "verifiedMinutes");
            }
        }
        return new ChallengeRow(
            Id: Reader.Text(json, "id"),
            Title: Reader.Text(json, "title", "Reading challenge"),
            Description: Reader.Text(json, "description"),
            CreatorName: Reader.Text(json, "creator_name"),
            Metric: metric,
            TargetValue: Reader.Int(json, "target_value"),
            Strict: json.TryGetProperty("strict_verification", out var strict) && strict.ValueKind == JsonValueKind.True,
            EndsAt: Reader.Text(json, "ends_at"),
            Participants: count,
            Joined: joined,
            MyValue: mine);
    }
}

/// <summary>
/// A duel: one reader against one reader over the same verified metric. Both
/// sides come from the server's participant objects, so the two numbers on
/// screen are the two numbers in the database.
/// </summary>
public sealed record DuelRow(
    string Id,
    string Title,
    string Metric,
    int TargetValue,
    int DurationHours,
    string Status,
    string ChallengerName,
    string ChallengerId,
    string? OpponentName,
    string? OpponentId,
    string? InvitedUsername,
    string? WinnerId,
    string? MySide,
    int MyProgress,
    int RivalProgress)
{
    public bool IsMine => MySide is not null;

    public bool AwaitingMe => Status == "open" && MySide is null;

    public string MetricLabel => Metric == "verified_pages" ? "pages" : "minutes";

    public static DuelRow From(JsonElement json, string? userId)
    {
        JsonElement? challenger = json.TryGetProperty("challenger", out var c) && c.ValueKind == JsonValueKind.Object ? c : null;
        JsonElement? opponent = json.TryGetProperty("opponent", out var o) && o.ValueKind == JsonValueKind.Object ? o : null;
        var challengerId = challenger is { } ch ? Reader.Text(ch, "userId") : string.Empty;
        var opponentId = opponent is { } op ? Reader.Text(op, "userId") : null;
        if (string.IsNullOrEmpty(opponentId)) opponentId = null;
        var metric = Reader.Text(json, "metric", "verified_minutes");

        static int Progress(JsonElement? node, string metric)
        {
            if (node is not { } json) return 0;
            return metric == "verified_pages"
                ? Reader.Int(json, "verifiedPages")
                : Reader.Int(json, "verifiedMinutes");
        }

        static string Name(JsonElement node, string fallback)
        {
            var display = Reader.Text(node, "displayName");
            if (display.Length > 0) return display;
            var username = Reader.Text(node, "username");
            return username.Length > 0 ? username : fallback;
        }

        var challengerProgress = Progress(challenger, metric);
        var opponentProgress = Progress(opponent, metric);
        string? mine = userId is null ? null
            : userId == challengerId ? "challenger"
            : opponentId is not null && userId == opponentId ? "opponent"
            : null;

        var invited = Reader.Text(json, "invited_username");
        var winner = Reader.Text(json, "winner_user_id");

        return new DuelRow(
            Id: Reader.Text(json, "id"),
            Title: Reader.Text(json, "title", "Duel"),
            Metric: metric,
            TargetValue: Reader.Int(json, "target_value"),
            DurationHours: json.TryGetProperty("duration_hours", out var hours) && hours.ValueKind == JsonValueKind.Number ? hours.GetInt32() : 24,
            Status: Reader.Text(json, "status", "open"),
            ChallengerName: challenger is { } chn ? Name(chn, "A reader") : "A reader",
            ChallengerId: challengerId,
            OpponentName: opponent is { } opn ? Name(opn, "A reader") : null,
            OpponentId: opponentId,
            InvitedUsername: invited is "null" or "" ? null : invited,
            WinnerId: winner is "null" or "" ? null : winner,
            MySide: mine,
            MyProgress: mine == "opponent" ? opponentProgress : challengerProgress,
            RivalProgress: mine == "opponent" ? challengerProgress : opponentProgress);
    }
}

public sealed record Discovery(
    TasteSummary? Taste,
    IReadOnlyList<DiscoveredReader> Readers,
    IReadOnlyList<DiscoveredBook> Books)
{
    public bool IsEmpty => Readers.Count == 0 && Books.Count == 0;

    public static Discovery From(JsonElement json)
    {
        var readers = new List<DiscoveredReader>();
        if (json.TryGetProperty("readers", out var readerArray) && readerArray.ValueKind == JsonValueKind.Array)
        {
            readers.AddRange(readerArray.EnumerateArray()
                .Where(item => item.ValueKind == JsonValueKind.Object)
                .Select(DiscoveredReader.From));
        }

        var books = new List<DiscoveredBook>();
        if (json.TryGetProperty("books", out var bookArray) && bookArray.ValueKind == JsonValueKind.Array)
        {
            foreach (var item in bookArray.EnumerateArray().Where(item => item.ValueKind == JsonValueKind.Object))
            {
                if (DiscoveredBook.From(item) is { } book) books.Add(book);
            }
        }

        return new Discovery(
            Taste: TasteSummary.From(json.TryGetProperty("taste", out var taste) ? taste : null),
            Readers: readers,
            Books: books);
    }
}
