package com.booklit.reader.data

/**
 * The E-Reader Seal's credit rule, on the phone.
 *
 * The verdict itself is judged on the server (`src/lib/domain/ereaderSeal.ts`),
 * but the reader watches their minutes while they read, and a number on this
 * screen that disagreed with the number the server would credit would be a lie.
 * So the rule is here too: stretches between page turns, each capped, the tail
 * after the last turn tighter still, and never more than the app was in front.
 *
 * `scripts/verify-native-apps.ts` fails the build if these constants or this sum
 * drift from the TypeScript original.
 */
object EreaderSeal {
    /** Longest stretch without a page turn that still counts as reading one page. */
    const val MAX_DWELL_SECONDS = 900

    /** Credit after the last turn: nobody banks a quarter hour by turning one page. */
    const val TAIL_DWELL_SECONDS = 360

    /** Fastest a page can be honestly read, averaged over a session. */
    const val MIN_DWELL_SECONDS = 20

    /** A single turn faster than this is a skip, not a page. */
    const val IMPOSSIBLE_DWELL_SECONDS = 6

    const val MIN_COVERAGE = 0.55
    const val REJECT_COVERAGE = 0.3
    const val MIN_TURN_SHARE = 0.6

    /**
     * A reader's page turns are uneven; a generated log is not. With this many
     * gaps and this little variation the cadence was manufactured, and the
     * server will refuse the seal — so say so while the reader can still change
     * it. Same two numbers as `ereaderSeal.ts`.
     */
    const val MIN_CADENCE_GAPS = 10
    const val MIN_CADENCE_CV = 0.15

    /** True when the turns are spaced too evenly to have been a person. */
    fun metronomicCadence(turns: List<PageTurn>): Boolean {
        val ordered = turns.filter { it.at >= 0 }.sortedBy { it.at }
        val gaps = ordered.zipWithNext { a, b -> b.at - a.at }.filter { it > 0 }
        if (gaps.size < MIN_CADENCE_GAPS) return false
        val mean = gaps.sum().toDouble() / gaps.size
        if (mean <= 0.0) return false
        val variance = gaps.sumOf { (it - mean) * (it - mean) } / gaps.size
        return kotlin.math.sqrt(variance) / mean < MIN_CADENCE_CV
    }

    fun creditedSeconds(
        turns: List<PageTurn>,
        wallSeconds: Long,
        foregroundSeconds: Long
    ): Long {
        val ordered: List<PageTurn> = turns
            .filter { turn -> turn.at >= 0 }
            .sortedBy { turn -> turn.at }
            .distinctBy { turn -> turn.at }

        val wall = wallSeconds.coerceAtLeast(0)
        val foreground = foregroundSeconds.coerceIn(0, wall)
        var credited = 0L

        ordered.forEachIndexed { index, turn ->
            val next = if (index + 1 < ordered.size) {
                ordered[index + 1].at
            } else {
                minOf(wall, turn.at + TAIL_DWELL_SECONDS)
            }
            val dwell = (next - turn.at).coerceAtLeast(0)
            // A turn this fast is a skip, not a page, and its stretch is not reading.
            if (dwell < IMPOSSIBLE_DWELL_SECONDS && index + 1 < ordered.size) return@forEachIndexed
            credited += minOf(dwell, MAX_DWELL_SECONDS.toLong())
        }

        return minOf(credited, foreground)
    }

    // ---- Recall anchors ------------------------------------------------------
    //
    // The floor for "these are words from a page". It mirrors `looksLikeProse` in
    // `src/lib/domain/ereaderSeal.ts`: four words, letters that vary, no single
    // token repeated to fill the box, nothing the shape of a pasted hash. Generous
    // on purpose — Amharic, names, digits and punctuation all pass — and only
    // meant to catch the shape of typing for typing's sake.
    const val MIN_ANCHOR_CHARS = 10
    const val MIN_ANCHOR_WORDS = 4
    const val MIN_ANCHOR_LETTERS = 8
    const val MAX_ANCHOR_WORD_LENGTH = 24
    const val MIN_ANCHOR_WORD_SHARE = 0.6

    private val notAWord: Regex by lazy { Regex("[^a-z0-9\\s\u1200-\u137f]") }
    private val manySpaces: Regex by lazy { Regex("\\s+") }

    fun anchorKey(text: String): String =
        manySpaces.replace(notAWord.replace(text.lowercase(), " "), " ").trim()

    fun looksLikeProse(text: String): Boolean {
        val key = anchorKey(text)
        if (key.length < MIN_ANCHOR_CHARS) return false
        val words = key.split(' ').filter { word -> word.isNotEmpty() }
        if (words.size < MIN_ANCHOR_WORDS) return false
        if (words.toSet().size < maxOf(3, kotlin.math.ceil(words.size * MIN_ANCHOR_WORD_SHARE).toInt())) {
            return false
        }
        val letters = key.filter { letter -> letter in 'a'..'z' || letter in '\u1200'..'\u137f' }
        if (letters.toSet().size < MIN_ANCHOR_LETTERS) return false
        if (words.maxOf { word -> word.length } > MAX_ANCHOR_WORD_LENGTH) return false
        return true
    }
}
