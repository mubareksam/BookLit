package com.booklit.reader.data

import org.json.JSONArray
import org.json.JSONObject

/**
 * The wire format of the Booklit API, mirrored for Android.
 *
 * Everything comes from the same server the website uses: no second backend, no
 * sync daemon. A native client is a different window onto one account — which is
 * why the shapes here deliberately mirror the web types field for field.
 */

data class Reader(
    val id: String,
    val username: String,
    val displayName: String,
    val email: String,
    val goalType: String,
    val goalTarget: Int,
    val streakCount: Int,
    val strikeCount: Int,
    val lastVerifiedSessionAt: String?,
    /** The few words a reader writes about themselves. Shown on their public page. */
    val bio: String = "",
    /** public | readers | private — who may see their page. */
    val visibility: String = "public"
) {
    /** The fields this app is allowed to change, in the server's own names. */
    fun toPatch(displayName: String, bio: String, visibility: String, goalTarget: Int): JSONObject =
        JSONObject()
            .put("id", id)
            .put("display_name", displayName.trim())
            .put("bio", bio.trim().take(120))
            .put("profile_visibility", visibility)
            .put("reading_goal_target", goalTarget)

    companion object {
        fun from(json: JSONObject?): Reader? {
            if (json == null) return null
            return Reader(
                id = json.optString("id"),
                username = json.optString("username"),
                displayName = json.optString("display_name").ifBlank { json.optString("username") },
                email = json.optString("email"),
                goalType = json.optString("reading_goal_type", "minutes_day"),
                goalTarget = json.optInt("reading_goal_target", 30),
                streakCount = json.optInt("streak_count", 0),
                strikeCount = json.optInt("strike_count", 0),
                lastVerifiedSessionAt = json.optString("last_verified_session_at")
                    .takeIf { it.isNotBlank() && it != "null" },
                bio = json.optString("bio"),
                visibility = json.optString("profile_visibility", "public")
                    .ifBlank { "public" }
            )
        }
    }
}

data class Book(
    val id: String,
    val title: String,
    val author: String,
    val pageCount: Int,
    val currentPage: Int,
    val status: String,
    val genre: List<String>,
    val difficulty: Int,
    val coverUrl: String?,
    val rating: Int?,
    /**
     * The way this copy of the book is read. An e-book session is sealed by page
     * turns; a paper one is proved by a photograph. Starting in the wrong mode is
     * how an honest reader gets asked to scan a screen.
     */
    val mediumDefault: String = "physical"
) {
    val progress: Float
        get() = if (pageCount <= 0) 0f else (currentPage.toFloat() / pageCount).coerceIn(0f, 1f)

    val finished: Boolean get() = status == "finished"

    /** The row as the server keeps it, minus what the app does not own. */
    fun toJson(): JSONObject = JSONObject()
        .put("id", id)
        .put("title", title)
        .put("author", author)
        .put("page_count", pageCount)
        .put("current_page", currentPage)
        .put("status", status)
        .put("genre", JSONArray(genre))
        .put("difficulty_band", difficulty)
        .put("cover_url", coverUrl ?: JSONObject.NULL)
        .put("rating", rating ?: JSONObject.NULL)
        .put("medium_default", mediumDefault)

    companion object {
        fun from(json: JSONObject): Book = Book(
            id = json.optString("id"),
            title = json.optString("title", "Untitled"),
            author = json.optString("author", "Unknown"),
            pageCount = json.optInt("page_count", 0),
            currentPage = json.optInt("current_page", 0),
            status = json.optString("status", "reading"),
            genre = json.optJSONArray("genre").toStringList(),
            difficulty = json.optInt("difficulty_band", 3),
            coverUrl = json.optString("cover_url").takeIf { it.isNotBlank() && it != "null" },
            rating = json.optInt("rating", 0).takeIf { it in 1..5 },
            mediumDefault = json.optString("medium_default", "physical")
                .takeIf { it.isNotBlank() } ?: "physical"
        )
    }
}

