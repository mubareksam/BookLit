package com.booklit.reader.data

import java.io.BufferedReader
import java.net.HttpURLConnection
import java.net.URL
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

/**
 * Thin HTTP client for the Booklit API.
 *
 * No Retrofit, no serialization plugin: the payloads are small, `org.json` ships
 * with Android, and every call is one place to audit. Timeouts are explicit
 * because a reading timer must never hang on a dead network.
 */
sealed class ApiResult<out T> {
    data class Success<T>(val value: T) : ApiResult<T>()
    data class Failure(val message: String, val code: String? = null, val status: Int = 0) :
        ApiResult<Nothing>()
}

class ApiException(val status: Int, val code: String?, message: String) : Exception(message)

data class AuthPayload(val token: String, val reader: Reader, val snapshot: Snapshot, val recoveryCode: String?)

class ApiClient {

    suspend fun signIn(baseUrl: String, identifier: String, password: String): AuthPayload =
        withContext(Dispatchers.IO) {
            val body = JSONObject()
                .put("identifier", identifier)
                .put("password", password)
            val json = postJson("$baseUrl/api/auth/token", body)
            parseAuth(json)
        }

    suspend fun recover(
        baseUrl: String,
        email: String,
        code: String,
        newPassword: String
    ): AuthPayload = withContext(Dispatchers.IO) {
        val body = JSONObject()
            .put("email", email)
            .put("code", code)
            .put("password", newPassword)
        parseAuth(postJson("$baseUrl/api/auth/token/recover", body))
    }

    /**
     * The web registration route answers with a cookie, which is useless to a
     * native client on purpose. Register, then exchange the same credentials for
     * a bearer token — two calls, one account, no new endpoint to secure.
     */
    suspend fun register(
        baseUrl: String,
        email: String,
        username: String,
        displayName: String,
        password: String
    ): AuthPayload = withContext(Dispatchers.IO) {
        val body = JSONObject()
            .put("email", email)
            .put("username", username)
            .put("displayName", displayName)
            .put("password", password)
            .put("goalType", "minutes_day")
            .put("goalTarget", 30)
            .put("preferredGenres", JSONArray().put("general_nonfiction").put("literary_fiction"))
        postJson("$baseUrl/api/auth/register", body)
        // Registration succeeded; now take the token route.
        signIn(baseUrl, email, password)
    }

    suspend fun loadSnapshot(baseUrl: String, token: String): Snapshot =
        withContext(Dispatchers.IO) {
            val json = getJson("$baseUrl/api/sync", token)
            Snapshot.from(json.optJSONObject("syncedSnapshot"))
        }

    suspend fun push(baseUrl: String, token: String, items: JSONArray): Boolean =
        withContext(Dispatchers.IO) {
            val body = JSONObject().put("items", items)
            val json = request("POST", "$baseUrl/api/sync", body.toString(), token)
            json.optString("status") == "synced"
        }

    /**
     * A book, written by the server.
     *
     * The app does not invent ids and does not push whole records: it asks for a
     * book to be added or changed, and the server answers with the row it now
     * holds. That row is the same one the website reads.
     */
    suspend fun book(baseUrl: String, token: String, body: JSONObject): JSONObject =
        withContext(Dispatchers.IO) {
            val json = request("POST", "$baseUrl/api/books", body.toString(), token)
            json.optJSONObject("book") ?: throw ApiException(
                500,
                null,
                json.optString("error").ifBlank { "The server did not return the book." }
            )
        }

    suspend fun search(baseUrl: String, query: String): List<SearchHit> =
        withContext(Dispatchers.IO) {
            val json = getJson("$baseUrl/api/books/search?q=${encode(query)}", null)
            val results = json.optJSONArray("results") ?: JSONArray()
            val hits = mutableListOf<SearchHit>()
            for (i in 0 until results.length()) {
                results.optJSONObject(i)?.let { hits.add(SearchHit.from(it)) }
            }
            hits
        }

