package com.booklit.reader

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.booklit.reader.data.ApiException
import com.booklit.reader.data.Book
import com.booklit.reader.data.BooklitRepository
import com.booklit.reader.data.FeedEntry
import com.booklit.reader.data.Reader
import com.booklit.reader.data.ChallengeRow
import com.booklit.reader.data.DiscoveredBook
import com.booklit.reader.data.Discovery
import com.booklit.reader.data.DuelRow
import com.booklit.reader.data.EreaderSeal
import com.booklit.reader.data.Note
import com.booklit.reader.data.PageTurn
import com.booklit.reader.data.RecallAnchor
import com.booklit.reader.data.PublicProfile
import com.booklit.reader.data.ReadingSession
import com.booklit.reader.data.ScoredSession
import com.booklit.reader.data.SearchHit
import com.booklit.reader.data.SessionVerdict
import com.booklit.reader.data.Snapshot
import java.time.Instant
import java.util.UUID
import kotlin.random.Random
import org.json.JSONArray
import org.json.JSONObject
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

enum class Connection { Unknown, Online, Offline }

data class UiState(
    val booting: Boolean = true,
    val reader: Reader? = null,
    val snapshot: Snapshot = Snapshot(),
    val feed: List<FeedEntry> = emptyList(),
    val searchResults: List<SearchHit> = emptyList(),
    val searching: Boolean = false,
    val busy: Boolean = false,
    val error: String? = null,
    val notice: String? = null,
    val recoveryCode: String? = null,
    val serverUrl: String = "",
    val tab: Int = 0,
    /** True while the sign-in sheet is open over the guest shelf. */
    val authOpen: Boolean = false,
    /** Whether the configured server answered the last time we asked. */
    val connection: Connection = Connection.Unknown,
    val testingServer: Boolean = false,
    /** system | light | dark, chosen on the device and kept across launches. */
    val appearance: String = "system",
    val notes: List<Note> = emptyList(),
    val profile: PublicProfile? = null,
    val profileLoading: Boolean = false,
    val challenges: List<ChallengeRow> = emptyList(),
    val duels: List<DuelRow> = emptyList(),
    /** A session in progress: the clock, the pages and the evidence. */
    val session: LiveSession? = null,
    /** The book whose actions are open: status, page, the pile, removal. */
    val bookSheet: Book? = null,
    /** The server's shortlist of readers and books for this reader. */
    val discovery: Discovery? = null,
    val discoveryLoading: Boolean = false,
    val verdict: SessionVerdict? = null,
    val moreOpen: Boolean = false
) {
    /** Browsing without an account: everything is readable, nothing is saved. */
    val guest: Boolean get() = reader == null

    val isDark: Boolean get() = appearance == "dark"

    /** Today's minutes, from the same session rows the website reads. */
    val todayMinutes: Int
        get() {
            val today = java.time.LocalDate.now().toString()
            return snapshot.sessions.filter { it.endedAt.take(10) == today }.sumOf { it.minutes }.toInt()
        }
}

/** The three steps of an honest log: open the book, read, close it. */
data class LiveSession(
    val book: Book,
    val step: Int = 0,
    val startPage: Int,
    val startLine: String = "",
    val endPage: String = "",
    val endLine: String = "",
    val startedAtIso: String = "",
    val elapsedSeconds: Long = 0L,
    val running: Boolean = false,
    val saving: Boolean = false,
    /** What the camera read at each end. Numbers and words, never the frame. */
    val startScan: com.booklit.reader.data.PageScanPayload? = null,
    val endScan: com.booklit.reader.data.PageScanPayload? = null,
    /** The page Booklit wants proved, once the server has named one. */
    val challengePage: Int? = null,
    val challengeReady: Boolean = false,
    val challengeBusy: Boolean = false,
    /** Signed receipt: this reader answered for an earlier page. */
    val challengeReceipt: String? = null,
    val challengeNote: String? = null,
    /**
     * Paper or e-reader. The two are not the same kind of evidence: paper is
     * proved by a scan of the page, an e-reader by pages actually turned.
     */
    val medium: String = "physical",
    /** The pages turned in the app, in order. This is the e-reader's evidence. */
    val pageTurns: List<PageTurn> = emptyList(),
    val anchors: List<RecallAnchor> = emptyList(),
    /** Seconds the app was actually in front. Background time is never credited. */
    val foregroundSeconds: Long = 0L,
    val probesAsked: Int = 0,
    val probesPassed: Int = 0,
    /** A timed check is open and only a page turn can answer it. */
    val probeOpen: Boolean = false,
    val probeSecondsLeft: Int = 0,
    /** Every fourth turn asks for a few words from the page just finished. */
    val anchorsDue: Boolean = false,
    val anchorDraft: String = "",
    val sealNote: String? = null,
    /**
     * The passage check the server set for this session: one sentence from a page
     * this reader scanned, three choices, and a signed token that holds the
     * answer. The app can show the question; it cannot know the answer.
     */
    val checkPrompt: String? = null,
    val checkOptions: List<String> = emptyList(),
    val checkToken: String? = null,
    val checkPage: Int? = null,
    val checkChoice: Int? = null,
    val checkNote: String? = null,
    /** The server's voice check: verdict, a signed receipt, and what to say next. */
    val voiceReceipt: String? = null,
    val voiceNote: String? = null,
    val voiceBusy: Boolean = false
) {
    val minutes: Double get() = Math.round(elapsedSeconds / 6.0) / 10.0
    val isEreader: Boolean get() = medium == "ebook"
    /** Where the reader is now, according to the turns they recorded. */
    val pageNow: Int get() = startPage + pageTurns.size + 1
    /**
     * Minutes the seal would credit *right now* — the same sum the server will
     * do with the same turns. Foreground time alone is not credit.
     */
    val creditedSecondsNow: Long
        get() = EreaderSeal.creditedSeconds(
            pageTurns,
            elapsedSeconds,
            foregroundSeconds
        )

    val creditedMinutes: Double get() = Math.round(creditedSecondsNow / 6.0) / 10.0
}

