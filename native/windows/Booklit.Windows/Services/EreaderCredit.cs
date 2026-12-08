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