    suspend fun feed(baseUrl: String, token: String): List<FeedEntry> =
        withContext(Dispatchers.IO) {
            val json = getJson("$baseUrl/api/social", token)
            val items = json.optJSONArray("activityFeed") ?: JSONArray()
            val out = mutableListOf<FeedEntry>()
            for (i in 0 until items.length()) {
                val item = items.optJSONObject(i) ?: continue
                out.add(FeedEntry.from(item))
            }
            out
        }

    /** Spark = endorse a verified session. It lands on the author's profile. */
    suspend fun toggleSpark(baseUrl: String, token: String, eventId: String): Boolean =
        withContext(Dispatchers.IO) {
            val body = JSONObject().put("action", "toggle_spark").put("eventId", eventId)
            postJson("$baseUrl/api/social", body, token).optBoolean("sparked", false)
        }

    suspend fun toggleTether(baseUrl: String, token: String, targetUserId: String): Boolean =
        withContext(Dispatchers.IO) {
            val body = JSONObject()
                .put("action", "toggle_tether")
                .put("targetUserId", targetUserId)
            postJson("$baseUrl/api/social", body, token).optBoolean("following", false)
        }

    suspend fun profile(baseUrl: String, token: String, username: String): PublicProfile? =
        withContext(Dispatchers.IO) {
            val json = getJson("$baseUrl/api/social?username=${encode(username)}", token)
            PublicProfile.from(json.optJSONObject("profile"))
        }

    suspend fun challenges(baseUrl: String, token: String, userId: String?): List<ChallengeRow> =
        withContext(Dispatchers.IO) {
            val json = getJson("$baseUrl/api/challenges", token)
            val items = json.optJSONArray("challenges") ?: JSONArray()
            val out = mutableListOf<ChallengeRow>()
            for (i in 0 until items.length()) {
                items.optJSONObject(i)?.let { out.add(ChallengeRow.from(it, userId)) }
            }
            out
        }

    suspend fun joinChallenge(baseUrl: String, token: String, challengeId: String): Boolean =
        withContext(Dispatchers.IO) {
            val body = JSONObject().put("action", "join").put("challengeId", challengeId)
            postJson("$baseUrl/api/challenges", body, token).optBoolean("joined", false)
        }

    /**
     * Ask the server to score a session.
     *
     * The verification engine lives in TypeScript on the server, so a native
     * client cannot invent a trust number any more: it submits the evidence and
     * the same rules that grade the website grade the phone.
     */
    /**
     * Ask which page to prove, and answer with a photo of it.
     *
     * Booklit names the page — never the client — and the name arrives inside a
     * signed token, so an app cannot choose one it happens to have open.
     */
    suspend fun requestScanChallenge(baseUrl: String, token: String, bookId: String): JSONObject =
        withContext(Dispatchers.IO) {
            getJson("$baseUrl/api/verify/scan-challenge?bookId=${encode(bookId)}", token)
        }

    suspend fun answerScanChallenge(
        baseUrl: String,
        token: String,
        challengeToken: String,
        scan: com.booklit.reader.data.PageScanPayload
    ): JSONObject = withContext(Dispatchers.IO) {
        postJson(
            "$baseUrl/api/verify/scan-challenge",
            JSONObject()
                .put("token", challengeToken)
                .put("detectedPage", scan.detectedPage ?: JSONObject.NULL)
                .put("observedText", scan.text)
                .put("ocrConfidence", scan.confidence)
                .put("geometry", scan.toJson().optJSONObject("geometry")),
            token
        )
    }

    /** The duels this reader is in, was invited to, or could join. */
    /** The server's shortlist: readers who read like this one, and books they have not met. */
    suspend fun discover(baseUrl: String, token: String, limit: Int = 8): Discovery =
        withContext(Dispatchers.IO) {
            Discovery.from(getJson("$baseUrl/api/discover?limit=$limit", token))
        }