class BooklitViewModel(application: Application) : AndroidViewModel(application) {

    private val repository: BooklitRepository =
        (application as BooklitApplication).repository

    private val _state = MutableStateFlow(
        UiState(
            serverUrl = repository.baseUrl,
            appearance = repository.appearance,
            notes = repository.localNotes()
        )
    )
    val state: StateFlow<UiState> = _state.asStateFlow()

    init {
        // An interrupted reading comes back before anything else is drawn.
        if (repository.hasSession) restoreDraft()
        if (repository.hasSession) {
            refresh(initial = true)
        } else {
            _state.value = _state.value.copy(booting = false)
            probeServer()
        }
    }

    /** Ask the configured address whether Booklit is there. */
    fun probeServer() {
        viewModelScope.launch {
            _state.value = _state.value.copy(testingServer = true)
            val reachable = runCatching { repository.probe() }.getOrDefault(false)
            _state.value = _state.value.copy(
                testingServer = false,
                connection = if (reachable) Connection.Online else Connection.Offline
            )
        }
    }

    fun saveServerUrl(url: String) {
        val cleaned = url.trim().trimEnd('/').let { if (it.startsWith("http")) it else "https://$it" }
        repository.baseUrl = cleaned
        _state.value = _state.value.copy(serverUrl = repository.baseUrl, connection = Connection.Unknown)
        probeServer()
    }

    fun setAppearance(mode: String) {
        repository.appearance = mode
        _state.value = _state.value.copy(appearance = mode)
    }

    fun setMoreOpen(open: Boolean) {
        _state.value = _state.value.copy(moreOpen = open)
    }

    fun openProfile(username: String) {
        if (!repository.hasSession) {
            openAuth()
            return
        }
        _state.value = _state.value.copy(profileLoading = true, profile = null)
        viewModelScope.launch {
            val profile = runCatching { repository.profile(username) }.getOrNull()
            _state.value = _state.value.copy(
                profileLoading = false,
                profile = profile,
                error = if (profile == null) "Could not open that reader." else _state.value.error
            )
        }
    }

    fun closeProfile() {
        _state.value = _state.value.copy(profile = null, profileLoading = false)
    }

    /** Tether / untether the reader in the open profile sheet. */
    fun toggleTether(targetUserId: String) {
        if (!requireAccount()) return
        viewModelScope.launch {
            val following = runCatching { repository.tether(targetUserId) }.getOrDefault(false)
            _state.value = _state.value.copy(
                profile = _state.value.profile?.copy(
                    isFollowing = following,
                    isTethered = following
                ),
                notice = if (following) "Tether request sent." else "Tether removed."
            )
            refreshFeed()
        }
    }

    /** Spark an activity: an endorsement the author sees on their profile. */
    fun spark(eventId: String) {
        if (!requireAccount()) return
        viewModelScope.launch {
            val sparked = runCatching { repository.spark(eventId) }.getOrDefault(false)
            _state.value = _state.value.copy(
                feed = _state.value.feed.map {
                    if (it.id == eventId) {
                        it.copy(
                            sparkedByMe = sparked,
                            sparkCount = (it.sparkCount + if (sparked) 1 else -1).coerceAtLeast(0)
                        )
                    } else {
                        it
                    }
                }
            )
        }
    }

    fun joinChallenge(id: String) {
        if (!requireAccount()) return
        viewModelScope.launch {
            val joined = runCatching { repository.joinChallenge(id) }.getOrDefault(false)
            _state.value = _state.value.copy(
                notice = if (joined) "You are in." else "Could not join that challenge."
            )
            loadChallenges()
        }
    }

    // ---- notes ------------------------------------------------------------

    fun saveNote(note: Note) {
        viewModelScope.launch {
            val notes = repository.saveNote(note)
            _state.value = _state.value.copy(
                notes = notes,
                notice = if (repository.hasSession) "Note saved." else "Note kept on this device."
            )
        }
    }

    /**
     * A sticky was dragged. Saves the new place without a toast: dropping a scrap
     * is not an event worth announcing, and a note that says "saved" on every drop
     * makes the desk feel like a form.
     */
    fun moveNote(note: Note) {
        viewModelScope.launch {
            val notes = repository.saveNote(note)
            _state.value = _state.value.copy(notes = notes)
        }
    }

    fun deleteNote(id: String) {
        viewModelScope.launch {
            val notes = repository.deleteNote(id)
            _state.value = _state.value.copy(notes = notes)
        }
    }

    // ---- the session flow -------------------------------------------------

