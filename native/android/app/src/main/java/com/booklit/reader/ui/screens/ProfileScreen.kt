package com.booklit.reader.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import com.booklit.reader.Connection
import com.booklit.reader.UiState
import com.booklit.reader.ui.components.Chip
import com.booklit.reader.ui.components.GhostButton
import com.booklit.reader.ui.components.HandNote
import com.booklit.reader.ui.components.HonestyStamp
import com.booklit.reader.ui.components.InitialSeal
import com.booklit.reader.ui.components.InkDivider
import com.booklit.reader.ui.components.InkField
import com.booklit.reader.ui.components.InkGlyph
import com.booklit.reader.ui.components.InkIcon
import com.booklit.reader.ui.components.LetterpressButton
import com.booklit.reader.ui.components.OpenBookMark
import com.booklit.reader.ui.components.PaperCard
import com.booklit.reader.ui.components.Reveal
import com.booklit.reader.ui.components.SectionLabel
import com.booklit.reader.ui.components.SpacerH
import com.booklit.reader.ui.components.SpacerW
import com.booklit.reader.ui.components.TextAction
import com.booklit.reader.ui.theme.BooklitType
import com.booklit.reader.ui.theme.Radius
import com.booklit.reader.ui.theme.Space
import com.booklit.reader.ui.theme.paperInk

