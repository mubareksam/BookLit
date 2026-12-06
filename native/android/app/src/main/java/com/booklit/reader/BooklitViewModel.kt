package com.booklit.reader

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.booklit.reader.data.ApiException
import com.booklit.reader.data.Book
import com.booklit.reader.data.BooklitRepository
import com.booklit.reader.data.FeedEntry
import com.booklit.reader.data.Reader
import com.booklit.reader.data.SearchHit
import com.booklit.reader.data.Snapshot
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
    val testingServer: Boolean = false
) {
    /** Browsing without an account: everything is readable, nothing is saved. */
    val guest: Boolean get() = reader == null
}

class BooklitViewModel(application: Application) : AndroidViewModel(application) {

    private val repository: BooklitRepository =
        (application as BooklitApplication).repository

    private val _state = MutableStateFlow(UiState(serverUrl = repository.baseUrl))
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
                refreshFeed()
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

    fun logSession(book: Book, startPage: Int, endPage: Int, minutes: Double, onDone: () -> Unit) {
        if (!requireAccount()) return
        viewModelScope.launch {
            _state.value = _state.value.copy(busy = true, error = null)
            try {
                val snapshot = repository.logSession(book, startPage, endPage, minutes)
                _state.value = _state.value.copy(
                    busy = false,
                    snapshot = snapshot,
                    notice = "Session logged. Unverified sessions never count for duels."
                )
                onDone()
            } catch (err: Exception) {
                _state.value = _state.value.copy(
                    busy = false,
                    error = err.message ?: "Could not save that session."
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
            notice = "Signed out. You can keep looking around."
        )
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