    fun beginSession(book: Book) {
        if (!requireAccount()) return
        _state.value = _state.value.copy(
            session = LiveSession(
                book = book,
                startPage = book.currentPage.coerceAtLeast(1),
                // The book already knows how it is being read. Asking again every
                // session is friction, and picking wrong is how a scan prompt ends
                // up in front of someone reading on a screen.
                medium = if (book.mediumDefault == "ebook") "ebook" else "physical"
            ),
            verdict = null
        )
        viewModelScope.launch {
            // Asked once, at the start, so the answer is not something the reader
            // can look up after the timer stops.
            val check = runCatching {
                repository.comprehensionCheck(book.id, book.currentPage.coerceAtLeast(1) + 1)
            }.getOrNull() ?: return@launch
            val prompt = check.optString("prompt").ifBlank { null } ?: return@launch
            val token = check.optString("token").ifBlank { null } ?: return@launch
            val options = mutableListOf<String>()
            check.optJSONArray("options")?.let { array ->
                for (i in 0 until array.length()) options.add(array.optString(i))
            }
            if (options.size < 2) return@launch
            updateSession { live ->
                if (live.book.id != book.id) live
                else live.copy(
                    checkPrompt = prompt,
                    checkOptions = options,
                    checkToken = token,
                    checkPage = check.optInt("page", 0).takeIf { it > 0 }
                )
            }
        }
    }

    /**
     * The reader read a line aloud and the phone's recogniser heard it.
     *
     * The transcript goes to the server with the passage it should have matched;
     * the server measures the rate, decides the verdict, and signs a receipt that
     * scoring will believe. The receipt is the point: without it a session scores
     * exactly as if no check had been taken.
     */
    fun submitVoiceCheck(transcript: String, durationSeconds: Int) {
        val live = _state.value.session ?: return
        if (!requireAccount()) return
        val expected = live.endLine.ifBlank { live.startLine }.trim()
        val heard = transcript.trim()
        if (heard.isEmpty()) {
            updateSession { it.copy(voiceNote = "Nothing was heard. Hold the phone closer and read again.") }
            return
        }
        viewModelScope.launch {
            updateSession { it.copy(voiceBusy = true, voiceNote = "Listening back…") }
            try {
                val result = repository.voiceCheck(
                    bookId = live.book.id,
                    expectedText = expected,
                    transcript = heard,
                    durationSeconds = durationSeconds.coerceIn(2, 10),
                    whisperMode = false
                )
                val verdict = result.optString("result")
                val receipt = result.optString("receipt").takeIf { it.isNotBlank() && it != "null" }
                val note = when {
                    verdict == "pass" -> "Heard, and at a reading pace. The server signed the check."
                    verdict == "fail" -> result.optString("explanation").ifBlank {
                        "That did not match the line you typed."
                    }
                    else -> result.optString("explanation").ifBlank {
                        "Heard you, but could not match the words. Read the whole line."
                    }
                }
                updateSession {
                    it.copy(voiceBusy = false, voiceReceipt = receipt, voiceNote = note)
                }
            } catch (err: Exception) {
                updateSession {
                    it.copy(
                        voiceBusy = false,
                        voiceNote = err.message ?: "The voice check could not be judged."
                    )
                }
            }
        }
    }

    /** The reader picked a choice. Nothing is sent: the token carries the guess. */
    fun chooseComprehension(index: Int) {
        updateSession { live -> live.copy(checkChoice = index, checkNote = null) }
    }

    fun updateSession(transform: (LiveSession) -> LiveSession) {
        val current = _state.value.session ?: return
        val next = transform(current)
        _state.value = _state.value.copy(session = next)
        persistDraft(next)
    }

    // --- The draft on disk --------------------------------------------------
    // A reading session is evidence. If the phone is killed mid-book, the pages
    // turned and the words recalled are still there when the app comes back, and
    // the session comes back paused rather than pretending the clock kept running.

    private fun persistDraft(live: LiveSession) {
        if (!live.running && live.pageTurns.isEmpty() && live.foregroundSeconds == 0L) return
        runCatching {
            val turns = JSONArray()
            live.pageTurns.forEach { turns.put(JSONObject().put("at", it.at).put("page", it.page)) }
            val anchors = JSONArray()
            live.anchors.forEach {
                anchors.put(JSONObject().put("page", it.page).put("at", it.at).put("text", it.text))
            }
            val json = JSONObject()
                .put("book", live.book.toJson())
                .put("medium", live.medium)
                .put("startPage", live.startPage)
                .put("startLine", live.startLine)
                .put("startedAtIso", live.startedAtIso)
                .put("elapsedSeconds", live.elapsedSeconds)
                .put("foregroundSeconds", live.foregroundSeconds)
                .put("pageTurns", turns)
                .put("anchors", anchors)
                .put("probesAsked", live.probesAsked)
                .put("probesPassed", live.probesPassed)
            repository.saveSessionDraft(json.toString())
        }
    }

    private fun clearDraft() = repository.saveSessionDraft(null)

