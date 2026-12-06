package com.booklit.reader.data

import android.content.Context
import java.time.Instant
import java.util.UUID
import org.json.JSONArray
import org.json.JSONObject

/**
 * One account, two windows.
 *
 * The repository owns the token, the snapshot and every write. Writes go through
 * the same `/api/sync` queue the website uses, so a session logged on the phone
 * appears on the website immediately and vice versa.
 */
class BooklitRepository(context: Context) {

    private val api = ApiClient()
    private val store = SessionStore(context)

    var baseUrl: String
        get() = store.baseUrl
        set(value) {
            store.baseUrl = value
        }

    val hasSession: Boolean get() = !store.token.isNullOrBlank()

    /** True when something answers at the configured address. */
    suspend fun probe(): Boolean = api.probe(baseUrl)

    suspend fun signIn(identifier: String, password: String): AuthPayload = api.signIn(baseUrl, identifier, password).also { remember(it) }

    suspend fun register(email: String, username: String, displayName: String, password: String): AuthPayload =
        api.register(baseUrl, email, username, displayName, password).also { remember(it) }

    suspend fun recover(email: String, code: String, newPassword: String): AuthPayload =
        api.recover(baseUrl, email, code, newPassword).also { remember(it) }

    suspend fun snapshot(): Snapshot = api.loadSnapshot(baseUrl, requireToken())

    suspend fun feed(): List<FeedEntry> = runCatching { api.feed(baseUrl, requireToken()) }.getOrDefault(emptyList())

    suspend fun search(query: String): List<SearchHit> = api.search(baseUrl, query)

    suspend fun mintRecoveryCode(): String = api.mintRecoveryCode(baseUrl, requireToken())

    /**
     * Adds a book from the catalog and returns the refreshed snapshot. The book
     * row is written in the same shape the website writes, including the genre
     * and difficulty the pace model needs, so ETAs stay accurate everywhere.
     */
    suspend fun addBook(hit: SearchHit, status: String = "reading"): Snapshot {
        val token = requireToken()
        val now = Instant.now().toString()
        val bookId = "book-${UUID.randomUUID()}"
        val book = JSONObject()
            .put("id", bookId)
            .put("user_id", userId())
            .put("title", hit.title)
            .put("author", hit.author)
            .put("isbn", hit.isbn.ifBlank { null } ?: JSONObject.NULL)
            .put("genre", JSONArray(hit.genre))
            .put("subgenre", JSONArray())
            .put("page_count", hit.pageCount)
            .put("current_page", 0)
            .put("word_count_estimate", hit.pageCount * 280)
            .put("difficulty_band", hit.difficulty)
            .put("cover_url", JSONObject.NULL)
            .put("description", hit.description)
            .put("source", "manual")
            .put("status", status)
            .put("medium_default", "physical")
            .put("rating", JSONObject.NULL)
            .put("finished_at", JSONObject.NULL)
            .put("sample_passages", JSONArray())
            .put("created_at", now)
            .put("updated_at", now)

        val items = JSONArray().put(
            JSONObject()
                .put("id", bookId)
                .put("user_id", userId())
                .put("entity", "book")
                .put("operation", "upsert")
                .put("payload", book)
                .put("created_at", now)
                .put("attempts", 0)
        )
        api.push(baseUrl, token, items)
        return api.loadSnapshot(baseUrl, token)
    }

    /**
     * Logs a self-reported session and moves the bookmark.
     *
     * This is deliberately the *unverified* path: without a live page scan there
     * is no proof, so the session is written exactly as the website writes a
     * manual log — verified=false, tier "none", honesty 740/1000, no challenge
     * credit. It can never fake a duel result or a strike-free streak.
     */
    suspend fun logSession(
        book: Book,
        startPage: Int,
        endPage: Int,
        minutes: Double
    ): Snapshot {
        val token = requireToken()
        val endedAt = Instant.now()
        val startedAt = endedAt.minusSeconds((minutes * 60).toLong())
        val sessionId = "sess-${UUID.randomUUID()}"
        val now = endedAt.toString()

        val session = JSONObject()
            .put("id", sessionId)
            .put("user_id", userId())
            .put("book_id", book.id)
            .put("medium", "physical")
            .put("started_at", startedAt.toString())
            .put("ended_at", now)
            .put("start_page", startPage)
            .put("end_page", endPage)
            .put("verified", false)
            .put("live_camera_verified", false)
            .put("challenge_eligible", false)
            .put("challenge_id", JSONObject.NULL)
            .put("verification_tier", "none")
            .put("trust_score", 740)
            .put("trust_scale", 1000)
            .put("predicted_minutes", minutes)
            .put("actual_minutes", minutes)
            .put("wpm_observed", 0)
            .put("wpm_expected_range_low", 0)
            .put("wpm_expected_range_high", 0)
            .put("flags_json", JSONArray())
            .put("strike_issued", false)
            .put("cure_session_id", JSONObject.NULL)
            .put("synced", true)
            .put("notes", "Logged in the Booklit Android app (self-reported).")

        val bookmark = JSONObject()
            .put("id", book.id)
            .put("user_id", userId())
            .put("title", book.title)
            .put("author", book.author)
            .put("page_count", book.pageCount)
            .put("current_page", endPage)
            .put("status", if (book.pageCount in 1..endPage) "finished" else book.status)
            .put("genre", JSONArray(book.genre))
            .put("difficulty_band", book.difficulty)
            .put("medium_default", "physical")
            .put("updated_at", now)

        val items = JSONArray()
            .put(syncItem(sessionId, "session", session, now))
            .put(syncItem(book.id, "book", bookmark, now))
        api.push(baseUrl, token, items)
        return api.loadSnapshot(baseUrl, token)
    }

    fun signOut() = store.clear()

    private fun syncItem(id: String, entity: String, payload: JSONObject, now: String): JSONObject =
        JSONObject()
            .put("id", id)
            .put("user_id", userId())
            .put("entity", entity)
            .put("operation", "upsert")
            .put("payload", payload)
            .put("created_at", now)
            .put("attempts", 0)

    private fun remember(payload: AuthPayload) {
        store.token = payload.token
        store.saveIdentity(payload.reader)
    }

    private fun requireToken(): String =
        store.token ?: throw ApiException(401, "NO_SESSION", "Sign in to continue.")

    private fun userId(): String =
        store.userId ?: throw ApiException(401, "NO_SESSION", "Sign in to continue.")
}
