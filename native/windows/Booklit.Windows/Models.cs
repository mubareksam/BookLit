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
    int StrikeCount)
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
            StrikeCount: Int(json, "strike_count"));
    }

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
    int Difficulty)
{
    public double Progress => PageCount <= 0 ? 0 : Math.Clamp((double)CurrentPage / PageCount, 0, 1);
    public string ProgressLabel => $"p.{CurrentPage} / {PageCount}";

    public static Book From(JsonElement json) => new(
        Id: Reader.Text(json, "id"),
        Title: Reader.Text(json, "title", "Untitled"),
        Author: Reader.Text(json, "author", "Unknown"),
        PageCount: Reader.Int(json, "page_count"),
        CurrentPage: Reader.Int(json, "current_page"),
        Status: Reader.Text(json, "status", "reading"),
        Difficulty: Reader.Int(json, "difficulty_band", 3));
}

public sealed record ReadingSession(
    string Id,
    string BookId,
    string EndedAt,
    double Minutes,
    int StartPage,
    int EndPage,
    bool Verified,
    int TrustScore)
{
    public static ReadingSession From(JsonElement json) => new(
        Id: Reader.Text(json, "id"),
        BookId: Reader.Text(json, "book_id"),
        EndedAt: Reader.Text(json, "ended_at"),
        Minutes: json.TryGetProperty("actual_minutes", out var m) && m.ValueKind == JsonValueKind.Number ? m.GetDouble() : 0,
        StartPage: Reader.Int(json, "start_page"),
        EndPage: Reader.Int(json, "end_page"),
        Verified: json.TryGetProperty("verified", out var v) && v.ValueKind == JsonValueKind.True,
        TrustScore: Reader.Int(json, "trust_score"));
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
    IReadOnlyList<string> Flags)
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