    /** Brings an interrupted session back, paused, with everything it had collected. */
    private fun restoreDraft() {
        val raw = repository.sessionDraft() ?: return
        runCatching {
            val json = JSONObject(raw)
            val book = Book.from(json.getJSONObject("book"))
            val turns = mutableListOf<PageTurn>()
            json.optJSONArray("pageTurns")?.let { array ->
                for (i in 0 until array.length()) {
                    array.optJSONObject(i)?.let {
                        turns.add(PageTurn(at = it.optLong("at"), page = it.optInt("page")))
                    }
                }
            }
            val anchors = mutableListOf<RecallAnchor>()
            json.optJSONArray("anchors")?.let { array ->
                for (i in 0 until array.length()) {
                    array.optJSONObject(i)?.let {
                        anchors.add(
                            RecallAnchor(
                                page = it.optInt("page"),
                                at = it.optLong("at"),
                                text = it.optString("text")
                            )
                        )
                    }
                }
            }
            val live = LiveSession(
                book = book,
                step = 1,
                startPage = json.optInt("startPage", 1),
                startLine = json.optString("startLine"),
                startedAtIso = json.optString("startedAtIso"),
                elapsedSeconds = json.optLong("elapsedSeconds"),
                running = false,
                medium = json.optString("medium", "physical"),
                pageTurns = turns,
                anchors = anchors,
                foregroundSeconds = json.optLong("foregroundSeconds"),
                probesAsked = json.optInt("probesAsked"),
                probesPassed = json.optInt("probesPassed"),
                sealNote = "Recovered from the last session, paused. Press Resume to carry on."
            )
            _state.value = _state.value.copy(session = live)
        }.onFailure { clearDraft() }
    }

    private var clock: Job? = null

    /**
     * Whether the app is in front. Background time is not reading time, and the
     * e-reader seal measures the difference instead of taking the phone's word.
     */
    private var appForeground = true

    fun setAppForeground(value: Boolean) {
        appForeground = value
    }

    private var probeJob: Job? = null

    /** Starts the monotonic clock. Elapsed time is measured, never typed in. */
    fun startClock() {
        val current = _state.value.session ?: return
        if (current.running) return
        _state.value = _state.value.copy(
            session = current.copy(
                step = 1,
                running = true,
                startedAtIso = if (current.startedAtIso.isBlank()) Instant.now().toString() else current.startedAtIso
            )
        )
        if (current.medium == "ebook") scheduleProbes()
        clock?.cancel()
        clock = viewModelScope.launch {
            while (true) {
                delay(1000)
                val live = _state.value.session ?: break
                if (!live.running) break
                val counting = live.medium == "ebook" && appForeground
                val next = live.copy(
                    elapsedSeconds = live.elapsedSeconds + 1,
                    foregroundSeconds =
                        if (counting) live.foregroundSeconds + 1 else live.foregroundSeconds
                )
                _state.value = _state.value.copy(session = next)
                // The clock is written to disk twice a minute, not every second.
                if (next.elapsedSeconds % 30 == 0L) persistDraft(next)
            }
        }
    }

    fun pauseClock() {
        clock?.cancel()
        probeJob?.cancel()
        updateSession { it.copy(running = false, probeOpen = false, probeSecondsLeft = 0) }
    }

    fun finishReading() {
        clock?.cancel()
        probeJob?.cancel()
        updateSession {
            it.copy(
                step = 2,
                running = false,
                endPage = if (it.isEreader) it.pageNow.toString() else it.endPage
            )
        }
    }

    fun cancelSession() {
        clock?.cancel()
        probeJob?.cancel()
        clearDraft()
        _state.value = _state.value.copy(session = null)
    }

    // --- The E-Reader Seal, on the phone ------------------------------------

    fun setMedium(medium: String) {
        updateSession { it.copy(medium = medium) }
    }

    /**
     * A page turn: the one action an e-reader reader actually performs.
     *
     * It records when and where, answers any timed check that is open, and every
     * fourth turn asks for the opening words of the page just left, so the next
     * session can be proved against the same reader's own transcript.
     */
    fun turnPage() {
        val live = _state.value.session ?: return
        if (!live.isEreader) return
        val page = live.pageNow
        val answered = live.probeOpen
        val nextCount = live.pageTurns.size + 1
        _state.value = _state.value.copy(
            session = live.copy(
                pageTurns = live.pageTurns + PageTurn(at = live.elapsedSeconds, page = page),
                endPage = page.toString(),
                probeOpen = false,
                probeSecondsLeft = 0,
                probesPassed = if (answered) live.probesPassed + 1 else live.probesPassed,
                anchorsDue = nextCount % 4 == 0,
                anchorDraft = "",
                sealNote = when {
                    answered -> "Timed check answered by turning the page."
                    nextCount % 4 == 0 -> "Type the opening words of page ${page - 1}."
                    else -> live.sealNote
                }
            )
        )
    }

    fun updateAnchorDraft(text: String) {
        updateSession { it.copy(anchorDraft = text) }
    }

    fun saveAnchor() {
        val live = _state.value.session ?: return
        val text = live.anchorDraft.trim()
        if (!EreaderSeal.looksLikeProse(text)) {
            // The server runs the same test on what arrives; saying it here means the
            // reader is corrected while the page is still in front of them.
            updateSession {
                it.copy(
                    sealNote = "That does not look like a line from the page. " +
                        "Type the actual words — four or more of them."
                )
            }
            return
        }
        _state.value = _state.value.copy(
            session = live.copy(
                anchors = live.anchors + RecallAnchor(page = live.pageNow - 1, at = live.elapsedSeconds, text = text),
                anchorsDue = false,
                anchorDraft = "",
                sealNote = null
            )
        )
    }