data class TbrItem(
    val id: String,
    val bookId: String?,
    val title: String,
    val author: String,
    val genre: String,
    val priority: Int
) {
    companion object {
        fun from(json: JSONObject, book: Book?): TbrItem = TbrItem(
            id = json.optString("id"),
            bookId = json.optString("book_id").takeIf { it.isNotBlank() && it != "null" },
            title = book?.title ?: json.optString("free_text_title").ifBlank { "Untitled book" },
            author = book?.author ?: json.optString("free_text_author").ifBlank { "Unknown author" },
            genre = book?.genre?.firstOrNull() ?: json.optString("free_text_genre", "general_nonfiction"),
            priority = json.optInt("priority", 0)
        )
    }
}

data class ReadingSession(
    val id: String,
    val bookId: String,
    val endedAt: String,
    val minutes: Double,
    val startPage: Int,
    val endPage: Int,
    val verified: Boolean,
    val trustScore: Int,
    val tier: String,
    val strikeIssued: Boolean,
    /**
     * What proved this session, in one line: the seal's numbers, the scan's
     * verdict, or the in-app page coverage. Stored with the session in the
     * database, so this is the record talking, not a client's guess.
     */
    val evidenceLine: String? = null
) {
    companion object {
        fun from(json: JSONObject): ReadingSession = ReadingSession(
            id = json.optString("id"),
            bookId = json.optString("book_id"),
            endedAt = json.optString("ended_at"),
            minutes = json.optDouble("actual_minutes", 0.0),
            startPage = json.optInt("start_page", 0),
            endPage = json.optInt("end_page", 0),
            verified = json.optBoolean("verified", false),
            trustScore = json.optInt("trust_score", 0),
            tier = json.optString("verification_tier", "none"),
            strikeIssued = json.optBoolean("strike_issued", false),
            evidenceLine = evidenceLineOf(json.optJSONObject("evidence"))
        )

        /**
         * The proof in a sentence. Mirrors `describeSessionEvidence` in
         * src/lib/domain/evidence.ts and `SessionEvidence.Line` in the desktop app.
         */
        fun evidenceLineOf(evidence: JSONObject?): String? {
            if (evidence == null) return null
            evidence.optJSONObject("ereaderSeal")?.let { seal ->
                val verdict = seal.optString("verdict", "thin")
                val turns = seal.optInt("turns", 0)
                val coverage = Math.round(seal.optDouble("coverage", 0.0) * 100)
                val dwell = seal.optInt("medianDwellSeconds", 0)
                return "$verdict · $turns turns · $coverage% in front · ${dwell}s a page"
            }
            evidence.optJSONObject("scan")?.let { scan ->
                val challenge = scan.optJSONObject("challenge")
                if (challenge != null && challenge.optBoolean("attempted", false)) {
                    val page = challenge.optInt("page", 0)
                    val passed = challenge.optBoolean("passed", false)
                    val where = if (page > 0) "p.$page" else "an earlier page"
                    return "possession ${if (passed) "answered" else "missed"} · $where"
                }
                val start = scan.optJSONObject("start") ?: scan.optJSONObject("end")
                if (start != null) {
                    val verdict = start.optString("verdict", "checked")
                    val match = start.optDouble("textMatchRatio", 0.0)
                    val pct = Math.round(match * 100)
                    return if (pct > 0) "scan $verdict · $pct% of the words matched" else "scan $verdict"
                }
            }
            evidence.optJSONObject("digital")?.let { digital ->
                val cover = digital.optDouble("visiblePageRatio", 0.0)
                if (cover > 0) return "in-app · ${Math.round(cover * 100)}% of pages visible"
            }
            return null
        }
    }
}

/**
 * Where a sticky sits on the desk.
 *
 * Not a list position: a sticky is an object on a 3000 x 2000 sheet, with its own
 * tint, its own hand or type, and a tilt of a degree or so because a scrap of
 * paper is never straight. Mirrors `NoteLayout` in src/lib/types.ts so a sticky
 * dragged on the phone is in the same place in the browser.
 */
