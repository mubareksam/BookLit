using System.Text.RegularExpressions;

namespace Booklit.Windows;

/// <summary>
/// The credit rule, in C#: how many seconds of an e-book session are actually
/// earned, from the pages the reader turned.
///
/// It is the same rule `src/lib/domain/ereaderSeal.ts` applies on the server, and
/// the same numbers `EreaderSeal.kt` carries on the phone. Three languages hold
/// one rule, so the constants are checked against the TypeScript original by
/// `scripts/verify-native-apps.ts` — a screen that credits differently from the
/// verdict is a lie told politely.
///
/// Pure: no clock, no I/O. The caller passes both clocks in.
/// </summary>
public static class EreaderCredit
{
    /// <summary>One stretch between turns cannot earn more than fifteen minutes.</summary>
    public const int MAX_DWELL_SECONDS = 900;

    /// <summary>The last page being read earns its tail, up to six minutes.</summary>
    public const int TAIL_DWELL_SECONDS = 360;

    /// <summary>A page turned faster than this is a page that was not read.</summary>
    public const int IMPOSSIBLE_DWELL_SECONDS = 6;

    /// <summary>Gaps needed before a cadence can be called manufactured.</summary>
    public const int MIN_CADENCE_GAPS = 10;

    /// <summary>Coefficient of variation below which the turns look scripted.</summary>
    public const double MIN_CADENCE_CV = 0.15;

    /// <summary>
    /// True when the page turns are spaced too evenly to have been a person.
    /// The server applies the same test to the same list before it seals a
    /// session, so the note this returns is a preview, never a second opinion.
    /// </summary>
    public static bool MetronomicCadence(IReadOnlyList<PageTurn> turns)
    {
        var ordered = (turns ?? Array.Empty<PageTurn>())
            .Where(turn => turn.At >= 0)
            .OrderBy(turn => turn.At)
            .ToList();
        var gaps = new List<double>();
        for (var i = 1; i < ordered.Count; i++)
        {
            var gap = ordered[i].At - ordered[i - 1].At;
            if (gap > 0) gaps.Add(gap);
        }
        if (gaps.Count < MIN_CADENCE_GAPS) return false;
        var mean = gaps.Average();
        if (mean <= 0) return false;
        var variance = gaps.Sum(gap => (gap - mean) * (gap - mean)) / gaps.Count;
        return Math.Sqrt(variance) / mean < MIN_CADENCE_CV;
    }

    public static long CreditedSeconds(
        IReadOnlyList<PageTurn> turns,
        long wallSeconds,
        long foregroundSeconds)
    {
        var ordered = (turns ?? Array.Empty<PageTurn>())
            .Where(turn => turn.At >= 0)
            .OrderBy(turn => turn.At)
            .GroupBy(turn => turn.At)
            .Select(group => group.First())
            .ToList();

        var wall = Math.Max(0, wallSeconds);
        var foreground = Math.Clamp(foregroundSeconds, 0, wall);

        long credited = 0;
        for (var i = 0; i < ordered.Count; i++)
        {
            var at = ordered[i].At;
            var next = i + 1 < ordered.Count
                ? ordered[i + 1].At
                : Math.Min(wall, at + TAIL_DWELL_SECONDS);
            var dwell = Math.Max(0, next - at);
            if (dwell < IMPOSSIBLE_DWELL_SECONDS && i + 1 < ordered.Count) continue;
            credited += Math.Min(dwell, MAX_DWELL_SECONDS);
        }

        // Time the window spent behind another window is not reading time,
        // however many pages were turned in it.
        return Math.Min(credited, foreground);
    }

    /// <summary>Minutes, rounded the way the session row rounds them.</summary>
    public static double CreditedMinutes(
        IReadOnlyList<PageTurn> turns,
        long wallSeconds,
        long foregroundSeconds) =>
        Math.Round(CreditedSeconds(turns, wallSeconds, foregroundSeconds) / 6.0) / 10.0;
}

/// <summary>
/// The floor for a recall anchor: is this the sort of thing a page actually says?
///
/// A checkpoint only means something if it is prose — several words, letters that
/// vary, no single token repeated to fill the box. It is the same test
/// `looksLikeProse` applies on the server and `EreaderSeal.kt` on the phone, and
/// deliberately generous: Amharic, names, digits and punctuation all pass. It
/// exists so the desktop corrects a reader while the page is still open, rather
/// than letting them find a "thin" verdict an hour later.
/// </summary>
public static class SealAnchor
{
    public const int MIN_ANCHOR_CHARS = 10;
    public const int MIN_ANCHOR_WORDS = 4;
    public const int MIN_ANCHOR_LETTERS = 8;
    public const int MAX_ANCHOR_WORD_LENGTH = 24;
    public const double MIN_ANCHOR_WORD_SHARE = 0.6;

    private static readonly Regex NotAWord = new(@"[^a-z0-9\s\u1200-\u137f]", RegexOptions.Compiled);
    private static readonly Regex ManySpaces = new(@"\s+", RegexOptions.Compiled);
    private static readonly Regex Letters = new(@"[^a-z\u1200-\u137f]", RegexOptions.Compiled);

    public static string AnchorKey(string? text) =>
        ManySpaces.Replace(NotAWord.Replace((text ?? string.Empty).ToLowerInvariant(), " "), " ").Trim();

    public static bool LooksLikeProse(string? text)
    {
        var key = AnchorKey(text);
        if (key.Length < MIN_ANCHOR_CHARS) return false;

        var words = key.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        if (words.Length < MIN_ANCHOR_WORDS) return false;

        var distinctWords = words.Distinct(StringComparer.Ordinal).Count();
        if (distinctWords < Math.Max(3, (int)Math.Ceiling(words.Length * MIN_ANCHOR_WORD_SHARE))) return false;

        var letters = Letters.Replace(key, string.Empty);
        if (letters.Distinct().Count() < MIN_ANCHOR_LETTERS) return false;

        if (words.Max(word => word.Length) > MAX_ANCHOR_WORD_LENGTH) return false;
        return true;
    }
}