    /**
     * Timed checks, every 4–9 minutes, answered only by turning a page.
     *
     * They are not a "still reading?" button. Someone who walked away has nothing
     * to turn, the window closes, and the check fails by silence.
     */
    private fun scheduleProbes() {
        probeJob?.cancel()
        probeJob = viewModelScope.launch {
            while (true) {
                delay((4 + Random.nextLong(5)) * 60_000L)
                val live = _state.value.session ?: break
                if (!live.isEreader || !live.running) continue
                _state.value = _state.value.copy(
                    session = live.copy(
                        probeOpen = true,
                        probeSecondsLeft = 120,
                        probesAsked = live.probesAsked + 1,
                        sealNote = "Turn the page to keep this session sealed."
                    )
                )
                var left = 120
                while (left > 0) {
                    delay(1_000L)
                    left -= 1
                    val now = _state.value.session ?: break
                    if (!now.probeOpen) break
                    _state.value = _state.value.copy(
                        session = now.copy(probeSecondsLeft = left)
                    )
                }
                val after = _state.value.session ?: break
                if (after.probeOpen) {
                    _state.value = _state.value.copy(
                        session = after.copy(
                            probeOpen = false,
                            probeSecondsLeft = 0,
                            sealNote = "A timed check was missed."
                        )
                    )
                }
            }
        }
    }

    private var challengeToken: String? = null

    /**
     * Ask the server which earlier page to prove.
     *
     * The page is chosen server-side from this reader's own transcript, so the
     * app cannot pick a page it happens to have open.
     */
    fun requestChallenge() {
        val live = _state.value.session ?: return
        viewModelScope.launch {
            updateSession { it.copy(challengeBusy = true, challengeNote = null) }
            try {
                val challenge = repository.challengePage(live.book)
                if (challenge == null) {
                    updateSession {
                        it.copy(
                            challengeBusy = false,
                            challengeReady = false,
                            challengeNote = "Read a little further first — there is no recorded page to check yet."
                        )
                    }
                    return@launch
                }
                challengeToken = challenge.first
                updateSession {
                    it.copy(
                        challengeBusy = false,
                        challengeReady = true,
                        challengePage = challenge.second,
                        challengeNote = "Photograph page ${challenge.second ?: "you already turned"} — the same page, not a new one."
                    )
                }
            } catch (ex: Exception) {
                updateSession {
                    it.copy(challengeBusy = false, challengeNote = ex.message ?: "The challenge could not be asked.")
                }
            }
        }
    }

    /** The photograph of the challenged page, answered server-side. */
    fun answerChallenge(payload: com.booklit.reader.data.PageScanPayload) {
        val token = challengeToken ?: return
        viewModelScope.launch {
            updateSession { it.copy(challengeBusy = true) }
            try {
                val (passed, note) = repository.answerChallenge(token, payload)
                updateSession {
                    it.copy(
                        challengeBusy = false,
                        challengeReady = false,
                        challengeReceipt = if (passed) note else it.challengeReceipt,
                        challengeNote = if (passed) {
                            "Challenge answered — this book is provably yours."
                        } else {
                            note ?: "That page did not match what you read earlier."
                        }
                    )
                }
                if (passed) challengeToken = null
            } catch (ex: Exception) {
                updateSession {
                    it.copy(challengeBusy = false, challengeNote = ex.message ?: "The answer could not be checked.")
                }
            }
        }
    }

    /** Submit to the server, show the verdict, and put the shelf back in sync. */
    /** The camera's verdict on the opening page, kept on the session. */
    fun recordStartScan(payload: com.booklit.reader.data.PageScanPayload) {
        updateSession { it.copy(startScan = payload, startLine = payload.text.take(60)) }
    }

    fun recordEndScan(payload: com.booklit.reader.data.PageScanPayload) {
        updateSession {
            it.copy(
                endScan = payload,
                endLine = payload.text.take(60),
                endPage = payload.detectedPage?.toString() ?: it.endPage
            )
        }
    }

    fun submitSession() {
        val live = _state.value.session ?: return
        val endPage = if (live.isEreader) live.pageNow else live.endPage.toIntOrNull()
        if (endPage == null) {
            _state.value = _state.value.copy(error = "Enter the page you stopped on.")
            return
        }
        if (endPage <= live.startPage) {
            _state.value = _state.value.copy(error = "The end page has to be past the start page.")
            return
        }
        if (live.isEreader && live.pageTurns.isEmpty()) {
            _state.value = _state.value.copy(
                error = "No page was turned, so no reading happened. Turn the page as you finish each one."
            )
            return
        }
        if (live.isEreader && live.anchorsDue) {
            _state.value = _state.value.copy(
                error = "Type the opening words of the page you just finished first."
            )
            return
        }
        if (live.elapsedSeconds < 60) {
            _state.value = _state.value.copy(
                error = "Under a minute is not a reading session. Read a little longer."
            )
            return
        }
        viewModelScope.launch {
            updateSession { it.copy(saving = true) }
            try {
                val scored: ScoredSession = repository.scoreAndSaveSession(
                    book = live.book,
                    startPage = live.startPage,
                    endPage = endPage,
                    startLine = live.startLine,
                    endLine = live.endLine,
                    startedAtIso = live.startedAtIso.ifBlank { Instant.now().toString() },
                    monotonicSeconds = live.elapsedSeconds,
                    notes = "",
                    startScan = live.startScan,
                    endScan = live.endScan,
                    challengeReceipt = live.challengeReceipt,
                    medium = live.medium,
                    ereader = if (live.isEreader) {
                        JSONObject()
                            .put("wallSeconds", live.elapsedSeconds)
                            .put("foregroundSeconds", live.foregroundSeconds)
                            .put(
                                "pageTurns",
                                JSONArray().apply {
                                    live.pageTurns.forEach { turn ->
                                        put(JSONObject().put("at", turn.at).put("page", turn.page))
                                    }
                                }
                            )
                            .put(
                                "anchors",
                                JSONArray().apply {
                                    live.anchors.forEach { anchor ->
                                        put(
                                            JSONObject()
                                                .put("page", anchor.page)
                                                .put("at", anchor.at)
                                                .put("text", anchor.text)
                                        )
                                    }
                                }
                            )
                            .put(
                                "probes",
                                JSONObject()
                                    .put("asked", live.probesAsked)
                                    .put("passed", live.probesPassed)
                            )
                    } else null,
                    comprehension = live.checkToken
                        ?.takeIf { live.checkChoice != null }
                        ?.let { token ->
                            JSONObject()
                                .put("token", token)
                                .put("chosenIndex", live.checkChoice)
                        },
                    voiceReceipt = live.voiceReceipt
                )
                clearDraft()
                val snapshot = repository.snapshot()
                _state.value = _state.value.copy(
                    session = null,
                    verdict = scored.verdict,
                    snapshot = snapshot,
                    reader = snapshot.reader ?: _state.value.reader,
                    connection = Connection.Online
                )
                refreshFeed()
            } catch (err: Exception) {
                _state.value = _state.value.copy(
                    session = _state.value.session?.copy(saving = false),
                    error = err.message ?: "The server could not score that session."
                )
            }
        }
    }

