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

    suspend fun feed(): List<FeedEntry> =
        runCatching { api.feed(baseUrl, requireToken()) }.getOrDefault(emptyList())

    suspend fun profile(username: String): PublicProfile? =
        api.profile(baseUrl, requireToken(), username)

    suspend fun spark(eventId: String): Boolean = api.toggleSpark(baseUrl, requireToken(), eventId)

    suspend fun tether(userId: String): Boolean = api.toggleTether(baseUrl, requireToken(), userId)

    suspend fun challenges(): List<ChallengeRow> =
        runCatching { api.challenges(baseUrl, requireToken(), store.userId) }.getOrDefault(emptyList())

    suspend fun joinChallenge(challengeId: String): Boolean =
        api.joinChallenge(baseUrl, requireToken(), challengeId)

    suspend fun duels(): List<DuelRow> =
        runCatching { api.duels(baseUrl, requireToken(), store.userId) }.getOrDefault(emptyList())

    suspend fun answerDuel(duelId: String, accept: Boolean): Boolean =
        api.answerDuel(baseUrl, requireToken(), duelId, accept)

    // ---- notes ------------------------------------------------------------

    fun localNotes(): List<Note> = runCatching {
        val array = JSONArray(store.notesJson)
        val out = mutableListOf<Note>()
        for (i in 0 until array.length()) {
            array.optJSONObject(i)?.let { out.add(Note.from(it)) }
        }
        out.sortedWith(compareByDescending<Note> { it.pinned }.thenByDescending { it.updatedAt })
    }.getOrDefault(emptyList())

    private fun writeLocalNotes(notes: List<Note>) {
        val array = JSONArray()
        notes.forEach { array.put(it.toJson(store.userId ?: "local")) }
        store.notesJson = array.toString()
    }

    /** Saves a note locally, then pushes it if there is an account. */
    suspend fun saveNote(note: Note): List<Note> {
        val notes = localNotes().filterNot { it.id == note.id } + note
        writeLocalNotes(notes)
        if (hasSession) {
            runCatching {
                val items = JSONArray().put(
                    syncItem(note.id, "note", note.toJson(userId()), note.updatedAt)
                )
                api.push(baseUrl, requireToken(), items)
            }
        }
        return localNotes()
    }

    suspend fun deleteNote(id: String): List<Note> {
        val notes = localNotes().filterNot { it.id == id }
        writeLocalNotes(notes)
        if (hasSession) {
            runCatching {
                val items = JSONArray().put(
                    syncItem(id, "note", JSONObject().put("id", id), Instant.now().toString())
                        .put("operation", "delete")
                )
                api.push(baseUrl, requireToken(), items)
            }
        }
        return localNotes()
    }

    /** Merge what the server holds into what the device holds. */
    fun mergeNotes(remote: List<Note>): List<Note> {
        if (remote.isEmpty()) return localNotes()
        val merged = (remote.associateBy { it.id } + localNotes().associateBy { it.id }).values.toList()
        writeLocalNotes(merged)
        return localNotes()
    }

    var appearance: String
        get() = store.appearance
        set(value) {
            store.appearance = value
        }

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
     * Score a session on the server, then commit it.
     *
     * One click used to write "you read something" with a made-up trust score.
     * Now the app collects real evidence — the pages, a monotonic timer, and the
     * lines the reader actually saw at each end — and asks the server's
     * verification engine for the verdict. The app never decides its own honesty
     * score, and it never claims a camera scan it did not take.
     */
    suspend fun scoreAndSaveSession(
        book: Book,
        startPage: Int,
        endPage: Int,
        startLine: String,
        endLine: String,
        startedAtIso: String,
        monotonicSeconds: Long,
        notes: String,
        startScan: PageScanPayload? = null,
        endScan: PageScanPayload? = null,
        challengeReceipt: String? = null
    ): ScoredSession {
        val token = requireToken()
        val body = JSONObject()
            .put("bookId", book.id)
            .put("medium", "physical")
            .put("startPage", startPage)
            .put("endPage", endPage)
            .put("startedAt", startedAtIso)
            .put("endedAt", Instant.now().toString())
            .put("monotonicSeconds", monotonicSeconds)
            .put("startLine", startLine)
            .put("endLine", endLine)
            .put("notes", notes)

        // A typed line is evidence; a scan is more. When the reader used the
        // camera, the words and the five geometry measurements go with the
        // session and the same engine that grades the website grades the phone.
        startScan?.let { body.put("startScan", it.toJson()) }
        endScan?.let { body.put("endScan", it.toJson()) }
        challengeReceipt?.let { body.put("challengeReceipt", it) }

        val scored = api.scoreSession(baseUrl, token, body)
        val now = Instant.now().toString()
        val items = JSONArray()
            .put(syncItem(scored.sessionJson.optString("id"), "session", scored.sessionJson, now))
            .put(syncItem(scored.bookJson.optString("id"), "book", scored.bookJson, now))
        scored.eventJsons.forEach { event ->
            items.put(
                syncItem(event.optString("id"), "verification_event", event, now)
            )
        }
        api.push(baseUrl, token, items)
        return scored
    }

    /** Which page Booklit wants proved, and the token that names it. */
    suspend fun challengePage(book: Book): Pair<String, Int?>? {
        val token = requireToken()
        val json = api.requestScanChallenge(baseUrl, token, book.id)
        if (!json.optBoolean("available", false)) return null
        val challengeToken = json.optString("token")
        if (challengeToken.isBlank()) return null
        val page = if (json.has("page") && !json.isNull("page")) json.optInt("page") else null
        return challengeToken to page
    }

    suspend fun answerChallenge(
        challengeToken: String,
        scan: PageScanPayload
    ): Pair<Boolean, String?> {
        val token = requireToken()
        val json = api.answerScanChallenge(baseUrl, token, challengeToken, scan)
        val passed = json.optBoolean("passed", false)
        val receipt = json.optString("receipt").takeIf { it.isNotBlank() }
        val message = json.optString("message").takeIf { it.isNotBlank() }
        return passed to (receipt ?: message)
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
