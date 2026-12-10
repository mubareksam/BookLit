package com.booklit.reader.data

/**
 * The habit engine, mirrored from `src/lib/domain/journey.ts`.
 *
 * Same six titles, same point values, same shelf shape — a reader who is
 * "Marginalia" in the browser is Marginalia on the phone, and the shelf that
 * draws their streak has the same books leaning the same way in both places.
 * `scripts/verify-native-apps.ts` compares these numbers against the TypeScript
 * ones, so the two can never drift apart quietly.
 *
 * Nothing here counts unverified logging: only verified sessions and finished
 * books move a reader up.
 */
object JourneyRules {
    const val SESSION_POINT = 1
    const val FINISHED_BOOK_POINT = 5
    const val SHELF_CAPACITY = 12
    const val SHELF_ROWS = 3

    data class Level(val id: String, val label: String, val points: Int, val blurb: String)

    val LEVELS = listOf(
        Level("first_chapter", "First Chapter", 0, "Everyone starts at the first page."),
        Level("dog_eared", "Dog-eared", 8, "Eight verified sessions, or a couple of books closed."),
        Level("marginalia", "Marginalia", 30, "You have started writing back to what you read."),
        Level("well_read", "Well-Read", 90, "A shelf that says you mean it."),
        Level("spine_cracker", "Spine-Cracker", 220, "Books open flat around you."),
        Level("grand_librarian", "Grand Librarian", 500, "The room knows your footsteps.")
    )

    data class State(
        val level: Level,
        val next: Level?,
        val points: Int,
        val progress: Float,
        val toNext: Int
    )

    fun pointsFor(verifiedSessions: Int, booksFinished: Int): Int =
        verifiedSessions.coerceAtLeast(0) * SESSION_POINT +
            booksFinished.coerceAtLeast(0) * FINISHED_BOOK_POINT

    fun forReader(verifiedSessions: Int, booksFinished: Int): State {
        val points = pointsFor(verifiedSessions, booksFinished)
        var index = 0
        LEVELS.forEachIndexed { i, level -> if (points >= level.points) index = i }
        val level = LEVELS[index]
        val next = LEVELS.getOrNull(index + 1)
            ?: return State(level, null, points, 1f, 0)
        val span = (next.points - level.points).coerceAtLeast(1)
        val done = points - level.points
        return State(
            level = level,
            next = next,
            points = points,
            progress = (done.toFloat() / span).coerceIn(0f, 1f),
            toNext = (next.points - points).coerceAtLeast(0)
        )
    }

    /** One book on the streak shelf. Derived from its index, never random. */
    data class Spine(val width: Int, val height: Int, val lean: Int, val filled: Boolean)

    data class Shelves(val rows: List<List<Spine>>, val uncounted: Int, val days: Int)

    fun shelfFor(streakDays: Int): Shelves {
        val days = streakDays.coerceAtLeast(0)
        val shown = minOf(days, SHELF_CAPACITY * SHELF_ROWS)
        val shelves = (0 until SHELF_ROWS).map { row ->
            (0 until SHELF_CAPACITY).map { column ->
                val index = row * SHELF_CAPACITY + column
                Spine(
                    width = 12 + (index * 7) % 9,
                    height = 62 + (index * 13) % 26,
                    lean = -2 + (index * 5) % 5,
                    filled = index < shown
                )
            }
        }
        val usedRows = minOf(
            SHELF_ROWS,
            maxOf(1, (shown + SHELF_CAPACITY - 1) / SHELF_CAPACITY + 1)
        )
        return Shelves(
            rows = shelves.take(usedRows),
            uncounted = (days - shown).coerceAtLeast(0),
            days = days
        )
    }
}