@Composable
fun ProfileScreen(
    state: UiState,
    onCreateRecoveryCode: () -> Unit,
    onSignOut: () -> Unit,
    onRefresh: () -> Unit,
    onOpenAuth: () -> Unit = {},
    onTestServer: () -> Unit = {},
    onServerUrlChange: (String) -> Unit = {},
    onAppearance: (String) -> Unit = {},
    onOpenMore: () -> Unit = {},
    onSaveProfile: (String, String, String, Int) -> Unit = { _, _, _, _ -> },
    onExportArchive: (String) -> Unit = {},
    onRestoreArchive: (String) -> Unit = {},
    onDeleteAccount: () -> Unit = {}
) {
    val colors = paperInk
    val reader = state.reader
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var restoreError by remember { mutableStateOf<String?>(null) }
    // A document picker, not a text field: the archive is a file the reader
    // already has, and this app is not going to ask them to paste JSON.
    val pickArchive = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument()
    ) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        scope.launch {
            val text = withContext(Dispatchers.IO) {
                runCatching {
                    context.contentResolver.openInputStream(uri)?.bufferedReader()?.use { it.readText() }
                }.getOrNull()
            }
            if (text.isNullOrBlank()) {
                restoreError = "That file could not be read. Choose the JSON archive the export wrote."
            } else {
                restoreError = null
                onRestoreArchive(text)
            }
        }
    }
    var deleteTyped by remember { mutableStateOf("") }
    var confirmDelete by remember { mutableStateOf(false) }
    val deleteArmed = deleteTyped.trim().uppercase() == "DELETE"

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = Space.gutter)
            .padding(top = Space.sm, bottom = Space.xxl),
        verticalArrangement = Arrangement.spacedBy(Space.sm)
    ) {
        Reveal {
            Column(Modifier.padding(top = Space.xs, bottom = Space.xs)) {
                SectionLabel("Your page")
                SpacerH(Space.xs)
                if (reader == null) {
                    Text("No account yet", style = BooklitType.display, color = colors.ink)
                    SpacerH(2.dp)
                    HandNote("the shelf starts with one")
                } else {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        InitialSeal(initials = reader.displayName, size = 56.dp)
                        SpacerW(Space.md)
                        Column(Modifier.weight(1f)) {
                            Text(
                                text = reader.displayName,
                                style = BooklitType.title.copy(fontSize = 26.sp),
                                color = colors.ink
                            )
                            Text(
                                text = "@${reader.username}" + if (reader.email.isNotBlank()) " · ${reader.email}" else "",
                                style = BooklitType.small,
                                color = colors.inkMute
                            )
                        }
                    }
                }
            }
        }

        if (reader != null) {
            Reveal(index = 1) {
                var editing by remember(reader.id) { mutableStateOf(false) }
                var name by remember(reader.id) { mutableStateOf(reader.displayName) }
                var bio by remember(reader.id) { mutableStateOf(reader.bio) }
                var visibility by remember(reader.id) { mutableStateOf(reader.visibility) }
                var goal by remember(reader.id) { mutableStateOf(reader.goalTarget.toString()) }

                PaperCard(padding = Space.md) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        SectionLabel("Your page")
                        Box(Modifier.weight(1f))
                        TextAction(
                            label = if (editing) "Close" else "Edit",
                            onClick = { editing = !editing }
                        )
                    }
                    if (!editing) {
                        SpacerH(4.dp)
                        Text(
                            text = if (reader.bio.isBlank()) {
                                "No words about yourself yet. A bio is what another reader sees " +
                                    "before they tether with you."
                            } else {
                                reader.bio
                            },
                            style = BooklitType.prose,
                            color = colors.inkSoft
                        )
                        SpacerH(6.dp)
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Chip(
                                when (reader.visibility) {
                                    "private" -> "Only tethers see me"
                                    "readers" -> "Readers see me"
                                    else -> "Anyone can find me"
                                }
                            )
                            Chip("goal ${reader.goalTarget}/day")
                        }
                    } else {
                        SpacerH(Space.sm)
                        InkField(
                            value = name,
                            onValueChange = { name = it },
                            label = "Your name"
                        )
                        SpacerH(Space.sm)
                        InkField(
                            value = bio,
                            onValueChange = { bio = if (it.length <= 120) it else bio },
                            label = "A few words about you",
                            placeholder = "reads at night, loses bookmarks"
                        )
                        SpacerH(Space.sm)
                        SectionLabel("Who can see your page")
                        SpacerH(4.dp)
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            listOf(
                                "public" to "Anyone",
                                "readers" to "Readers",
                                "private" to "Tethers"
                            ).forEach { (value, label) ->
                                val active = visibility == value
                                Box(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(Radius.chip))
                                        .background(if (active) colors.accentSoft else colors.surfaceAlt)
                                        .clickable { visibility = value }
                                        .padding(horizontal = 12.dp, vertical = 7.dp)
                                ) {
                                    Text(
                                        text = label,
                                        style = BooklitType.small,
                                        color = if (active) colors.ink else colors.inkMute
                                    )
                                }
                            }
                        }
                        SpacerH(Space.sm)
                        InkField(
                            value = goal,
                            onValueChange = { goal = it.filter { ch -> ch.isDigit() } },
                            label = "Daily goal in minutes",
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number)
                        )
                        SpacerH(Space.sm)
                        LetterpressButton(
                            label = "Save my page",
                            onClick = {
                                val target = goal.toIntOrNull()?.coerceIn(1, 2000) ?: reader.goalTarget
                                onSaveProfile(name, bio, visibility, target)
                                editing = false
                            },
                            glyph = InkGlyph.Check
                        )
                        SpacerH(2.dp)
                        HandNote("Saved to your account, on every device.")
                    }
                }
            }
        }

        if (reader == null) {
            Reveal(index = 1) {
                PaperCard(padding = Space.lg) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        OpenBookMark(modifier = Modifier.padding(0.dp))
                        SpacerW(Space.sm)
                        Column {
                            Text("Read first, sign up second", style = BooklitType.heading, color = colors.ink)
                            Text(
                                text = "Everything here is readable without an account.",
                                style = BooklitType.small,
                                color = colors.inkMute
                            )
                        }
                    }
                    SpacerH(Space.md)
                    Text(
                        text = "An account is what keeps a shelf, a streak and your place in a book — on this phone and on the web.",
                        style = BooklitType.prose,
                        color = colors.inkSoft
                    )
                    SpacerH(Space.md)
                    LetterpressButton(label = "Create an account", onClick = onOpenAuth, glyph = InkGlyph.Plus)
                    SpacerH(Space.xs)
                    GhostButton(label = "I already have one", onClick = onOpenAuth, glyph = InkGlyph.Profile)
                }
            }
        } else {
            Reveal(index = 1) {
                Row(horizontalArrangement = Arrangement.spacedBy(Space.xs)) {
                    HonestyStamp(state.snapshot.averageHonesty)
                    Chip("${reader.streakCount}-day streak", accent = reader.streakCount > 0)
                    Chip("${state.snapshot.books.size} books")
                }
            }

            Reveal(index = 2) {
                PaperCard(padding = Space.md) {
                    SectionLabel("Recovery")
                    SpacerH(Space.xs)
                    Text(
                        text = "A recovery code resets your password without email. It is shown once, then only its hash is kept on the server.",
                        style = BooklitType.small,
                        color = colors.inkSoft
                    )
                    SpacerH(Space.sm)
                    GhostButton(label = "Make a new code", onClick = onCreateRecoveryCode, glyph = InkGlyph.Lock)
                }
            }

            Reveal(index = 3) {
                PaperCard(padding = Space.md) {
                    SectionLabel("This account")
                    SpacerH(Space.xs)
                    InfoRow("Books", "${state.snapshot.books.size}")
                    InfoRow("Sessions", "${state.snapshot.sessions.size}")
                    InfoRow("Honesty", "${state.snapshot.averageHonesty}/1000")
                    SpacerH(Space.sm)
                    TextAction("Sync now", onClick = onRefresh, glyph = InkGlyph.Refresh)
                }
            }
        }

        Reveal(index = 4) {
            PaperCard(padding = Space.md) {
                SectionLabel("Appearance")
                SpacerH(4.dp)
                Text(
                    text = "Paper by day, dark stock by night. Follow the phone or pin one.",
                    style = BooklitType.small,
                    color = colors.inkMute
                )
                SpacerH(Space.sm)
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
                                        .background(
                                            if (state.appearance == key) colors.accentSoft else colors.surfaceAlt
                                        )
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
                TextAction("Notes, arena and analytics", onOpenMore, glyph = InkGlyph.Chevron)
            }
        }

        Reveal(index = 4) {
            ServerCard(
                state = state,
                onTest = onTestServer,
                onSave = onServerUrlChange
            )
        }

        if (reader != null) {
            Reveal(index = 4) {
                PaperCard(padding = Space.md) {
                    SectionLabel("Your archive")
                    SpacerH(Space.xs)
                    Text(
                        text = "Everything the database holds about you: books, sessions with the " +
                            "evidence that proved them, aggregates, notes and your page. JSON to keep, " +
                            "CSV to read in a spreadsheet. It is saved to Downloads so you can find it.",
                        style = BooklitType.small,
                        color = colors.inkMute
                    )
                    SpacerH(Space.sm)
                    Row(horizontalArrangement = Arrangement.spacedBy(Space.xs)) {
                        GhostButton(
                            label = "Save JSON",
                            onClick = { onExportArchive("json") },
                            modifier = Modifier.weight(1f)
                        )
                        GhostButton(
                            label = "Save CSV",
                            onClick = { onExportArchive("csv") },
                            modifier = Modifier.weight(1f)
                        )
                    }
                    SpacerH(Space.sm)
                    InkDivider()
                    SpacerH(Space.sm)
                    Text(
                        text = "Restore an archive you saved before: books, sessions with their " +
                            "evidence, notes and the pages you scanned are merged back into this " +
                            "account. Rows already here are replaced by their ids; nothing else is touched.",
                        style = BooklitType.small,
                        color = colors.inkMute
                    )
                    SpacerH(Space.sm)
                    GhostButton(
                        label = "Restore from archive…",
                        onClick = {
                            // application/json is what the export writes; some pickers
                            // label it octet-stream, so accept both.
                            pickArchive.launch(arrayOf("application/json", "text/plain", "*/*"))
                        }
                    )
                    restoreError?.let { message ->
                        SpacerH(Space.xs)
                        Text(text = message, style = BooklitType.small, color = colors.danger)
                    }
                }
            }

            Reveal(index = 5) {
                PaperCard(padding = Space.md) {
                    SectionLabel("Account")
                    SpacerH(Space.xs)
                    Text(
                        text = "Signing out never deletes anything: books, sessions and sparks stay on your account.",
                        style = BooklitType.small,
                        color = colors.inkMute
                    )
                    SpacerH(Space.sm)
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(Radius.control))
                            .border(1.dp, colors.danger.copy(alpha = 0.4f), RoundedCornerShape(Radius.control))
                            .clickable(onClick = onSignOut)
                            .padding(vertical = 13.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Text("Sign out", style = BooklitType.button, color = colors.danger)
                    }
                    SpacerH(Space.md)
                    InkDivider()
                    SpacerH(Space.sm)
                    SectionLabel("Delete the account")
                    SpacerH(Space.xs)
                    Text(
                        text = "Tears out the page: every book, session, note, tether, spark, duel and " +
                            "challenge entry. Save your archive first. Type DELETE to arm the button.",
                        style = BooklitType.small,
                        color = colors.inkMute
                    )
                    SpacerH(Space.sm)
                    InkField(
                        value = deleteTyped,
                        onValueChange = { deleteTyped = it },
                        label = "Type DELETE",
                        placeholder = "DELETE"
                    )
                    SpacerH(Space.sm)
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(Radius.control))
                            .border(
                                1.dp,
                                if (deleteArmed) colors.danger else colors.line,
                                RoundedCornerShape(Radius.control)
                            )
                            .clickable(enabled = deleteArmed) { confirmDelete = true }
                            .padding(vertical = 13.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            text = if (deleteArmed) "Tear out this page" else "Locked",
                            style = BooklitType.button,
                            color = if (deleteArmed) colors.danger else colors.inkMute
                        )
                    }
                }
            }
        }

        Reveal(index = 6) {
            Column {
                InkDivider()
                SpacerH(Space.sm)
                Text(
                    text = "Booklit · paper, ink, spruce · native Android, no embedded browser",
                    style = BooklitType.small,
                    color = colors.inkMute
                )
            }
        }
    }

    if (confirmDelete) {
        Dialog(onDismissRequest = { confirmDelete = false }) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(Radius.sheet))
                    .background(colors.surface)
                    .border(1.dp, colors.line, RoundedCornerShape(Radius.sheet))
                    .padding(Space.lg)
            ) {
                SectionLabel("This cannot be undone")
                SpacerH(Space.xs)
                Text("Delete the account?", style = BooklitType.heading, color = colors.ink)
                SpacerH(4.dp)
                Text(
                    text = "Your shelf, sessions, notes, sparks and challenge entries go with it. " +
                        "If you want a copy, close this and save your archive first.",
                    style = BooklitType.small,
                    color = colors.inkMute
                )
                SpacerH(Space.md)
                Row(horizontalArrangement = Arrangement.spacedBy(Space.xs)) {
                    GhostButton(
                        label = "Keep it",
                        onClick = {
                            confirmDelete = false
                            deleteTyped = ""
                        },
                        modifier = Modifier.weight(1f)
                    )
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .height(50.dp)
                            .clip(RoundedCornerShape(Radius.control))
                            .background(colors.danger)
                            .clickable {
                                confirmDelete = false
                                onDeleteAccount()
                            },
                        contentAlignment = Alignment.Center
                    ) {
                        Text("Delete", style = BooklitType.button, color = colors.surface)
                    }
                }
            }
        }
    }
}

