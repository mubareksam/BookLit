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
import com.booklit.reader.data.DuelRow
import com.booklit.reader.data.Note
import com.booklit.reader.data.PublicProfile
import com.booklit.reader.data.ReadingSession
import com.booklit.reader.data.ScoredSession
import com.booklit.reader.data.SearchHit
import com.booklit.reader.data.SessionVerdict
import com.booklit.reader.data.Snapshot
import java.time.Instant
import java.util.UUID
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
    val challengeNote: String? = null
) {
    val minutes: Double get() = Math.round(elapsedSeconds / 6.0) / 10.0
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
            session = LiveSession(book = book, startPage = book.currentPage.coerceAtLeast(1)),
            verdict = null
        )
    }

    fun updateSession(transform: (LiveSession) -> LiveSession) {
        val current = _state.value.session ?: return
        _state.value = _state.value.copy(session = transform(current))
    }

    private var clock: Job? = null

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
        clock?.cancel()
        clock = viewModelScope.launch {
            while (true) {
                delay(1000)
                val live = _state.value.session ?: break
                if (!live.running) break
                _state.value = _state.value.copy(
                    session = live.copy(elapsedSeconds = live.elapsedSeconds + 1)
                )
            }
        }
    }

    fun pauseClock() {
        clock?.cancel()
        updateSession { it.copy(running = false) }
    }

    fun finishReading() {
        clock?.cancel()
        updateSession { it.copy(step = 2, running = false) }
    }

    fun cancelSession() {
        clock?.cancel()
        _state.value = _state.value.copy(session = null)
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
        val endPage = live.endPage.toIntOrNull()
        if (endPage == null) {
            _state.value = _state.value.copy(error = "Enter the page you stopped on.")
            return
        }
        if (endPage <= live.startPage) {
            _state.value = _state.value.copy(error = "The end page has to be past the start page.")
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
                    challengeReceipt = live.challengeReceipt
                )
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