    fun dismissVerdict() {
        _state.value = _state.value.copy(verdict = null)
    }

    fun setTab(index: Int) {
        _state.value = _state.value.copy(tab = index)
    }

    /** Open sign-in / create-account from anywhere in the app. */
    fun openAuth() {
        _state.value = _state.value.copy(authOpen = true, error = null, notice = null)
    }

    fun closeAuth() {
        _state.value = _state.value.copy(authOpen = false)
    }

    /** Actions that write to the server need an account first. */
    private fun requireAccount(): Boolean {
        if (repository.hasSession) return true
        _state.value = _state.value.copy(
            authOpen = true,
            notice = "Create an account or sign in to save this."
        )
        return false
    }

    fun setServerUrl(url: String) {
        repository.baseUrl = url
        _state.value = _state.value.copy(serverUrl = repository.baseUrl)
    }

    fun dismissError() {
        _state.value = _state.value.copy(error = null)
    }

    fun dismissNotice() {
        _state.value = _state.value.copy(notice = null)
    }

    fun dismissRecoveryCode() {
        _state.value = _state.value.copy(recoveryCode = null)
    }

    fun signIn(identifier: String, password: String) = run {
        guard("Signing in…") {
            val payload = repository.signIn(identifier.trim(), password)
            adopt(payload.reader, payload.snapshot, payload.recoveryCode)
            refreshFeed()
            _state.value = _state.value.copy(notice = "Welcome back, ${payload.reader.displayName}.")
        }
    }

    fun register(email: String, username: String, displayName: String, password: String) = run {
        guard("Creating your account…") {
            val payload = repository.register(email.trim(), username.trim(), displayName.trim(), password)
            adopt(payload.reader, payload.snapshot, payload.recoveryCode)
            _state.value = _state.value.copy(notice = "Account created. Keep your recovery code safe.")
        }
    }

    fun recover(email: String, code: String, newPassword: String) = run {
        guard("Restoring your account…") {
            val payload = repository.recover(email.trim(), code.trim(), newPassword)
            adopt(payload.reader, payload.snapshot, payload.recoveryCode)
            _state.value = _state.value.copy(
                notice = "Password changed. Here is your new recovery code."
            )
        }
    }

    fun refresh(initial: Boolean = false) {
        if (!repository.hasSession) {
            _state.value = _state.value.copy(booting = false, busy = false)
            return
        }
        viewModelScope.launch {
            _state.value = _state.value.copy(booting = initial, busy = !initial)
            try {
                val snapshot = repository.snapshot()
                _state.value = _state.value.copy(
                    booting = false,
                    busy = false,
                    connection = Connection.Online,
                    snapshot = snapshot,
                    reader = snapshot.reader ?: _state.value.reader
                )
                _state.value = _state.value.copy(notes = repository.mergeNotes(snapshot.notes))
                refreshFeed()
                loadChallenges()
                loadDuels()
            } catch (err: ApiException) {
                if (err.status == 401) {
                    repository.signOut()
                    _state.value = _state.value.copy(
                        booting = false,
                        busy = false,
                        reader = null,
                        error = "Your session expired. Sign in again."
                    )
                } else {
                    _state.value = _state.value.copy(
                        booting = false,
                        busy = false,
                        error = err.message
                    )
                }
            } catch (err: Exception) {
                // Offline is not an error state: the reader keeps what is on screen.
                _state.value = _state.value.copy(
                    booting = false,
                    busy = false,
                    connection = Connection.Offline,
                    notice = "Can't reach ${repository.baseUrl}. Showing the last page you opened."
                )
            }
        }
    }

    fun search(query: String) {
        viewModelScope.launch {
            _state.value = _state.value.copy(searching = true)
            val results = runCatching { repository.search(query) }.getOrDefault(emptyList())
            _state.value = _state.value.copy(searching = false, searchResults = results)
        }
    }

    // --- The book sheet: every action a website reader has ------------------
    // Status, progress and rating are written through the server, so the shelf
    // on the phone and the shelf in the browser are the same shelf.

    fun openBook(book: Book) {
        _state.value = _state.value.copy(bookSheet = book)
    }

    fun closeBook() {
        _state.value = _state.value.copy(bookSheet = null)
    }