/**
 * The server address is not an advanced setting: a build is useless until it
 * points at a live Booklit, so it lives here with a visible status line.
 */
@Composable
private fun ServerCard(
    state: UiState,
    onTest: () -> Unit,
    onSave: (String) -> Unit
) {
    val colors = paperInk
    var open by remember { mutableStateOf(state.connection == Connection.Offline) }
    var value by remember { mutableStateOf(state.serverUrl) }

    val statusColor = when (state.connection) {
        Connection.Online -> colors.accentDeep
        Connection.Offline -> colors.danger
        Connection.Unknown -> colors.inkMute
    }
    val status = when {
        state.testingServer -> "checking…"
        state.connection == Connection.Online -> "server answered"
        state.connection == Connection.Offline -> "no answer"
        else -> "not checked"
    }

    PaperCard(padding = Space.md) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            InkIcon(InkGlyph.Server, size = 17.dp, tint = colors.inkSoft)
            SpacerW(Space.xs)
            Column(Modifier.weight(1f)) {
                SectionLabel("Server")
                Text(
                    text = state.serverUrl.removePrefix("https://").removePrefix("http://"),
                    style = BooklitType.body,
                    color = colors.ink,
                    maxLines = 1
                )
            }
            Text(status, style = BooklitType.small, color = statusColor)
        }
        SpacerH(Space.xs)
        Row(verticalAlignment = Alignment.CenterVertically) {
            TextAction(
                label = if (open) "Close" else "Change address",
                onClick = { open = !open },
                glyph = if (open) InkGlyph.Close else InkGlyph.Chevron
            )
            SpacerW(Space.xs)
            TextAction("Test", onClick = onTest, glyph = InkGlyph.Refresh)
        }
        if (open) {
            SpacerH(Space.sm)
            InkField(
                value = value,
                onValueChange = { value = it },
                label = "Booklit address",
                placeholder = "https://your-booklit.example",
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri)
            )
            SpacerH(Space.xs)
            GhostButton(label = "Use this server", onClick = { onSave(value) }, glyph = InkGlyph.Check)
        }
    }
}

