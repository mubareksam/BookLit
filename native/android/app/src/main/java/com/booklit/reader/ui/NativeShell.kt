package com.booklit.reader.ui

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.booklit.reader.BooklitViewModel
import com.booklit.reader.Connection
import com.booklit.reader.UiState
import com.booklit.reader.data.Book
import com.booklit.reader.data.SearchHit
import com.booklit.reader.ui.components.InkDivider
import com.booklit.reader.ui.components.InkGlyph
import com.booklit.reader.ui.components.InkIcon
import com.booklit.reader.ui.components.InkIconButton
import com.booklit.reader.ui.components.LetterpressButton
import com.booklit.reader.ui.components.OpenBookMark
import com.booklit.reader.ui.components.SectionLabel
import com.booklit.reader.ui.components.SpacerH
import com.booklit.reader.ui.components.SpacerW
import com.booklit.reader.ui.components.TextAction
import com.booklit.reader.ui.screens.AddBookDialog
import com.booklit.reader.ui.screens.AuthScreen
import com.booklit.reader.ui.screens.FeedScreen
import com.booklit.reader.ui.screens.LibraryScreen
import com.booklit.reader.ui.screens.ProfileScreen
import com.booklit.reader.ui.screens.RecoveryCodeDialog
import com.booklit.reader.ui.screens.SessionDialog
import com.booklit.reader.ui.screens.TodayScreen
import com.booklit.reader.ui.theme.BooklitType
import com.booklit.reader.ui.theme.Radius
import com.booklit.reader.ui.theme.Space
import com.booklit.reader.ui.theme.paperInk

/**
 * Four destinations, thumb-anchored. The bar is an index strip: a sliding card
 * marks the page you are on, and the glyphs come from the one engraved set.
 */
private enum class Destination(val label: String, val glyph: InkGlyph) {
    Today("Today", InkGlyph.Today),
    Library("Library", InkGlyph.Library),
    Feed("Feed", InkGlyph.Feed),
    Profile("Profile", InkGlyph.Profile)
}

@Composable
fun NativeShell(viewModel: BooklitViewModel, state: UiState) {
    val colors = paperInk
    var addBookOpen by remember { mutableStateOf(false) }
    var sessionBook by remember { mutableStateOf<Book?>(null) }

    if (state.recoveryCode != null) {
        RecoveryCodeDialog(code = state.recoveryCode, onDismiss = viewModel::dismissRecoveryCode)
    }

    // No gate at startup: the shelf is readable without an account, and the
    // sign-in sheet opens over it whenever the reader wants one.
    if (state.guest && state.authOpen) {
        AuthScreen(
            state = state,
            onSignIn = viewModel::signIn,
            onRegister = viewModel::register,
            onRecover = viewModel::recover,
            onServerUrlChange = viewModel::saveServerUrl,
            onTestServer = viewModel::probeServer,
            onClose = viewModel::closeAuth
        )
        return
    }

    fun needsAccount(action: () -> Unit) {
        if (state.guest) viewModel.openAuth() else action()
    }

    val destination = Destination.entries.getOrElse(state.tab) { Destination.Today }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.paper)
            .statusBarsPadding()
    ) {
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            AnimatedContent(
                targetState = destination,
                transitionSpec = {
                    val forward = targetState.ordinal > initialState.ordinal
                    val distance = if (forward) 60 else -60
                    (slideInHorizontally(tween(220)) { full -> distance } + fadeIn(tween(180)))
                        .togetherWith(
                            slideOutHorizontally(tween(180)) { full -> -distance / 3 } + fadeOut(tween(140))
                        )
                },
                label = "destination"
            ) { current ->
                when (current) {
                    Destination.Today -> TodayScreen(
                        state = state,
                        onStartSession = { book -> needsAccount { sessionBook = book } },
                        onAddBook = { needsAccount { addBookOpen = true } },
                        onOpenLibrary = { viewModel.setTab(1) }
                    )

                    Destination.Library -> LibraryScreen(
                        books = state.snapshot.books,
                        onAddBook = { needsAccount { addBookOpen = true } },
                        onOpenBook = { book -> needsAccount { sessionBook = book } }
                    )

                    Destination.Feed -> FeedScreen(
                        feed = state.feed,
                        onRefresh = { viewModel.refresh() },
                        signedIn = !state.guest,
                        onSignIn = viewModel::openAuth
                    )

                    Destination.Profile -> ProfileScreen(
                        state = state,
                        onCreateRecoveryCode = viewModel::mintRecoveryCode,
                        onSignOut = viewModel::signOut,
                        onRefresh = { viewModel.refresh() },
                        onOpenAuth = viewModel::openAuth,
                        onTestServer = viewModel::probeServer,
                        onServerUrlChange = viewModel::saveServerUrl
                    )
                }
            }
        }

        when {
            state.connection == Connection.Offline -> OfflineRibbon(
                host = state.serverUrl,
                onFix = viewModel::openAuth
            )

            state.guest -> GuestRibbon(onSignIn = viewModel::openAuth)

            state.notice != null || state.error != null -> NoticeRibbon(
                text = state.error ?: state.notice.orEmpty(),
                isError = state.error != null,
                onDismiss = { if (state.error != null) viewModel.dismissError() else viewModel.dismissNotice() }
            )
        }

        IndexTabBar(current = destination, onSelect = { viewModel.setTab(it.ordinal) })
    }

    if (addBookOpen) {
        AddBookDialog(
            results = state.searchResults,
            searching = state.searching,
            onSearch = viewModel::search,
            onPick = { hit: SearchHit -> viewModel.addBook(hit) { addBookOpen = false } },
            onDismiss = { addBookOpen = false }
        )
    }

    sessionBook?.let { book ->
        SessionDialog(
            title = book.title,
            startPage = book.currentPage,
            pageCount = book.pageCount,
            onLog = { start, end, minutes ->
                viewModel.logSession(book, start, end, minutes) { sessionBook = null }
            },
            onDismiss = { sessionBook = null }
        )
    }
}