data class NoteLayout(
    val x: Double,
    val y: Double,
    val w: Double,
    val h: Double,
    val tint: String,
    val font: String,
    val tilt: Double,
    val z: Int
) {
    fun toJson(): JSONObject = JSONObject()
        .put("x", x)
        .put("y", y)
        .put("w", w)
        .put("h", h)
        .put("tint", tint)
        .put("font", font)
        .put("tilt", tilt)
        .put("z", z)

    companion object {
        fun from(json: JSONObject?): NoteLayout? {
            if (json == null) return null
            return NoteLayout(
                x = json.optDouble("x", 0.0),
                y = json.optDouble("y", 0.0),
                w = json.optDouble("w", 248.0),
                h = json.optDouble("h", 196.0),
                tint = json.optString("tint", "#F6E7B4"),
                font = json.optString("font", "hand"),
                tilt = json.optDouble("tilt", 0.0),
                z = json.optInt("z", 10)
            )
        }

        /** The same spread the website uses for notes that have never been placed. */
        val TINTS = listOf(
            "#F6E7B4", "#F7D9C4", "#DCE9CB", "#CFE3EC",
            "#E6D6F0", "#F2C9C4", "#EFE6D2", "#D9DCE3"
        )

        fun default(index: Int): NoteLayout {
            val column = index % 5
            return NoteLayout(
                x = (340 + column * 300 + if (index % 2 == 1) 18 else 0).toDouble(),
                y = (300 + (index / 5) * 280).toDouble(),
                w = 248.0,
                h = 196.0,
                tint = TINTS[index % TINTS.size],
                font = "hand",
                tilt = if (index % 2 == 0) -1.4 else 1.2,
                z = 10 + index
            )
        }
    }
}

/** A sticky or a page note. Mirrors src/lib/types.ts `ReadingNote`. */
data class Note(
    val id: String,
    val kind: String,
    val title: String,
    val body: String,
    val color: String,
    val bookId: String?,
    val page: Int?,
    val pinned: Boolean,
    val createdAt: String,
    val updatedAt: String,
    val layout: NoteLayout? = null
) {
    val isSticky: Boolean get() = kind == "sticky"

    /** Where this sticky actually sits, placed lazily if it never has been. */
    fun layoutOr(index: Int): NoteLayout = layout ?: NoteLayout.default(index)

    fun toJson(userId: String): JSONObject = JSONObject()
        .put("id", id)
        .put("user_id", userId)
        .put("kind", kind)
        .put("title", title)
        .put("body", body)
        .put("color", color)
        .put("book_id", bookId ?: JSONObject.NULL)
        .put("page", page ?: JSONObject.NULL)
        .put("pinned", pinned)
        .put("created_at", createdAt)
        .put("updated_at", updatedAt)
        .put("layout", layout?.toJson() ?: JSONObject.NULL)

    companion object {
        fun from(json: JSONObject): Note = Note(
            id = json.optString("id"),
            kind = json.optString("kind", "note"),
            title = json.optString("title"),
            body = json.optString("body"),
            color = json.optString("color", "spruce"),
            bookId = json.optString("book_id").takeIf { it.isNotBlank() && it != "null" },
            page = json.optInt("page", 0).takeIf { it > 0 },
            pinned = json.optBoolean("pinned", false),
            createdAt = json.optString("created_at"),
            updatedAt = json.optString("updated_at"),
            layout = NoteLayout.from(json.optJSONObject("layout"))
        )
    }
}

/** One row of the shared feed. `why` is the matching engine's explanation. */
data class FeedEntry(
    val id: String,
    val actorUserId: String,
    val username: String,
    val displayName: String,
    val summary: String,
    val why: String?,
    val matchScore: Int,
    val trustScore: Int?,
    val sparkCount: Int,
    val sparkedByMe: Boolean,
    val createdAt: String
) {
    companion object {
        fun from(json: JSONObject): FeedEntry = FeedEntry(
            id = json.optString("id"),
            actorUserId = json.optString("actorUserId"),
            username = json.optString("actorUsername").ifBlank { "reader" },
            displayName = json.optString("actorDisplayName").ifBlank { json.optString("actorUsername") },
            summary = json.optString("summary"),
            why = json.optString("why").takeIf { it.isNotBlank() && it != "null" },
            matchScore = json.optInt("matchScore", 0),
            trustScore = json.optInt("trustScore", 0).takeIf { it > 0 },
            sparkCount = json.optInt("sparkCount", 0),
            sparkedByMe = json.optBoolean("sparkedByMe", false),
            createdAt = json.optString("createdAt")
        )
    }
}