    suspend fun duels(baseUrl: String, token: String, userId: String?): List<DuelRow> =
        withContext(Dispatchers.IO) {
            val json = getJson("$baseUrl/api/duels", token)
            val items = json.optJSONArray("duels") ?: JSONArray()
            val out = mutableListOf<DuelRow>()
            for (i in 0 until items.length()) {
                items.optJSONObject(i)?.let { out.add(DuelRow.from(it, userId)) }
            }
            out
        }

    suspend fun answerDuel(
        baseUrl: String,
        token: String,
        duelId: String,
        accept: Boolean
    ): Boolean = withContext(Dispatchers.IO) {
        val body = JSONObject()
            .put("action", if (accept) "accept" else "decline")
            .put("duelId", duelId)
        postJson("$baseUrl/api/duels", body, token).optBoolean("ok", true)
    }

    /**
     * Everything the database holds for this reader, exactly as the server sends
     * it. No reshaping: an archive the client edits is not an archive.
     */
    /**
     * Load an archive back in. The server does the merge — it is the only place
     * that knows the whole record — and answers with what it wrote.
     */
    suspend fun importArchive(baseUrl: String, token: String, archive: String): JSONObject =
        withContext(Dispatchers.IO) {
            request("POST", "$baseUrl/api/account/import", archive, token)
        }

    suspend fun exportArchive(baseUrl: String, token: String, format: String = "json"): String =
        withContext(Dispatchers.IO) {
            val connection = (URL("$baseUrl/api/account/export?format=$format")
                .openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 12_000
                readTimeout = 30_000
                setRequestProperty("Accept", "*/*")
                setRequestProperty("X-Booklit-Client", "android")
                setRequestProperty("Authorization", "Bearer $token")
            }
            try {
                val status = connection.responseCode
                val stream = if (status in 200..299) connection.inputStream else connection.errorStream
                val text = stream?.bufferedReader()?.use(BufferedReader::readText).orEmpty()
                if (status !in 200..299) {
                    throw ApiException(
                        status = status,
                        code = null,
                        message = "The server would not hand back your archive."
                    )
                }
                text
            } catch (err: ApiException) {
                throw err
            } catch (err: Exception) {
                throw ApiException(0, "UNREACHABLE", unreachableMessage("$baseUrl/api/account/export"))
            } finally {
                connection.disconnect()
            }
        }

    /** Delete the account and every row attached to it. Permanent, and first on the server. */
    suspend fun deleteAccount(baseUrl: String, token: String) {
        withContext(Dispatchers.IO) {
            request("DELETE", "$baseUrl/api/sync", null, token)
        }
    }

    /**
     * The passage check: a sentence cut from a page this reader scanned, plus a
     * signed token holding the answer. Null means the server had nothing to ask
     * about, which is not a failure — a check that cannot be set is not a miss.
     */
    suspend fun comprehensionChallenge(
        baseUrl: String,
        token: String,
        bookId: String,
        page: Int
    ): JSONObject? = withContext(Dispatchers.IO) {
        runCatching {
            postJson(
                "$baseUrl/api/verify/comprehension-challenge",
                JSONObject().put("bookId", bookId).put("page", page),
                token
            )
        }.getOrNull()
    }

