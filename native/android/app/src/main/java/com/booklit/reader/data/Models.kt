package com.booklit.reader.data

import org.json.JSONArray
import org.json.JSONObject

/**
 * The wire format of the Booklit API, mirrored for Android.
 *
 * Everything comes from the same server the website uses: no second backend, no
 * sync daemon. A native client is a different window onto one account.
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
    val lastVerifiedSessionAt: String?
) {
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
                lastVerifiedSessionAt = json.optString("last_verified_session_at").takeIf { it.isNotBlank() && it != "null" }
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
    val coverUrl: String?
) {
    val progress: Float
        get() = if (pageCount <= 0) 0f else (currentPage.toFloat() / pageCount).coerceIn(0f, 1f)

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
            coverUrl = json.optString("cover_url").takeIf { it.isNotBlank() && it != "null" }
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
    val trustScore: Int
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
            trustScore = json.optInt("trust_score", 0)
        )
    }
}

data class Snapshot(
    val books: List<Book> = emptyList(),
    val sessions: List<ReadingSession> = emptyList(),
    val reader: Reader? = null
) {
    val activeBook: Book?
        get() = books.firstOrNull { it.status == "reading" }

    val averageHonesty: Int
        get() = if (sessions.isEmpty()) 1000 else sessions.take(12).sumOf { it.trustScore } / sessions.take(12).size

    companion object {
        fun from(json: JSONObject?): Snapshot {
            if (json == null) return Snapshot()
            val booksJson = json.optJSONObject("books")
            val sessionsJson = json.optJSONObject("sessions")
            return Snapshot(
                books = booksJson.bookRecords(),
                sessions = sessionsJson.sessionRecords().sortedByDescending { it.endedAt },
                reader = Reader.from(json.optJSONObject("profile"))
            )
        }

        private fun JSONObject?.bookRecords(): List<Book> {
            if (this == null) return emptyList()
            val out = mutableListOf<Book>()
            val keys = keys()
            while (keys.hasNext()) {
                val key = keys.next()
                optJSONObject(key)?.let { out.add(Book.from(it)) }
            }
            return out.sortedBy { it.title.lowercase() }
        }

        private fun JSONObject?.sessionRecords(): List<ReadingSession> {
            if (this == null) return emptyList()
            val out = mutableListOf<ReadingSession>()
            val keys = keys()
            while (keys.hasNext()) {
                val key = keys.next()
                optJSONObject(key)?.let { out.add(ReadingSession.from(it)) }
            }
            return out
        }
    }
}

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
            pageCount = json.optInt("page_count", 0).takeIf { it > 0 } ?: 300,
            genre = json.optJSONArray("genre").toStringList().ifEmpty { listOf("general_nonfiction") },
            difficulty = json.optInt("difficulty_band", 3).coerceIn(1, 5),
            description = json.optString("description")
        )
    }
}

data class FeedEntry(val username: String, val summary: String, val whenLabel: String)

private fun JSONArray?.toStringList(): List<String> {
    if (this == null) return emptyList()
    val out = mutableListOf<String>()
    for (i in 0 until length()) out.add(optString(i))
    return out.filter { it.isNotBlank() }
}
