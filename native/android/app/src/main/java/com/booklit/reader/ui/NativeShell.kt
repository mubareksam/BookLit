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
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.booklit.reader.BooklitViewModel
import com.booklit.reader.Connection
import com.booklit.reader.UiState
import com.booklit.reader.data.Book
import com.booklit.reader.data.SearchHit
import com.booklit.reader.ui.components.Chip
import com.booklit.reader.ui.components.InkDivider
import com.booklit.reader.ui.components.InkGlyph
import com.booklit.reader.ui.components.InkIcon
import com.booklit.reader.ui.components.InkIconButton
import com.booklit.reader.ui.components.OpenBookMark
import com.booklit.reader.ui.components.SectionLabel
import com.booklit.reader.ui.components.SpacerH
import com.booklit.reader.ui.components.SpacerW
import com.booklit.reader.ui.components.TextAction
import com.booklit.reader.ui.screens.AddBookDialog
import com.booklit.reader.ui.screens.AnalyticsScreen
import com.booklit.reader.ui.screens.ArenaScreen
import com.booklit.reader.ui.screens.AuthScreen
import com.booklit.reader.ui.screens.BookSheet
import com.booklit.reader.ui.screens.DiscoverScreen
import com.booklit.reader.ui.screens.FeedScreen
import com.booklit.reader.ui.screens.LibraryScreen
import com.booklit.reader.ui.screens.NotesScreen
import com.booklit.reader.ui.screens.ProfileScreen
import com.booklit.reader.ui.screens.ReaderProfileSheet
import com.booklit.reader.ui.screens.RecoveryCodeDialog
import com.booklit.reader.ui.screens.SessionFlowSheet
import com.booklit.reader.ui.screens.TbrScreen
import com.booklit.reader.ui.screens.TodayScreen
import com.booklit.reader.ui.screens.VerdictSheet
import com.booklit.reader.ui.theme.BooklitType
import com.booklit.reader.ui.theme.Radius
import com.booklit.reader.ui.theme.Space
import com.booklit.reader.ui.theme.paperInk

/**
 * Seven destinations, five on the bar.
 *
 * Today, the pile, the library, the feed and your own page are one tap away; the
 * margin, the arena and analytics live behind the overflow card, the way they do
 * on the website. Every screen is a real screen — not a browser view.
 */
private enum class Destination(val label: String, val glyph: InkGlyph) {
    Today("Today", InkGlyph.Today),
    Pile("Pile", InkGlyph.Library),
    Library("Library", InkGlyph.Book),
    Feed("Feed", InkGlyph.Feed),
    Profile("You", InkGlyph.Profile),
    Notes("Notes", InkGlyph.Plus),
    Arena("Arena", InkGlyph.Flame),
    Analytics("Analytics", InkGlyph.Clock),
    Discover("Discover", InkGlyph.Search)
}

/** The five that sit on the index strip. */
private val TABS = listOf(
    Destination.Today,
    Destination.Pile,
    Destination.Library,
    Destination.Feed,
    Destination.Profile
)

private val OVERFLOW = listOf(
    Destination.Notes,
    Destination.Arena,
    Destination.Discover,
    Destination.Analytics
)