    /**
     * The voice check.
     *
     * The phone's own speech recogniser turns eight seconds of reading aloud into
     * a transcript; that transcript and the passage it should have matched go to
     * the server, which measures the rate and answers with a *signed receipt*.
     * The audio itself never leaves the device — there is none to send, because
     * the recogniser keeps it.
     */
    suspend fun voiceCheck(
        baseUrl: String,
        token: String,
        bookId: String,
        expectedText: String,
        transcript: String,
        durationSeconds: Int,
        whisperMode: Boolean
    ): JSONObject = withContext(Dispatchers.IO) {
        val boundary = "----booklit${System.currentTimeMillis()}"
        val fields = mapOf(
            "bookId" to bookId,
            "expectedText" to expectedText,
            "transcript" to transcript,
            "durationSeconds" to durationSeconds.toString(),
            "whisperMode" to whisperMode.toString()
        )
        val body = buildString {
            fields.forEach { (name, value) ->
                append("--").append(boundary).append("\r\n")
                append("Content-Disposition: form-data; name=\"").append(name).append("\"\r\n\r\n")
                append(value).append("\r\n")
            }
            append("--").append(boundary).append("--\r\n")
        }
        val connection = (URL("$baseUrl/api/verify-speech").openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = 12_000
            readTimeout = 20_000
            setRequestProperty("Accept", "application/json")
            setRequestProperty("X-Booklit-Client", "android")
            setRequestProperty("Authorization", "Bearer $token")
            setRequestProperty("Content-Type", "multipart/form-data; boundary=$boundary")
            doOutput = true
        }
        try {
            connection.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
            val status = connection.responseCode
            val stream = if (status in 200..299) connection.inputStream else connection.errorStream
            val text = stream?.bufferedReader()?.use(BufferedReader::readText).orEmpty()
            val json = runCatching { JSONObject(text) }.getOrNull() ?: JSONObject()
            if (status !in 200..299) {
                throw ApiException(
                    status = status,
                    code = json.optString("code").takeIf { it.isNotBlank() },
                    message = json.optString("error").takeIf { it.isNotBlank() }
                        ?: "The server answered $status."
                )
            }
            json
        } finally {
            connection.disconnect()
        }
    }

    suspend fun scoreSession(baseUrl: String, token: String, body: JSONObject): ScoredSession =
        withContext(Dispatchers.IO) {
            val json = postJson("$baseUrl/api/sessions/score", body, token)
            val session = json.optJSONObject("session")
                ?: throw ApiException(500, null, "The server did not return a session.")
            val book = json.optJSONObject("book")
                ?: throw ApiException(500, null, "The server did not return the book.")
            val events = mutableListOf<JSONObject>()
            json.optJSONArray("verificationEvents")?.let { array ->
                for (i in 0 until array.length()) {
                    array.optJSONObject(i)?.let { events.add(it) }
                }
            }
            val verdictJson = json.optJSONObject("verdict") ?: JSONObject()
            val flags = mutableListOf<FlagNote>()
            verdictJson.optJSONArray("flags")?.let { array ->
                for (i in 0 until array.length()) {
                    val flag = array.optJSONObject(i) ?: continue
                    val code = flag.optString("code")
                    flags.add(
                        FlagNote(
                            code = code,
                            label = flag.optString("label").ifBlank { code },
                            explanation = flag.optString("explanation"),
                            cureHint = flag.optString("cureHint"),
                            severity = flag.optString("severity", "soft")
                        )
                    )
                }
            }
            ScoredSession(
                sessionJson = session,
                bookJson = book,
                eventJsons = events,
                verdict = SessionVerdict(
                    verified = verdictJson.optBoolean("verified", false),
                    tier = verdictJson.optString("tier", "none"),
                    trustScore = verdictJson.optInt("trustScore", 0),
                    message = verdictJson.optString("message"),
                    honestyBefore = verdictJson.optInt("honestyBefore", 0),
                    honestyAfter = verdictJson.optInt("honestyAfter", 0),
                    honestyDelta = verdictJson.optInt("honestyDelta", 0),
                    minutes = verdictJson.optDouble("minutesLogged", 0.0),
                    pages = session.optInt("end_page", 0) - session.optInt("start_page", 0),
                    wpm = verdictJson.optInt("wordsPerMinute", 0),
                    expectedMinutes = verdictJson.optInt("expectedMinutes", 0),
                    strikeIssued = verdictJson.optBoolean("strikeIssued", false),
                    challengeEligible = verdictJson.optBoolean("challengeEligible", false),
                    flags = flags,
                    hasLineEvidence = verdictJson.optBoolean("hasLineEvidence", false),
                    sealVerdict = verdictJson.optJSONObject("seal")?.optString("verdict")
                        ?.takeIf { it.isNotBlank() },
                    sealCreditedSeconds = verdictJson.optJSONObject("seal")
                        ?.optInt("creditedSeconds", 0) ?: 0,
                    sealReasons = verdictJson.optJSONObject("seal")?.optJSONArray("reasons")
                        ?.toStringList() ?: emptyList()
                )
            )
        }