/** The public reader card — the same one the website's Reader Profile shows. */
data class PublicProfile(
    val userId: String,
    val username: String,
    val displayName: String,
    val bio: String,
    val joinedAt: String,
    val rankTitle: String,
    val streakCount: Int,
    val verifiedMinutesTotal: Int,
    val verifiedPagesTotal: Int,
    val verifiedSessionsCount: Int,
    val avgTrustScore: Int,
    val strikePenalty: Int,
    val honestySample: Int,
    val duelWins: Int,
    val duelLosses: Int,
    val followersCount: Int,
    val followingCount: Int,
    val isFollowing: Boolean,
    val isTethered: Boolean,
    val sparkCount: Int,
    val currentlyReading: String?,
    val readingProgressPct: Int,
    val badges: List<String>
) {
    companion object {
        fun from(json: JSONObject?): PublicProfile? {
            if (json == null) return null
            val reading = json.optJSONObject("currentlyReading")
            val honesty = json.optJSONObject("honesty")
            val badgeArray = json.optJSONArray("badges")
            val badges = mutableListOf<String>()
            if (badgeArray != null) {
                for (i in 0 until badgeArray.length()) {
                    val b = badgeArray.optJSONObject(i) ?: continue
                    badges.add(b.optString("title").ifBlank { b.optString("label") })
                }
            }
            return PublicProfile(
                userId = json.optString("userId"),
                username = json.optString("username"),
                displayName = json.optString("displayName").ifBlank { json.optString("username") },
                bio = json.optString("bio"),
                joinedAt = json.optString("joinedAt"),
                rankTitle = json.optString("rankTitle"),
                streakCount = json.optInt("streakCount", 0),
                verifiedMinutesTotal = json.optInt("verifiedMinutesTotal", 0),
                verifiedPagesTotal = json.optInt("verifiedPagesTotal", 0),
                verifiedSessionsCount = json.optInt("verifiedSessionsCount", 0),
                avgTrustScore = json.optInt("avgTrustScore", 0),
                strikePenalty = honesty?.optInt("strikePenalty", 0) ?: 0,
                honestySample = honesty?.optInt("sampleSize", 0) ?: 0,
                duelWins = json.optInt("duelWins", 0),
                duelLosses = json.optInt("duelLosses", 0),
                followersCount = json.optInt("followersCount", 0),
                followingCount = json.optInt("followingCount", 0),
                isFollowing = json.optBoolean("isFollowing", false),
                isTethered = json.optBoolean("isTethered", false),
                sparkCount = json.optInt("sparkCount", 0),
                currentlyReading = reading?.optString("title")?.takeIf { it.isNotBlank() },
                readingProgressPct = reading?.optInt("progressPct", 0) ?: 0,
                badges = badges
            )
        }
    }
}

data class ChallengeRow(
    val id: String,
    val title: String,
    val description: String,
    val creatorName: String,
    val metric: String,
    val targetValue: Int,
    val strict: Boolean,
    val endsAt: String,
    val participants: Int,
    val joined: Boolean,
    val myValue: Int
) {
    companion object {
        fun from(json: JSONObject, userId: String?): ChallengeRow {
            val parts = json.optJSONArray("participants")
            var count = 0
            var joined = false
            var mine = 0
            if (parts != null) {
                count = parts.length()
                for (i in 0 until parts.length()) {
                    val p = parts.optJSONObject(i) ?: continue
                    val pUser = p.optString("userId")
                    val isMe = userId != null && pUser == userId
                    if (isMe) {
                        joined = true
                        mine = if (json.optString("metric") == "verified_pages") {
                            p.optInt("verifiedPages", 0)
                        } else {
                            p.optInt("verifiedMinutes", 0)
                        }
                    }
                }
            }
            return ChallengeRow(
                id = json.optString("id"),
                title = json.optString("title", "Reading challenge"),
                description = json.optString("description"),
                creatorName = json.optString("creator_name"),
                metric = json.optString("metric", "verified_minutes"),
                targetValue = json.optInt("target_value", 0),
                strict = json.optBoolean("strict_verification", false),
                endsAt = json.optString("ends_at"),
                participants = count,
                joined = joined,
                myValue = mine
            )
        }
    }
}