@Composable
fun NativeShell(viewModel: BooklitViewModel, state: UiState) {
    val colors = paperInk
    var addBookOpen by remember { mutableStateOf(false) }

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
        FolioMasthead(destination = destination)
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            AnimatedContent(
                targetState = destination,
                transitionSpec = {
                    val forward = targetState.ordinal > initialState.ordinal
                    val distance = if (forward) 60 else -60
                    (slideInHorizontally(tween(220)) { distance } + fadeIn(tween(180)))
                        .togetherWith(
                            slideOutHorizontally(tween(180)) { -distance / 3 } + fadeOut(tween(140))
                        )
                },
                label = "destination"
            ) { current ->
                when (current) {
                    Destination.Today -> TodayScreen(
                        state = state,
                        onStartSession = { book -> needsAccount { viewModel.beginSession(book) } },
                        onAddBook = { needsAccount { addBookOpen = true } },
                        onOpenLibrary = { viewModel.setTab(Destination.Library.ordinal) },
                        onOpenMore = { viewModel.setMoreOpen(true) }
                    )

                    Destination.Pile -> TbrScreen(
                        items = state.snapshot.tbr,
                        books = state.snapshot.books,
                        onStart = { book -> needsAccount { viewModel.beginSession(book) } },
                        onAddBook = { needsAccount { addBookOpen = true } }
                    )

                    Destination.Library -> LibraryScreen(
                        books = state.snapshot.books,
                        onAddBook = { needsAccount { addBookOpen = true } },
                        onOpenBook = { book -> needsAccount { viewModel.openBook(book) } }
                    )

                    Destination.Feed -> FeedScreen(
                        feed = state.feed,
                        signedIn = !state.guest,
                        refreshing = state.busy,
                        onRefresh = viewModel::refresh,
                        onSpark = viewModel::spark,
                        onOpenReader = viewModel::openProfile,
                        onSignIn = viewModel::openAuth
                    )

                    Destination.Notes -> NotesScreen(
                        notes = state.notes,
                        books = state.snapshot.books,
                        signedIn = !state.guest,
                        onSave = viewModel::saveNote,
                        onMoveNote = viewModel::moveNote,
                        onDelete = viewModel::deleteNote,
                        onSignIn = viewModel::openAuth
                    )

                    Destination.Arena -> ArenaScreen(
                        challenges = state.challenges,
                        duels = state.duels,
                        onAnswerDuel = viewModel::answerDuel,
                        signedIn = !state.guest,
                        onJoin = viewModel::joinChallenge,
                        onSignIn = viewModel::openAuth,
                        onRefresh = viewModel::refresh
                    )

                    Destination.Discover -> {
                        // The shortlist is fetched when the page is opened, and kept
                        // until the reader asks for another one.
                        LaunchedEffect(destination) { viewModel.loadDiscover() }
                        DiscoverScreen(
                            discovery = state.discovery,
                            loading = state.discoveryLoading,
                            busy = state.busy,
                            signedIn = !state.guest,
                            onRefresh = { viewModel.loadDiscover(force = true) },
                            onOpenReader = viewModel::openProfile,
                            onShelve = { book -> viewModel.addDiscoveredBook(book) },
                            onSignIn = viewModel::openAuth
                        )
                    }

                    Destination.Analytics -> AnalyticsScreen(
                        books = state.snapshot.books,
                        sessions = state.snapshot.sessions
                    )

                    Destination.Profile -> ProfileScreen(
                        state = state,
                        onCreateRecoveryCode = viewModel::mintRecoveryCode,
                        onSignOut = viewModel::signOut,
                        onRefresh = viewModel::refresh,
                        onOpenAuth = viewModel::openAuth,
                        onTestServer = viewModel::probeServer,
                        onServerUrlChange = viewModel::saveServerUrl,
                        onAppearance = viewModel::setAppearance,
                        onOpenMore = { viewModel.setMoreOpen(true) },
                        onSaveProfile = viewModel::saveProfile,
                        onExportArchive = viewModel::exportArchive,
                        onRestoreArchive = viewModel::restoreArchive,
                        onDeleteAccount = viewModel::deleteAccount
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

    // The session is a sheet over the shelf, so the clock keeps its place.
    state.session?.let { live ->
        SheetScaffold(onDismiss = viewModel::cancelSession) {
            SessionFlowSheet(
                session = live,
                onStartPage = { value ->
                    value.filter { it.isDigit() }.toIntOrNull()?.let { page ->
                        viewModel.updateSession { it.copy(startPage = page) }
                    }
                },
                onStartLine = { text -> viewModel.updateSession { it.copy(startLine = text) } },
                onEndPage = { text ->
                    viewModel.updateSession { it.copy(endPage = text.filter { ch -> ch.isDigit() }) }
                },
                onEndLine = { text -> viewModel.updateSession { it.copy(endLine = text) } },
                onStartScan = viewModel::recordStartScan,
                onEndScan = viewModel::recordEndScan,
                onRequestChallenge = viewModel::requestChallenge,
                onChallengeScan = viewModel::answerChallenge,
                onStartClock = viewModel::startClock,
                onPause = viewModel::pauseClock,
                onResume = viewModel::startClock,
                onFinishReading = viewModel::finishReading,
                onSubmit = viewModel::submitSession,
                onCancel = viewModel::cancelSession,
                onMedium = viewModel::setMedium,
                onTurnPage = viewModel::turnPage,
                onAnchorDraft = viewModel::updateAnchorDraft,
                onSaveAnchor = viewModel::saveAnchor,
                onForeground = viewModel::setAppForeground,
                onCheckChoice = viewModel::chooseComprehension,
                onVoice = viewModel::submitVoiceCheck
            )
        }
    }

    // One book, and what can be done with it. Every action is a server write.
    state.bookSheet?.let { book ->
        SheetScaffold(onDismiss = viewModel::closeBook) {
            BookSheet(
                book = book,
                busy = state.busy,
                onStartReading = {
                    viewModel.closeBook()
                    viewModel.beginSession(book)
                },
                onStatus = { status -> viewModel.setBookStatus(book, status) },
                onPage = { page -> viewModel.updateBookPage(book, page) },
                onRemove = { viewModel.removeBook(book) },
                onClose = viewModel::closeBook
            )
        }
    }

    state.verdict?.let { verdict ->
        SheetScaffold(onDismiss = viewModel::dismissVerdict) {
            VerdictSheet(verdict = verdict, onDismiss = viewModel::dismissVerdict)
        }
    }

    state.profile?.let { profile ->
        SheetScaffold(onDismiss = viewModel::closeProfile) {
            ReaderProfileSheet(
                profile = profile,
                loading = state.profileLoading,
                onClose = viewModel::closeProfile,
                onToggleTether = viewModel::toggleTether
            )
        }
    }

    if (state.moreOpen) {
        MoreSheet(
            state = state,
            onDismiss = { viewModel.setMoreOpen(false) },
            onGo = { destination ->
                viewModel.setMoreOpen(false)
                viewModel.setTab(destination.ordinal)
            },
            onAppearance = viewModel::setAppearance,
            onSignIn = {
                viewModel.setMoreOpen(false)
                viewModel.openAuth()
            }
        )
    }
}

/** A bottom sheet with the desk showing behind it. */
@Composable
private fun SheetScaffold(onDismiss: () -> Unit, content: @Composable () -> Unit) {
    val colors = paperInk
    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false)
    ) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(Color.Black.copy(alpha = 0.45f)),
            contentAlignment = Alignment.BottomCenter
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 720.dp)
                    .background(colors.paper, RoundedCornerShape(topStart = Radius.sheet, topEnd = Radius.sheet))
            ) {
                content()
            }
        }
    }
}

