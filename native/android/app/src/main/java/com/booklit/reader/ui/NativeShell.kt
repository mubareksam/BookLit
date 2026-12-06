package com.booklit.reader.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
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
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.booklit.reader.BooklitViewModel
import com.booklit.reader.UiState
import com.booklit.reader.data.Book
import com.booklit.reader.data.SearchHit
import com.booklit.reader.ui.components.SectionLabel
import com.booklit.reader.ui.screens.AddBookDialog
import com.booklit.reader.ui.screens.AuthScreen
import com.booklit.reader.ui.screens.FeedScreen
import com.booklit.reader.ui.screens.LibraryScreen
import com.booklit.reader.ui.screens.ProfileScreen
import com.booklit.reader.ui.screens.RecoveryCodeDialog
import com.booklit.reader.ui.screens.SessionDialog
import com.booklit.reader.ui.screens.TodayScreen
import com.booklit.reader.ui.theme.paperInk

/**
 * Four destinations, thumb-anchored. Paper tabs, drawn with strokes instead of
 * an icon pack so the marks belong to the same hand as everything else.
 */
private enum class Destination(val label: String) {
    Today("Today"), Library("Library"), Feed("Feed"), Profile("Profile")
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
            onServerUrlChange = viewModel::setServerUrl,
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
        // Paper banner: the day's page header lives inside each screen, not here.
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            when (destination) {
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

                Destination.Feed -> FeedScreen(feed = state.feed, onRefresh = { viewModel.refresh() })

                Destination.Profile -> ProfileScreen(
                    state = state,
                    onCreateRecoveryCode = viewModel::mintRecoveryCode,
                    onSignOut = viewModel::signOut,
                    onRefresh = { viewModel.refresh() },
                    onOpenAuth = viewModel::openAuth
                )
            }
        }

        if (state.guest) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 6.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(colors.surfaceAlt)
                    .padding(horizontal = 12.dp, vertical = 9.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "Looking around. Sign in to save your shelf.",
                    color = colors.inkSoft,
                    fontSize = 11.sp,
                    modifier = Modifier.weight(1f)
                )
                Text(
                    text = "Sign in",
                    color = colors.accentDeep,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier
                        .clip(RoundedCornerShape(8.dp))
                        .clickable { viewModel.openAuth() }
                        .padding(horizontal = 8.dp, vertical = 4.dp)
                )
            }
        }

        if (state.notice != null || state.error != null) {
            val isError = state.error != null
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 6.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(if (isError) colors.danger.copy(alpha = 0.12f) else colors.accentSoft)
                    .clickable {
                        if (isError) viewModel.dismissError() else viewModel.dismissNotice()
                    }
                    .padding(horizontal = 12.dp, vertical = 9.dp)
            ) {
                Text(
                    text = state.error ?: state.notice.orEmpty(),
                    color = if (isError) colors.danger else colors.accentDeep,
                    fontSize = 11.sp
                )
            }
        }

        IndexTabBar(
            current = destination,
            onSelect = { viewModel.setTab(it.ordinal) }
        )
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

@Composable
private fun IndexTabBar(current: Destination, onSelect: (Destination) -> Unit) {
    val colors = paperInk
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .background(colors.surface)
            .navigationBarsPadding()
            .padding(horizontal = 8.dp, vertical = 6.dp)
    ) {
        Destination.entries.forEach { destination ->
            val active = destination == current
            Column(
                modifier = Modifier
                    .weight(1f)
                    .clip(RoundedCornerShape(12.dp))
                    .background(if (active) colors.paper else Color.Transparent)
                    .clickable(
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null
                    ) { onSelect(destination) }
                    .padding(vertical = 7.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                TabMark(destination, tint = if (active) colors.accent else colors.inkMute)
                Text(
                    text = destination.label,
                    color = if (active) colors.accent else colors.inkMute,
                    fontSize = 10.sp,
                    fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium
                )
            }
        }
    }
}

@Composable
private fun TabMark(destination: Destination, tint: Color) {
    Canvas(Modifier.size(20.dp)) {
        val w = size.width
        val h = size.height
        when (destination) {
            Destination.Today -> {
                val open = Path().apply {
                    moveTo(w * 0.5f, h * 0.42f)
                    lineTo(w * 0.08f, h * 0.5f)
                    lineTo(w * 0.08f, h * 0.82f)
                    lineTo(w * 0.5f, h * 0.74f)
                    lineTo(w * 0.92f, h * 0.82f)
                    lineTo(w * 0.92f, h * 0.5f)
                    close()
                }
                drawPath(open, tint, style = Stroke(width = 1.8f))
            }

            Destination.Library -> {
                repeat(3) { index ->
                    val y = h * (0.28f + index * 0.22f)
                    drawLine(tint, Offset(w * 0.14f, y), Offset(w * 0.82f, y), strokeWidth = 2f)
                }
                drawLine(tint, Offset(w * 0.14f, h * 0.72f), Offset(w * 0.14f, h * 0.28f), strokeWidth = 2f)
            }

            Destination.Feed -> {
                drawCircle(tint, radius = w * 0.16f, center = Offset(w * 0.3f, h * 0.38f), style = Stroke(1.8f))
                drawCircle(tint, radius = w * 0.16f, center = Offset(w * 0.7f, h * 0.44f), style = Stroke(1.8f))
                drawLine(tint, Offset(w * 0.12f, h * 0.8f), Offset(w * 0.48f, h * 0.8f), strokeWidth = 2f)
            }

            Destination.Profile -> {
                drawCircle(tint, radius = w * 0.17f, center = Offset(w * 0.5f, h * 0.34f), style = Stroke(1.8f))
                drawArc(
                    color = tint,
                    startAngle = 180f,
                    sweepAngle = 180f,
                    useCenter = false,
                    topLeft = Offset(w * 0.22f, h * 0.5f),
                    size = androidx.compose.ui.geometry.Size(w * 0.56f, h * 0.42f),
                    style = Stroke(1.8f)
                )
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
            SectionLabel("Booklit")
            Text(
                text = "opening your notebook…",
                color = colors.inkMute,
                fontSize = 12.sp
            )
        }
    }
}