/** The verdict returned by POST /api/sessions/score — the one honest scale. */
/**
 * One line of the verdict's reasoning. The server sends the label, the plain
 * sentence explaining it and what to do next; the app's job is to print them,
 * not to invent a friendlier version.
 */
data class FlagNote(
    val code: String,
    val label: String,
    val explanation: String,
    val cureHint: String,
    val severity: String
)

data class SessionVerdict(
    val verified: Boolean,
    val tier: String,
    val trustScore: Int,
    val message: String,
    val honestyBefore: Int,
    val honestyAfter: Int,
    val honestyDelta: Int,
    val minutes: Double,
    val pages: Int,
    val wpm: Int,
    val expectedMinutes: Int,
    val strikeIssued: Boolean,
    val challengeEligible: Boolean,
    val flags: List<FlagNote>,
    val hasLineEvidence: Boolean,
    /**
     * For an e-book session: what the seal credited and why. Null for paper,
     * where the page scans are the evidence.
     */
    val sealVerdict: String? = null,
    val sealCreditedSeconds: Int = 0,
    val sealReasons: List<String> = emptyList()
)

data class ScoredSession(
    val sessionJson: JSONObject,
    val bookJson: JSONObject,
    val eventJsons: List<JSONObject>,
    val verdict: SessionVerdict
)

/**
 * A 1v1 reading duel. Mirrors `ReadingDuel` in src/lib/types.ts.
 *
 * Both sides' numbers are verified minutes or pages — never time claimed. An open
 * duel can be accepted by anyone it was not aimed at; an invited one is for the
 * named reader.
 */
data class DuelRow(
    val id: String,
    val title: String,
    val metric: String,
    val targetValue: Int,
    val durationHours: Int,
    val status: String,
    val challengerName: String,
    val challengerId: String,
    val opponentName: String?,
    val opponentId: String?,
    val invitedUsername: String?,
    val winnerId: String?,
    val mySide: String?,
    val myProgress: Int,
    val rivalProgress: Int
) {
    val isMine: Boolean get() = mySide != null
    val awaitingMe: Boolean get() = status == "open" && mySide == null

    companion object {
        fun from(json: JSONObject, userId: String?): DuelRow {
            val challenger = json.optJSONObject("challenger")
            val opponent = json.optJSONObject("opponent")
            val challengerId = challenger?.optString("userId") ?: ""
            val opponentId = opponent?.optString("userId")
            val metric = json.optString("metric", "verified_minutes")
            fun progress(node: JSONObject?): Int {
                if (node == null) return 0
                return if (metric == "verified_pages") node.optInt("verifiedPages", 0)
                else node.optInt("verifiedMinutes", 0)
            }
            val challengerProgress = progress(challenger)
            val opponentProgress = progress(opponent)
            val mine = when (userId) {
                null -> null
                challengerId -> "challenger"
                opponentId -> "opponent"
                else -> null
            }
            return DuelRow(
                id = json.optString("id"),
                title = json.optString("title", "Duel"),
                metric = json.optString("metric", "verified_minutes"),
                targetValue = json.optInt("target_value", 0),
                durationHours = json.optInt("duration_hours", 24),
                status = json.optString("status", "open"),
                challengerName = challenger?.optString("displayName").orEmpty().ifBlank {
                    challenger?.optString("username") ?: "A reader"
                },
                challengerId = challengerId,
                opponentName = opponent?.optString("displayName")?.takeIf { it.isNotBlank() },
                opponentId = opponentId,
                invitedUsername = json.optString("invited_username").takeIf { it.isNotBlank() && it != "null" },
                winnerId = json.optString("winner_user_id").takeIf { it.isNotBlank() && it != "null" },
                mySide = mine,
                myProgress = if (mine == "opponent") opponentProgress else challengerProgress,
                rivalProgress = if (mine == "opponent") challengerProgress else opponentProgress
            )
        }
    }
}

