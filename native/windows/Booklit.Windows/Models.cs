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
        };
    }
}

public sealed record AuthResult(string Token, Reader Reader, Snapshot Snapshot, string? RecoveryCode);
