namespace Booklit.Windows;

/// <summary>
/// The habit engine, mirrored from `src/lib/domain/journey.ts` and
/// `native/android/.../data/Journey.kt`.
///
/// Same six titles, same point values, same shelf shape — a reader who is
/// "Marginalia" in the browser is Marginalia on the phone and on the desktop, and
/// the shelf that draws their streak has the same books leaning the same way
/// everywhere. `scripts/verify-native-apps.ts` compares these numbers against the
/// TypeScript ones, so three clients cannot drift apart quietly.
///
/// Nothing here counts unverified logging: only verified sessions and finished
/// books move a reader up.
/// </summary>
public static class Journey
{
    public const int SESSION_POINT = 1;
    public const int FINISHED_BOOK_POINT = 5;
    public const int SHELF_CAPACITY = 12;
    public const int SHELF_ROWS = 3;

    public sealed record Level(string Id, string Label, int Points, string Blurb);

    public static readonly IReadOnlyList<Level> Levels = new[]
    {
        new Level("first_chapter", "First Chapter", 0, "Everyone starts at the first page."),
        new Level("dog_eared", "Dog-eared", 8, "Eight verified sessions, or a couple of books closed."),
        new Level("marginalia", "Marginalia", 30, "You have started writing back to what you read."),
        new Level("well_read", "Well-Read", 90, "A shelf that says you mean it."),
        new Level("spine_cracker", "Spine-Cracker", 220, "Books open flat around you."),
        new Level("grand_librarian", "Grand Librarian", 500, "The room knows your footsteps."),
    };

    public sealed record State(Level Level, Level? Next, int Points, double Progress, int ToNext);

    public static int PointsFor(int verifiedSessions, int booksFinished) =>
        Math.Max(0, verifiedSessions) * SESSION_POINT + Math.Max(0, booksFinished) * FINISHED_BOOK_POINT;

    public static State ForReader(int verifiedSessions, int booksFinished)
    {
        var points = PointsFor(verifiedSessions, booksFinished);
        var index = 0;
        for (var i = 0; i < Levels.Count; i++)
        {
            if (points >= Levels[i].Points) index = i;
        }

        var level = Levels[index];
        if (index + 1 >= Levels.Count)
        {
            return new State(level, null, points, 1, 0);
        }

        var next = Levels[index + 1];
        var span = Math.Max(1, next.Points - level.Points);
        var done = points - level.Points;
        return new State(
            level,
            next,
            points,
            Math.Clamp((double)done / span, 0, 1),
            Math.Max(0, next.Points - points));
    }

    /// <summary>One book on the streak shelf. Derived from its index, never random.</summary>
    public sealed record Spine(int Width, int Height, int Lean, bool Filled);

    public sealed record Shelves(IReadOnlyList<IReadOnlyList<Spine>> Rows, int Uncounted, int Days);

    public static Shelves ShelfFor(int streakDays)
    {
        var days = Math.Max(0, streakDays);
        var shown = Math.Min(days, SHELF_CAPACITY * SHELF_ROWS);
        var shelves = new List<IReadOnlyList<Spine>>();

        for (var row = 0; row < SHELF_ROWS; row++)
        {
            var books = new List<Spine>();
            for (var column = 0; column < SHELF_CAPACITY; column++)
            {
                var i = row * SHELF_CAPACITY + column;
                books.Add(new Spine(
                    Width: 12 + (i * 7) % 9,
                    Height: 62 + (i * 13) % 26,
                    Lean: -2 + (i * 5) % 5,
                    Filled: i < shown));
            }
            shelves.Add(books);
        }

        var usedRows = Math.Min(SHELF_ROWS, Math.Max(1, (shown + SHELF_CAPACITY - 1) / SHELF_CAPACITY + 1));
        return new Shelves(
            shelves.Take(usedRows).ToList(),
            Math.Max(0, days - shown),
            days);
    }
}