/** The overflow card: everything that is real but does not belong on the bar. */
@Composable
private fun MoreSheet(
    state: UiState,
    onDismiss: () -> Unit,
    onGo: (Destination) -> Unit,
    onAppearance: (String) -> Unit,
    onSignIn: () -> Unit
) {
    val colors = paperInk

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false)
    ) {
        Box(
            modifier = Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.45f)),
            contentAlignment = Alignment.BottomCenter
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 680.dp)
                    .clip(RoundedCornerShape(topStart = Radius.sheet, topEnd = Radius.sheet))
                    .background(colors.paper)
                    .verticalScroll(rememberScrollState())
                    .padding(Space.gutter)
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    SectionLabel("More pages")
                    Box(Modifier.weight(1f))
                    InkIconButton(glyph = InkGlyph.Close, label = "Close", onClick = onDismiss)
                }
                SpacerH(Space.xs)

                OVERFLOW.forEach { destination ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(Radius.control))
                            .background(
                                if (state.tab == destination.ordinal) colors.accentSoft else Color.Transparent
                            )
                            .clickable { onGo(destination) }
                            .padding(horizontal = Space.sm, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        InkIcon(
                            glyph = destination.glyph,
                            size = 18.dp,
                            tint = if (state.tab == destination.ordinal) colors.accentDeep else colors.inkSoft
                        )
                        SpacerW(Space.sm)
                        Text(
                            text = destination.label,
                            style = BooklitType.body,
                            color = colors.ink,
                            modifier = Modifier.weight(1f),
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        InkIcon(InkGlyph.Chevron, size = 14.dp, tint = colors.inkMute)
                    }
                }

                SpacerH(Space.sm)
                InkDivider()
                SpacerH(Space.sm)
                SectionLabel("Appearance")
                SpacerH(6.dp)
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf(
                        listOf("system" to "System", "light" to "Paper", "dark" to "Dark"),
                        listOf("sepia" to "Eye-care", "eink" to "E-Ink")
                    ).forEach { row ->
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            row.forEach { (key, label) ->
                                Box(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(Radius.chip))
                                        .background(if (state.appearance == key) colors.accentSoft else colors.surfaceAlt)
                                        .clickable { onAppearance(key) }
                                        .padding(horizontal = Space.sm, vertical = 8.dp)
                                ) {
                                    Text(
                                        text = label,
                                        style = BooklitType.small,
                                        color = if (state.appearance == key) colors.accentDeep else colors.inkSoft
                                    )
                                }
                            }
                        }
                    }
                }

                SpacerH(Space.sm)
                if (state.guest) {
                    TextAction("Sign in / create account", onSignIn, glyph = InkGlyph.Lock)
                } else {
                    Text(
                        text = "Syncing to ${state.serverUrl.removePrefix("https://")}",
                        style = BooklitType.small,
                        color = colors.inkMute
                    )
                }
                SpacerH(Space.lg)
            }
        }
    }
}