/** The reader has not signed in yet: say so once, quietly, above the tabs. */
@Composable
private fun GuestRibbon(onSignIn: () -> Unit) {
    val colors = paperInk
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = Space.gutter, vertical = Space.xs)
            .clip(RoundedCornerShape(Radius.control))
            .background(colors.surfaceAlt)
            .padding(horizontal = Space.sm, vertical = 9.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        InkIcon(InkGlyph.Book, size = 16.dp, tint = colors.inkSoft)
        SpacerW(Space.xs)
        Text(
            text = "Looking around. Sign in to keep this shelf.",
            style = BooklitType.small,
            color = colors.inkSoft,
            modifier = Modifier.weight(1f)
        )
        TextAction("Sign in", onSignIn)
    }
}

/** The server cannot be reached: this is the one banner that must be loud. */
@Composable
private fun OfflineRibbon(host: String, onFix: () -> Unit) {
    val colors = paperInk
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = Space.gutter, vertical = Space.xs)
            .clip(RoundedCornerShape(Radius.control))
            .background(colors.danger.copy(alpha = 0.10f))
            .padding(horizontal = Space.sm, vertical = 9.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        InkIcon(InkGlyph.Server, size = 16.dp, tint = colors.danger)
        SpacerW(Space.xs)
        Text(
            text = "No answer from $host. Set your server to sign in.",
            style = BooklitType.small,
            color = colors.danger,
            modifier = Modifier.weight(1f)
        )
        TextAction("Fix", onFix, tone = colors.danger)
    }
}

@Composable
private fun NoticeRibbon(text: String, isError: Boolean, onDismiss: () -> Unit) {
    val colors = paperInk
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = Space.gutter, vertical = Space.xs)
            .clip(RoundedCornerShape(Radius.control))
            .background(if (isError) colors.danger.copy(alpha = 0.10f) else colors.accentSoft)
            .clickable { onDismiss() }
            .padding(horizontal = Space.sm, vertical = 9.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(
            text = text,
            style = BooklitType.small,
            color = if (isError) colors.danger else colors.accentDeep,
            modifier = Modifier.weight(1f)
        )
        SpacerW(Space.xs)
        InkIcon(InkGlyph.Close, size = 12.dp, tint = if (isError) colors.danger else colors.accentDeep)
    }
}

@Composable
private fun IndexTabBar(current: Destination, onSelect: (Destination) -> Unit) {
    val colors = paperInk
    Column {
        InkDivider(color = colors.line)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(colors.paper)
                .navigationBarsPadding()
                .padding(horizontal = Space.xs, vertical = 6.dp)
        ) {
            Destination.entries.forEach { destination ->
                val selected = destination == current
                val weight by animateFloatAsState(if (selected) 1f else 0f, tween(180), label = "tab")
                Column(
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(Radius.control))
                        .background(colors.surfaceAlt.copy(alpha = weight * 0.9f))
                        .clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null
                        ) { onSelect(destination) }
                        .padding(vertical = 7.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center
                ) {
                    InkIcon(
                        glyph = destination.glyph,
                        size = 21.dp,
                        tint = if (selected) colors.accentDeep else colors.inkMute,
                        label = destination.label
                    )
                    SpacerH(3.dp)
                    Text(
                        text = destination.label,
                        style = BooklitType.label.copy(fontSize = 9.5.sp, letterSpacing = 0.6.sp),
                        color = if (selected) colors.accentDeep else colors.inkMute,
                        textAlign = TextAlign.Center
                    )
                }
            }
        }
    }
}

@Composable
fun LoadingScreen() {
    val colors = paperInk
    Box(
        modifier = Modifier.fillMaxSize().background(colors.paper),
        contentAlignment = Alignment.Center
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            OpenBookMark()
            SpacerH(Space.sm)
            SectionLabel("Booklit")
            SpacerH(2.dp)
            Text(
                text = "opening your notebook…",
                style = BooklitType.hand,
                color = colors.inkMute
            )
        }
    }
}
