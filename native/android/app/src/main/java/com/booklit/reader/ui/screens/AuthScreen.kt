package com.booklit.reader.ui.screens

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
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
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.booklit.reader.Connection
import com.booklit.reader.UiState
import com.booklit.reader.ui.components.GhostButton
import com.booklit.reader.ui.components.HandNote
import com.booklit.reader.ui.components.InkField
import com.booklit.reader.ui.components.InkGlyph
import com.booklit.reader.ui.components.InkIcon
import com.booklit.reader.ui.components.LetterpressButton
import com.booklit.reader.ui.components.OpenBookMark
import com.booklit.reader.ui.components.PaperCard
import com.booklit.reader.ui.components.SectionLabel
import com.booklit.reader.ui.components.SpacerH
import com.booklit.reader.ui.components.SpacerW
import com.booklit.reader.ui.components.TextAction
import com.booklit.reader.ui.theme.BooklitType
import com.booklit.reader.ui.theme.Radius
import com.booklit.reader.ui.theme.Space
import com.booklit.reader.ui.theme.paperInk

private enum class Mode { SignIn, Create, Recover }

@Composable
fun AuthScreen(
    state: UiState,
    onSignIn: (String, String) -> Unit,
    onRegister: (String, String, String, String) -> Unit,
    onRecover: (String, String, String) -> Unit,
    onServerUrlChange: (String) -> Unit,
    onTestServer: () -> Unit = {},
    /** Supplied when the sheet is opened over a guest shelf rather than at launch. */
    onClose: (() -> Unit)? = null
) {
    val colors = paperInk
    var mode by remember { mutableStateOf(Mode.SignIn) }
    var serverOpen by remember { mutableStateOf(state.connection == Connection.Offline) }
    var serverUrl by remember { mutableStateOf(state.serverUrl) }

    var identifier by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var username by remember { mutableStateOf("") }
    var displayName by remember { mutableStateOf("") }
    var code by remember { mutableStateOf("") }
    var localError by remember { mutableStateOf<String?>(null) }

    fun submit() {
        localError = null
        when (mode) {
            Mode.SignIn -> {
                if (identifier.isBlank() || password.isBlank()) {
                    localError = "Enter your email or @username, and your password."
                    return
                }
                onSignIn(identifier, password)
            }

            Mode.Create -> {
                if (email.isBlank() || username.isBlank() || password.isBlank()) {
                    localError = "Email, username and password are all needed."
                    return
                }
                if (password.length < 8) {
                    localError = "Use at least 8 characters for the password."
                    return
                }
                onRegister(email, username, displayName.ifBlank { username }, password)
            }

            Mode.Recover -> {
                if (email.isBlank() || code.isBlank() || password.length < 8) {
                    localError = "Email, recovery code, and a new password of 8+ characters."
                    return
                }
                onRecover(email, code, password)
            }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.paper)
            .statusBarsPadding()
            .verticalScroll(rememberScrollState())
            .imePadding()
            .padding(horizontal = Space.gutter)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(top = Space.sm),
            verticalAlignment = Alignment.CenterVertically
        ) {
            OpenBookMark()
            SpacerW(Space.sm)
            Column(Modifier.weight(1f)) {
                Text("BOOKLIT", style = BooklitType.label, color = colors.inkMute)
                HandNote("read for real")
            }
            if (onClose != null) {
                TextAction(label = "Not now", onClick = onClose, glyph = InkGlyph.Close, tone = colors.inkMute)
            }
        }

        SpacerH(Space.xxl)
        Text(
            text = if (mode == Mode.Create) "Start a shelf\nworth keeping." else "Read for real.\nProve it.",
            style = BooklitType.title,
            color = colors.ink
        )
        SpacerH(Space.xs)
        Text(
            text = when (mode) {
                Mode.Create -> "One account holds your shelf, your streak and your place in every book — on this phone and on the web."
                Mode.SignIn -> "Pages are logged with proof: a live page scan, or an honest label that says otherwise."
                Mode.Recover -> "A recovery code is the way back in without email. It was shown once, when you made the account."
            },
            style = BooklitType.prose,
            color = colors.inkSoft
        )

        SpacerH(Space.xl)
        ModeTabs(mode = mode, onSelect = { mode = it; localError = null; if (it != Mode.Recover) password = "" })
        SpacerH(Space.lg)

        when (mode) {
            Mode.SignIn -> {
                InkField(
                    value = identifier,
                    onValueChange = { identifier = it },
                    label = "Email or @username",
                    placeholder = "you@example.com",
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email)
                )
                SpacerH(Space.md)
                InkField(
                    value = password,
                    onValueChange = { password = it },
                    label = "Password",
                    placeholder = "••••••••",
                    isPassword = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password)
                )
            }

            Mode.Create -> {
                InkField(
                    value = email,
                    onValueChange = { email = it },
                    label = "Email",
                    placeholder = "you@example.com",
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email)
                )
                SpacerH(Space.md)
                Row(horizontalArrangement = Arrangement.spacedBy(Space.sm)) {
                    InkField(
                        value = username,
                        onValueChange = { username = it.filter { c -> c.isLetterOrDigit() || c == '_' } },
                        label = "@username",
                        placeholder = "meron_r",
                        modifier = Modifier.weight(1f)
                    )
                    InkField(
                        value = displayName,
                        onValueChange = { displayName = it },
                        label = "Name",
                        placeholder = "Meron",
                        modifier = Modifier.weight(1f)
                    )
                }
                SpacerH(Space.md)
                InkField(
                    value = password,
                    onValueChange = { password = it },
                    label = "Password",
                    placeholder = "at least 8 characters",
                    isPassword = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password)
                )
            }

            Mode.Recover -> {
                InkField(
                    value = email,
                    onValueChange = { email = it },
                    label = "Email on the account",
                    placeholder = "you@example.com",
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email)
                )
                SpacerH(Space.md)
                InkField(
                    value = code,
                    onValueChange = { code = it.uppercase() },
                    label = "Recovery code",
                    placeholder = "BLIT-XXXXX-XXXXX-XXXXX"
                )
                SpacerH(Space.md)
                InkField(
                    value = password,
                    onValueChange = { password = it },
                    label = "New password",
                    placeholder = "at least 8 characters",
                    isPassword = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password)
                )
            }
        }

        val message = localError ?: state.error
        AnimatedVisibility(
            visible = message != null,
            enter = fadeIn() + expandVertically(),
            exit = fadeOut() + shrinkVertically()
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = Space.md)
                    .clip(RoundedCornerShape(Radius.control))
                    .background(colors.danger.copy(alpha = 0.10f))
                    .padding(horizontal = Space.sm, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                InkIcon(InkGlyph.Close, size = 14.dp, tint = colors.danger)
                SpacerW(Space.xs)
                Text(
                    text = message.orEmpty(),
                    style = BooklitType.small,
                    color = colors.danger,
                    modifier = Modifier.weight(1f)
                )
            }
        }

        SpacerH(Space.lg)
        LetterpressButton(
            label = when (mode) {
                Mode.SignIn -> "Sign in"
                Mode.Create -> "Create my account"
                Mode.Recover -> "Set a new password"
            },
            onClick = ::submit,
            loading = state.busy,
            enabled = !state.busy
        )

        SpacerH(Space.md)
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.Center) {
            when (mode) {
                Mode.SignIn -> TextAction("I forgot my password", { mode = Mode.Recover })
                Mode.Create -> TextAction("I already have an account", { mode = Mode.SignIn })
                Mode.Recover -> TextAction("Back to sign in", { mode = Mode.SignIn }, glyph = InkGlyph.Chevron)
            }
        }

        SpacerH(Space.xl)
        ServerSection(
            open = serverOpen,
            onOpenChange = { serverOpen = it },
            url = serverUrl,
            onUrlChange = { serverUrl = it },
            saved = state.serverUrl,
            connection = state.connection,
            testing = state.testingServer,
            onSave = { onServerUrlChange(serverUrl) },
            onTest = onTestServer
        )

        SpacerH(Space.xxl)
        Text(
            text = "Booklit never puts your password in a link, an email or a screenshot.",
            style = BooklitType.small,
            color = colors.inkMute,
            textAlign = TextAlign.Center,
            modifier = Modifier.fillMaxWidth()
        )
        SpacerH(Space.xxl)
    }
}