data class Snapshot(
    val books: List<Book> = emptyList(),
    val sessions: List<ReadingSession> = emptyList(),
    val tbr: List<TbrItem> = emptyList(),
    val notes: List<Note> = emptyList(),
    val reader: Reader? = null
) {
    val activeBook: Book?
        get() = books.firstOrNull { it.status == "reading" }

    val readingBooks: List<Book> get() = books.filter { it.status == "reading" }

    val averageHonesty: Int
        get() {
            if (sessions.isEmpty()) return 1000
            val recent = sessions.take(30)
            var weightSum = 0.0
            var total = 0.0
            recent.forEachIndexed { index, session ->
                val weight = Math.pow(0.5, index / 14.0)
                weightSum += weight
                total += session.trustScore * weight
            }
            val base = (total / weightSum).toInt()
            return (base - (reader?.strikeCount ?: 0) * 90).coerceIn(0, 1000)
        }

    companion object {
        fun from(json: JSONObject?): Snapshot {
            if (json == null) return Snapshot()
            val booksJson = json.optJSONObject("books")
            val sessionsJson = json.optJSONObject("sessions")
            val tbrJson = json.optJSONObject("tbr")
            val notesJson = json.optJSONObject("notes")
            val books = booksJson.bookRecords()
            val byId = books.associateBy { it.id }
            return Snapshot(
                books = books,
                sessions = sessionsJson.sessionRecords().sortedByDescending { it.endedAt },
                tbr = tbrJson.tbrRecords(byId).sortedBy { it.priority },
                notes = notesJson.noteRecords(),
                reader = Reader.from(json.optJSONObject("profile"))
            )
        }

        private fun JSONObject?.bookRecords(): List<Book> {
            if (this == null) return emptyList()
            val out = mutableListOf<Book>()
            for (key in keys()) {
                optJSONObject(key)?.let { out.add(Book.from(it)) }
            }
            return out.sortedBy { it.title.lowercase() }
        }

        private fun JSONObject?.sessionRecords(): List<ReadingSession> {
            if (this == null) return emptyList()
            val out = mutableListOf<ReadingSession>()
            for (key in keys()) {
                optJSONObject(key)?.let { out.add(ReadingSession.from(it)) }
            }
            return out
        }

        private fun JSONObject?.tbrRecords(books: Map<String, Book>): List<TbrItem> {
            if (this == null) return emptyList()
            val out = mutableListOf<TbrItem>()
            for (key in keys()) {
                val item = optJSONObject(key) ?: continue
                if (!item.optString("completed_at").isBlank() && item.optString("completed_at") != "null") continue
                val bookId = item.optString("book_id").takeIf { it.isNotBlank() && it != "null" }
                out.add(TbrItem.from(item, bookId?.let { books[it] }))
            }
            return out
        }

        private fun JSONObject?.noteRecords(): List<Note> {
            if (this == null) return emptyList()
            val out = mutableListOf<Note>()
            for (key in keys()) {
                optJSONObject(key)?.let { out.add(Note.from(it)) }
            }
            return out.sortedWith(
                compareByDescending<Note> { it.pinned }.thenByDescending { it.updatedAt }
            )
        }
    }
}

fun JSONArray?.toStringList(): List<String> {
    if (this == null) return emptyList()
    val out = mutableListOf<String>()
    for (i in 0 until length()) {
        val value = optString(i)
        if (value.isNotBlank()) out.add(value)
    }
    return out
}

/** Search hit from /api/books/search (signed-out catalogue lookups). */
data class SearchHit(
    val title: String,
    val author: String,
    val isbn: String,
    val pageCount: Int,
    val genre: List<String>,
    val difficulty: Int,
    val description: String
) {
    companion object {
        fun from(json: JSONObject): SearchHit = SearchHit(
            title = json.optString("title", "Untitled"),
            author = json.optString("author", "Unknown"),
            isbn = json.optString("isbn"),
            pageCount = json.optInt("page_count", 240),
            genre = json.optJSONArray("genre").toStringList().ifEmpty { listOf("general_nonfiction") },
            difficulty = json.optInt("difficulty_band", 3),
            description = json.optString("description")
        )
    }
}

/**
 * Discovery: what the server thinks this reader should meet next.
 *
 * Mirrors `Taste`, `ReaderMatch` and `BookMatch` in `src/lib/domain/discovery.ts`.
 * The ranking happens on the server, against the catalogue and the reader's own
 * shelf, so a phone and a browser get the same shortlist — the app never invents
 * a recommendation of its own.
 */