    fun setBookStatus(book: Book, status: String) {
        if (!requireAccount()) return
        viewModelScope.launch {
            _state.value = _state.value.copy(busy = true, error = null)
            try {
                val snapshot = repository.updateBook(book.id, status = status)
                _state.value = _state.value.copy(
                    busy = false,
                    snapshot = snapshot,
                    bookSheet = snapshot.books.firstOrNull { it.id == book.id },
                    notice = when (status) {
                        "finished" -> "“${book.title}” closed. That is a book read."
                        "tbr" -> "“${book.title}” put on the waiting pile."
                        "paused" -> "“${book.title}” set aside."
                        else -> "“${book.title}” is back in your hands."
                    }
                )
            } catch (err: Exception) {
                _state.value = _state.value.copy(busy = false, error = err.message ?: "The book did not save.")
            }
        }
    }

    fun updateBookPage(book: Book, page: Int) {
        if (!requireAccount()) return
        viewModelScope.launch {
            _state.value = _state.value.copy(busy = true, error = null)
            try {
                val snapshot = repository.updateBook(book.id, currentPage = page)
                val updated = snapshot.books.firstOrNull { it.id == book.id }
                _state.value = _state.value.copy(
                    busy = false,
                    snapshot = snapshot,
                    bookSheet = updated,
                    notice = updated?.let { "Page ${it.currentPage} of ${it.pageCount} saved." }
                )
            } catch (err: Exception) {
                _state.value = _state.value.copy(busy = false, error = err.message ?: "The page did not save.")
            }
        }
    }

    fun removeBook(book: Book) {
        if (!requireAccount()) return
        viewModelScope.launch {
            _state.value = _state.value.copy(busy = true, error = null)
            try {
                val snapshot = repository.removeBook(book.id)
                _state.value = _state.value.copy(
                    busy = false,
                    snapshot = snapshot,
                    bookSheet = null,
                    notice = "“${book.title}” taken off the shelf."
                )
            } catch (err: Exception) {
                _state.value = _state.value.copy(busy = false, error = err.message ?: "The book did not go away.")
            }
        }
    }

    // --- Discovery ----------------------------------------------------------
    // Ranked on the server, from this reader's own shelf: the same list the
    // website shows, not a phone-sized guess at it.

    fun loadDiscover(force: Boolean = false) {
        if (repository.hasSession.not()) return
        if (state.value.discoveryLoading) return
        if (!force && state.value.discovery != null) return
        _state.value = _state.value.copy(discoveryLoading = true)
        viewModelScope.launch {
            try {
                val discovery = repository.discovery()
                _state.value = _state.value.copy(discovery = discovery, discoveryLoading = false)
            } catch (err: Exception) {
                _state.value = _state.value.copy(
                    discoveryLoading = false,
                    error = err.message ?: "The shelf could not be read just now."
                )
            }
        }
    }

    /** Shelves a book the server suggested, by title and author, through /api/books. */
    fun addDiscoveredBook(book: DiscoveredBook, onDone: () -> Unit = {}) {
        if (!requireAccount()) return
        viewModelScope.launch {
            _state.value = _state.value.copy(busy = true, error = null)
            try {
                val snapshot = repository.addBook(
                    SearchHit(
                        title = book.title,
                        author = book.author,
                        isbn = book.isbn,
                        pageCount = book.pageCount,
                        genre = book.genre.ifEmpty { listOf("general_nonfiction") },
                        difficulty = book.difficulty,
                        description = book.description
                    )
                )
                _state.value = _state.value.copy(
                    busy = false,
                    snapshot = snapshot,
                    discovery = _state.value.discovery?.let { current ->
                        current.copy(books = current.books.filterNot { it.title == book.title })
                    },
                    notice = "“${book.title}” is on your shelf."
                )
                onDone()
            } catch (err: Exception) {
                _state.value = _state.value.copy(
                    busy = false,
                    error = err.message ?: "That book did not save."
                )
            }
        }
    }

    /** Editing your own page: name, bio, privacy, daily goal. */
    fun saveProfile(displayName: String, bio: String, visibility: String, goalTarget: Int) {
        val reader = _state.value.reader ?: return
        if (!requireAccount()) return
        val name = displayName.trim().ifBlank { reader.displayName }
        viewModelScope.launch {
            _state.value = _state.value.copy(busy = true, error = null)
            try {
                repository.saveProfile(reader, name, bio, visibility, goalTarget)
                val snapshot = repository.snapshot()
                _state.value = _state.value.copy(
                    busy = false,
                    snapshot = snapshot,
                    reader = snapshot.reader ?: reader.copy(
                        displayName = name,
                        bio = bio.trim(),
                        visibility = visibility,
                        goalTarget = goalTarget
                    ),
                    notice = "Your page is saved."
                )
            } catch (err: Exception) {
                _state.value = _state.value.copy(
                    busy = false,
                    error = err.message ?: "Your page did not save."
                )
            }
        }
    }

    /**
     * Save the whole archive to this phone. The bytes come from the server, so
     * what lands in Downloads is the database's record and not a summary this
     * app assembled.
     */
    fun exportArchive(format: String) {
        if (!requireAccount()) return
        viewModelScope.launch {
            _state.value = _state.value.copy(busy = true, error = null)
            try {
                val path = repository.saveArchive(format)
                _state.value = _state.value.copy(
                    busy = false,
                    notice = "Archive saved to $path"
                )
            } catch (err: Exception) {
                _state.value = _state.value.copy(
                    busy = false,
                    error = err.message ?: "The archive did not save."
                )
            }
        }
    }