@Composable
private fun ModeTabs(mode: Mode, onSelect: (Mode) -> Unit) {
    val colors = paperInk
    val active = if (mode == Mode.Recover) Mode.SignIn else mode
    Row(
        modifier = Modifier
            .clip(RoundedCornerShape(Radius.control))
            .background(colors.surfaceAlt)
            .padding(3.dp)
    ) {
        listOf(Mode.SignIn to "Sign in", Mode.Create to "Create account").forEach { (value, label) ->
            val selected = active == value
            val weight by animateFloatAsState(
                targetValue = if (selected) 1f else 0f,
                label = "tabWeight"
            )
            Box(
                modifier = Modifier
                    .weight(1f)
                    .clip(RoundedCornerShape(10.dp))
                    .background(colors.surface.copy(alpha = weight))
                    .border(
                        width = 1.dp,
                        color = colors.line.copy(alpha = weight),
                        shape = RoundedCornerShape(10.dp)
                    )
                    .clickable { onSelect(value) }
                    .padding(vertical = 10.dp),
                contentAlignment = Alignment.Center
            ) {
                Text(
                    text = label,
                    style = BooklitType.button.copy(fontSize = 13.sp),
                    color = if (selected) colors.ink else colors.inkMute
                )
            }
        }
    }
}

/**
 * The server address, always visible instead of buried in a menu. A fresh install
 * cannot sign in until this points at a live Booklit, so it earns its own card.
 */