    suspend fun mintRecoveryCode(baseUrl: String, token: String): String =
        withContext(Dispatchers.IO) {
            val json = postJson("$baseUrl/api/auth/recovery-code", JSONObject(), token)
            json.optString("recoveryCode")
        }

    /** New accounts never see an empty shelf: the catalog is searchable signed-out. */
    suspend fun suggestions(baseUrl: String): List<SearchHit> = search(baseUrl, "")

    // ---- plumbing -----------------------------------------------------------

    private fun parseAuth(json: JSONObject): AuthPayload {
        val token = json.optString("token")
        val reader = Reader.from(json.optJSONObject("user"))
            ?: throw ApiException(500, null, "The server did not return your account.")
        if (token.isBlank()) throw ApiException(500, null, "The server did not return a session.")
        return AuthPayload(
            token = token,
            reader = reader,
            snapshot = Snapshot.from(json.optJSONObject("snapshot")),
            recoveryCode = json.optString("recoveryCode").takeIf { it.isNotBlank() && it != "null" }
        )
    }

    private fun getJson(url: String, token: String?): JSONObject = request("GET", url, null, token)

    private fun postJson(url: String, body: JSONObject, token: String? = null): JSONObject =
        request("POST", url, body.toString(), token)

    /**
     * Is there a Booklit server at this address? Any HTTP answer counts — even a
     * 404 means something is listening, which is what the reader needs to know.
     */
    suspend fun probe(baseUrl: String): Boolean = withContext(Dispatchers.IO) {
        try {
            val connection = (URL("$baseUrl/api/auth/providers").openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 6_000
                readTimeout = 6_000
                setRequestProperty("Accept", "application/json")
            }
            try {
                connection.responseCode in 200..499
            } finally {
                connection.disconnect()
            }
        } catch (err: Exception) {
            false
        }
    }

    private fun request(method: String, url: String, body: String?, token: String?): JSONObject {
        val connection = (URL(url).openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = 12_000
            readTimeout = 20_000
            setRequestProperty("Accept", "application/json")
            setRequestProperty("X-Booklit-Client", "android")
            if (token != null) setRequestProperty("Authorization", "Bearer $token")
            if (body != null) {
                doOutput = true
                setRequestProperty("Content-Type", "application/json; charset=utf-8")
            }
        }

        try {
            if (body != null) {
                connection.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
            }

            val status = connection.responseCode
            val stream = if (status in 200..299) connection.inputStream else connection.errorStream
            val text = stream?.bufferedReader()?.use(BufferedReader::readText).orEmpty()

            if (status !in 200..299) {
                val json = runCatching { JSONObject(text) }.getOrNull()
                throw ApiException(
                    status = status,
                    code = json?.optString("code")?.takeIf { it.isNotBlank() },
                    message = json?.optString("error")?.takeIf { it.isNotBlank() }
                        ?: "The server answered $status."
                )
            }
            return if (text.isBlank()) JSONObject() else JSONObject(text)
        } catch (err: ApiException) {
            throw err
        } catch (err: Exception) {
            // A dead host used to surface as "UnknownHostException" or a blank
            // screen. Say what went wrong and where, because the fix is the
            // server address on the sign-in sheet.
            throw ApiException(
                status = 0,
                code = "UNREACHABLE",
                message = unreachableMessage(url)
            )
        } finally {
            connection.disconnect()
        }
    }

    private fun unreachableMessage(url: String): String {
        val host = runCatching { java.net.URI(url).host }.getOrNull() ?: url
        return "Can't reach $host. Check the server address, or your connection."
    }

    private fun encode(value: String): String =
        java.net.URLEncoder.encode(value, "UTF-8")
}