    /**
     * Restore a downloaded archive. The server merges it into this account and
     * this app then re-reads the whole snapshot, so the shelf, the analytics and
     * the arena all show the restored rows without a restart.
     */
    fun restoreArchive(archive: String) {
        if (!requireAccount()) return
        viewModelScope.launch {
            _state.value = _state.value.copy(busy = true, error = null)
            try {
                val restored = repository.restoreArchive(archive)
                val counts = restored.optJSONObject("restored") ?: JSONObject()
                val parts = listOf(
                    "books" to counts.optInt("books"),
                    "sessions" to counts.optInt("sessions"),
                    "notes" to counts.optInt("notes"),
                    "to read" to counts.optInt("tbr")
                ).filter { it.second > 0 }.joinToString(", ") { "${it.second} ${it.first}" }
                val snapshot = repository.snapshot()
                _state.value = _state.value.copy(
                    busy = false,
                    snapshot = snapshot,
                    reader = snapshot.reader ?: _state.value.reader,
                    notice = if (parts.isEmpty()) {
                        "That archive held nothing new."
                    } else {
                        "Restored $parts."
                    }
                )
                refreshFeed()
                loadChallenges()
                loadDuels()
            } catch (err: Exception) {
                _state.value = _state.value.copy(
                    busy = false,
                    error = err.message ?: "That archive could not be restored."
                )
            }
        }
    }

    /** Delete the account, server first, then this phone's copy of it. */
    fun deleteAccount() {
        if (!requireAccount()) return
        viewModelScope.launch {
            _state.value = _state.value.copy(busy = true, error = null)
            try {
                repository.deleteAccount()
                _state.value = UiState(
                    booting = false,
                    serverUrl = _state.value.serverUrl,
                    appearance = _state.value.appearance,
                    connection = _state.value.connection,
                    notice = "The account is gone, and so is its record."
                )
            } catch (err: Exception) {
                _state.value = _state.value.copy(
                    busy = false,
                    error = err.message ?: "The account was not deleted."
                )
            }
        }
    }

    fun addBook(hit: SearchHit, onDone: () -> Unit) {
        if (!requireAccount()) return
        viewModelScope.launch {
            _state.value = _state.value.copy(busy = true, error = null)
            try {
                val snapshot = repository.addBook(hit)
                _state.value = _state.value.copy(
                    busy = false,
                    snapshot = snapshot,
                    notice = "“${hit.title}” added to your library."
                )
                onDone()
            } catch (err: Exception) {
                _state.value = _state.value.copy(
                    busy = false,
                    error = err.message ?: "The server did not accept that book."
                )
            }
        }
    }

    fun mintRecoveryCode() {
        if (!requireAccount()) return
        viewModelScope.launch {
            try {
                val code = repository.mintRecoveryCode()
                _state.value = _state.value.copy(recoveryCode = code)
            } catch (err: Exception) {
                _state.value = _state.value.copy(error = err.message ?: "Could not create a code.")
            }
        }
    }

    fun signOut() {
        repository.signOut()
        _state.value = UiState(
            booting = false,
            serverUrl = repository.baseUrl,
            appearance = repository.appearance,
            notes = repository.localNotes(),
            notice = "Signed out. You can keep looking around."
        )
    }

    /** Duels, loaded beside the arena: one screen for everything competitive. */
    private fun loadDuels() {
        if (!repository.hasSession) return
        viewModelScope.launch {
            val rows = repository.duels()
            _state.value = _state.value.copy(duels = rows)
        }
    }

    fun answerDuel(id: String, accept: Boolean) {
        if (!requireAccount()) return
        viewModelScope.launch {
            val ok = runCatching { repository.answerDuel(id, accept) }.getOrDefault(false)
            _state.value = _state.value.copy(
                notice = when {
                    !ok -> "That duel could not be answered."
                    accept -> "Duel accepted. Verified reading counts toward it."
                    else -> "Duel declined."
                }
            )
            loadDuels()
        }
    }

    private fun loadChallenges() {
        if (!repository.hasSession) return
        viewModelScope.launch {
            val rows = repository.challenges()
            _state.value = _state.value.copy(challenges = rows)
        }
    }

    private fun refreshFeed() {
        if (!repository.hasSession) return
        viewModelScope.launch {
            val feed = repository.feed()
            _state.value = _state.value.copy(feed = feed)
        }
    }

    private fun adopt(reader: Reader, snapshot: Snapshot, recoveryCode: String?) {
        _state.value = _state.value.copy(
            booting = false,
            busy = false,
            reader = reader,
            snapshot = snapshot,
            recoveryCode = recoveryCode,
            error = null,
            tab = 0,
            authOpen = false,
            connection = Connection.Online
        )
    }

    private fun guard(busyLabel: String, block: suspend () -> Unit) {
        viewModelScope.launch {
            _state.value = _state.value.copy(busy = true, error = null, notice = busyLabel)
            try {
                block()
            } catch (err: ApiException) {
                _state.value = _state.value.copy(
                    busy = false,
                    notice = null,
                    error = err.message,
                    connection = if (err.status == 0) Connection.Offline else _state.value.connection
                )
            } catch (err: Exception) {
                _state.value = _state.value.copy(
                    busy = false,
                    notice = null,
                    error = err.message ?: "Something went wrong. Try again."
                )
            }
        }
    }
}