@Composable
private fun ServerSection(
    open: Boolean,
    onOpenChange: (Boolean) -> Unit,
    url: String,
    onUrlChange: (String) -> Unit,
    saved: String,
    connection: Connection,
    testing: Boolean,
    onSave: () -> Unit,
    onTest: () -> Unit
) {
    val colors = paperInk
    val host = saved.removePrefix("https://").removePrefix("http://").trimEnd('/')
    val statusColor = when (connection) {
        Connection.Online -> colors.accent
        Connection.Offline -> colors.danger
        Connection.Unknown -> colors.inkMute
    }
    val statusText = when {
        testing -> "checking…"
        connection == Connection.Online -> "server answered"
        connection == Connection.Offline -> "no answer"
        else -> "not checked"
    }

    PaperCard(padding = Space.md) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            InkIcon(InkGlyph.Server, size = 18.dp, tint = colors.inkSoft)
            SpacerW(Space.xs)
            Column(Modifier.weight(1f)) {
                SectionLabel("Server")
                Text(
                    text = host.ifBlank { "not set" },
                    style = BooklitType.body,
                    color = colors.ink,
                    maxLines = 1
                )
            }
            Text(
                text = statusText,
                style = BooklitType.small,
                color = statusColor
            )
        }

        SpacerH(Space.sm)
        Row(verticalAlignment = Alignment.CenterVertically) {
            TextAction(
                label = if (open) "Close" else "Change address",
                onClick = { onOpenChange(!open) },
                glyph = if (open) InkGlyph.Close else InkGlyph.Chevron
            )
            SpacerW(Space.xs)
            TextAction(label = "Test", onClick = onTest, glyph = InkGlyph.Refresh)
        }

        AnimatedVisibility(visible = open, enter = fadeIn() + expandVertically(), exit = fadeOut() + shrinkVertically()) {
            Column {
                SpacerH(Space.sm)
                InkField(
                    value = url,
                    onValueChange = onUrlChange,
                    label = "Booklit address",
                    placeholder = "https://your-booklit.example",
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri)
                )
                SpacerH(Space.sm)
                GhostButton(label = "Use this server", onClick = onSave, glyph = InkGlyph.Check)
            }
        }
    }
}