/**
 * The running head of the app: "Booklit · Folio" over the page you are on, then
 * two rules a hairline apart — the same masthead device the website prints under
 * its header, so the phone and the browser read as the same edition.
 */
@Composable
private fun FolioMasthead(destination: Destination) {
    val colors = paperInk
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = Space.gutter)
            .padding(top = Space.xs, bottom = Space.xs)
    ) {
        Text(
            text = "BOOKLIT · FOLIO",
            style = BooklitType.label.copy(fontSize = 9.sp, letterSpacing = 2.sp),
            color = colors.brass
        )
        SpacerH(2.dp)
        Text(
            text = destination.label,
            style = BooklitType.heading,
            color = colors.ink
        )
        SpacerH(6.dp)
        Box(
            Modifier
                .fillMaxWidth()
                .height(1.dp)
                .background(colors.lineStrong)
        )
        SpacerH(3.dp)
        Box(
            Modifier
                .fillMaxWidth()
                .height(1.dp)
                .background(colors.line)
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
            text = "No answer from $host. Check your connection.",
            style = BooklitType.small,
            color = colors.danger,
            modifier = Modifier.weight(1f)
        )
        TextAction("Retry", onFix, tone = colors.danger)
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
    // A floating dock, not a bar welded to the edge of the screen: the same
    // gesture as the website's, on a plate that hovers over the page.
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .background(colors.paper)
            .navigationBarsPadding()
            .padding(horizontal = Space.sm, vertical = Space.xs)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .shadow(14.dp, RoundedCornerShape(Radius.plate))
                .clip(RoundedCornerShape(Radius.plate))
                .background(colors.surface)
                .border(1.dp, colors.line, RoundedCornerShape(Radius.plate))
                .padding(horizontal = 4.dp, vertical = 5.dp)
        ) {
            TABS.forEach { destination ->
                val selected = destination == current
                val weight by animateFloatAsState(if (selected) 1f else 0f, tween(180), label = "tab")
                Column(
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(Radius.control))
                        .background(colors.accentSoft.copy(alpha = weight * 0.85f))
                        .clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null
                        ) { onSelect(destination) }
                        .padding(vertical = 6.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center
                ) {
                    InkIcon(
                        glyph = destination.glyph,
                        size = 19.dp,
                        tint = if (selected) colors.accentDeep else colors.inkMute,
                        label = destination.label
                    )
                    SpacerH(2.dp)
                    Text(
                        text = destination.label,
                        style = BooklitType.label.copy(fontSize = 9.sp, letterSpacing = 0.4.sp),
                        color = if (selected) colors.accentDeep else colors.inkMute,
                        textAlign = TextAlign.Center,
                        maxLines = 1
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