@Composable
private fun InfoRow(label: String, value: String) {
    val colors = paperInk
    Row(modifier = Modifier.fillMaxWidth().padding(vertical = 2.dp)) {
        Text(text = label, style = BooklitType.small, color = colors.inkMute, modifier = Modifier.weight(1f))
        Text(text = value, style = BooklitType.small, color = colors.ink)
    }
}

@Composable
fun RecoveryCodeDialog(code: String, onDismiss: () -> Unit = {}) {
    val colors = paperInk
    val clipboard = LocalClipboardManager.current
    Dialog(onDismissRequest = onDismiss) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(Radius.sheet))
                .background(colors.surface)
                .border(1.dp, colors.line, RoundedCornerShape(Radius.sheet))
                .padding(Space.lg)
        ) {
            SectionLabel("Shown once")
            SpacerH(Space.xs)
            Text("Your recovery code", style = BooklitType.heading, color = colors.ink)
            SpacerH(4.dp)
            Text(
                text = "Write it on paper, not in a screenshot. Without it, a forgotten password needs an admin reset.",
                style = BooklitType.small,
                color = colors.inkMute
            )
            SpacerH(Space.md)
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(Radius.control))
                    .border(1.dp, colors.accent.copy(alpha = 0.35f), RoundedCornerShape(Radius.control))
                    .background(colors.accentSoft)
                    .padding(vertical = Space.md),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Text(
                    text = code,
                    style = BooklitType.body.copy(
                        fontSize = 16.sp,
                        letterSpacing = 1.4.sp,
                        fontWeight = androidx.compose.ui.text.font.FontWeight.SemiBold
                    ),
                    color = colors.accentDeep
                )
            }
            SpacerH(Space.md)
            LetterpressButton(
                label = "Copy code",
                onClick = { clipboard.setText(AnnotatedString(code)) },
                glyph = InkGlyph.Check
            )
            SpacerH(Space.xs)
            GhostButton(label = "I saved it", onClick = onDismiss)
        }
    }
}