data class TasteSummary(
    val topGenres: List<String>,
    val summary: String,
    val confidence: Double,
    val minutesPerDay: Int,
    val finishedCount: Int
) {
    companion object {
        fun from(json: JSONObject?): TasteSummary? {
            if (json == null) return null
            return TasteSummary(
                topGenres = json.optJSONArray("topGenres").toStringList(),
                summary = json.optString("summary"),
                confidence = json.optDouble("confidence", 0.0),
                minutesPerDay = json.optInt("minutesPerDay", 0),
                finishedCount = json.optInt("finishedCount", 0)
            )
        }
    }
}

data class DiscoveredReader(
    val userId: String,
    val username: String,
    val displayName: String,
    val score: Int,
    val sharedGenres: List<String>,
    val reasons: List<String>,
    val isTethered: Boolean,
    val isFollowing: Boolean,
    val currentlyReading: List<String>,
    val verifiedMinutesTotal: Int,
    val streakCount: Int
) {
    companion object {
        fun from(json: JSONObject): DiscoveredReader = DiscoveredReader(
            userId = json.optString("userId"),
            username = json.optString("username"),
            displayName = json.optString("displayName").ifBlank { json.optString("username") },
            score = Math.round(json.optDouble("score", 0.0)).toInt(),
            sharedGenres = json.optJSONArray("sharedGenres").toStringList(),
            reasons = json.optJSONArray("reasons").toStringList(),
            isTethered = json.optBoolean("isTethered", false),
            isFollowing = json.optBoolean("isFollowing", false),
            currentlyReading = json.optJSONArray("currentlyReading").toStringList(),
            verifiedMinutesTotal = Math.round(json.optDouble("verifiedMinutesTotal", 0.0)).toInt(),
            streakCount = json.optInt("streakCount", 0)
        )
    }
}

data class DiscoveredBook(
    val title: String,
    val author: String,
    val isbn: String,
    val pageCount: Int,
    val genre: List<String>,
    val difficulty: Int,
    val description: String,
    val estimatedMinutes: Int,
    val score: Int,
    val reasons: List<String>
) {
    /** How long the server thinks this book takes *this reader*, in hours. */
    val estimatedHours: Double get() = Math.round(estimatedMinutes / 6.0) / 10.0

    companion object {
        fun from(json: JSONObject): DiscoveredBook? {
            val seed = json.optJSONObject("seed") ?: return null
            return DiscoveredBook(
                title = seed.optString("title"),
                author = seed.optString("author", "Unknown"),
                isbn = seed.optString("isbn"),
                pageCount = seed.optInt("page_count", 0),
                genre = seed.optJSONArray("genre").toStringList(),
                difficulty = seed.optInt("difficulty_band", 3),
                description = seed.optString("description"),
                estimatedMinutes = json.optInt("estimatedMinutes", 0),
                score = Math.round(json.optDouble("score", 0.0)).toInt(),
                reasons = json.optJSONArray("reasons").toStringList()
            )
        }
    }
}

data class Discovery(
    val taste: TasteSummary?,
    val readers: List<DiscoveredReader>,
    val books: List<DiscoveredBook>
) {
    val isEmpty: Boolean get() = readers.isEmpty() && books.isEmpty()

    companion object {
        fun from(json: JSONObject): Discovery {
            val readers = mutableListOf<DiscoveredReader>()
            json.optJSONArray("readers")?.let { array ->
                for (i in 0 until array.length()) {
                    array.optJSONObject(i)?.let { readers.add(DiscoveredReader.from(it)) }
                }
            }
            val books = mutableListOf<DiscoveredBook>()
            json.optJSONArray("books")?.let { array ->
                for (i in 0 until array.length()) {
                    array.optJSONObject(i)?.let { DiscoveredBook.from(it)?.let(books::add) }
                }
            }
            return Discovery(
                taste = TasteSummary.from(json.optJSONObject("taste")),
                readers = readers,
                books = books
            )
        }
    }
}

/**
 * One page turned while reading, and when (seconds into the session).
 *
 * These two live beside the other shapes the server sees, because the seal's
 * credit rule (`EreaderSeal.kt`) and the session both need them, and the app's
 * view model is not the place for a wire type.
 */
data class PageTurn(val at: Long, val page: Int)

/** A few words typed from the page just finished — proof the words changed. */
data class RecallAnchor(val page: Int, val at: Long, val text: String)
