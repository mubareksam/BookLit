package com.booklit.reader.ui.screens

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
import androidx.compose.foundation.layout.width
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.booklit.reader.UiState
import com.booklit.reader.ui.components.GhostButton
import com.booklit.reader.ui.components.InkDivider
import com.booklit.reader.ui.components.InkField
import com.booklit.reader.ui.components.LetterpressButton
import com.booklit.reader.ui.components.OpenBookMark
import com.booklit.reader.ui.components.SectionLabel
import com.booklit.reader.ui.theme.BooklitSerif
import com.booklit.reader.ui.theme.paperInk

private enum class Mode { SignIn, Create, Recover }

@Composable
fun AuthScreen(
    state: UiState,
    onSignIn: (String, String) -> Unit,
    onRegister: (String, String, String, String) -> Unit,
    onRecover: (String, String, String) -> Unit,
    onServerUrlChange: (String) -> Unit,
    /** Supplied when the sheet is opened over a guest shelf rather than at launch. */
    onClose: (() -> Unit)? = null
) {
    val colors = paperInk
    var mode by remember { mutableStateOf(Mode.SignIn) }
    var showServer by remember { mutableStateOf(false) }
    var serverUrl by remember { mutableStateOf(state.serverUrl) }

    var identifier by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var username by remember { mutableStateOf("") }
    var displayName by remember { mutableStateOf("") }
    var code by remember { mutableStateOf("") }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.paper)
            .verticalScroll(rememberScrollState())
            .imePadding()
            .padding(horizontal = 22.dp, vertical = 28.dp)
    ) {
        if (onClose != null) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.End
            ) {
                Text(
                    text = "Not now",
                    color = colors.inkMute,
                    fontSize = 12.sp,
                    modifier = Modifier
                        .clip(RoundedCornerShape(8.dp))
                        .clickable { onClose() }
                        .padding(horizontal = 8.dp, vertical = 4.dp)
                )
            }
            Spacer(Modifier.height(2.dp))
        }
        OpenBookMark()
        Spacer(Modifier.height(18.dp))
        Text(
            text = "Read for real.\nProve it.",
            color = colors.ink,
            fontSize = 34.sp,
            lineHeight = 38.sp,
            fontFamily = BooklitSerif,
            fontWeight = FontWeight.SemiBold,
            letterSpacing = (-0.6).sp
        )
        Spacer(Modifier.height(10.dp))
        Text(
            text = "Pages are logged with proof — a live page scan, or an honest label that says otherwise. No screenshots, no self-reported streaks.",
            color = colors.inkSoft,
            fontSize = 13.sp,
            lineHeight = 19.sp
        )

        Spacer(Modifier.height(26.dp))

        // Index-card tabs: sign in | create account
        Row(
            modifier = Modifier
                .clip(RoundedCornerShape(12.dp))
                .background(colors.surfaceAlt)
                .padding(3.dp)
        ) {
            listOf(Mode.SignIn to "Sign in", Mode.Create to "Create account").forEach { (value, label) ->
                val active = mode == value || (mode == Mode.Recover && value == Mode.SignIn)
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(10.dp))
                        .background(if (active) colors.surface else colors.surfaceAlt)
                        .clickable { mode = value }
                        .padding(vertical = 9.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        text = label,
                        color = if (active) colors.ink else colors.inkMute,
                        fontSize = 12.sp,
                        fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium
                    )
                }
            }
        }

        Spacer(Modifier.height(20.dp))

        when (mode) {
            Mode.SignIn, Mode.Create -> {
                if (mode == Mode.SignIn) {
                    InkField(
                        value = identifier,
                        onValueChange = { identifier = it },
                        label = "Email or @username",
                        placeholder = "you@example.com",
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email)
                    )
                }
                if (mode == Mode.Create) {
                    Spacer(Modifier.height(12.dp))
                    InkField(
                        value = email,
                        onValueChange = { email = it },
                        label = "Email (your reset anchor)",
                        placeholder = "you@example.com",
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email)
                    )
                    Spacer(Modifier.height(12.dp))
                    Row {
                        InkField(
                            value = username,
                            onValueChange = { username = it.filter { c -> c.isLetterOrDigit() || c == '_' } },
                            label = "Username",
                            placeholder = "reader_name",
                            modifier = Modifier.weight(1f)
                        )
                        Spacer(Modifier.width(10.dp))
                        InkField(
                            value = displayName,
                            onValueChange = { displayName = it },
                            label = "Name",
                            placeholder = "Meron T",
                            modifier = Modifier.weight(1f)
                        )
                    }
                }
                Spacer(Modifier.height(12.dp))
                InkField(
                    value = password,
                    onValueChange = { password = it },
                    label = "Password",
                    placeholder = if (mode == Mode.Create) "at least 8 characters" else "your password",
                    isPassword = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password)
                )

                Spacer(Modifier.height(20.dp))
                LetterpressButton(
                    label = if (mode == Mode.SignIn) "Sign in" else "Create account",
                    enabled = !state.busy,
                    onClick = {
                        if (mode == Mode.SignIn) {
                            onSignIn(identifier, password)
                        } else {
                            onRegister(email.ifBlank { identifier }, username, displayName, password)
                        }
                    }
                )
                Spacer(Modifier.height(10.dp))
                GhostButton(
                    label = "I have a recovery code",
                    onClick = { mode = Mode.Recover }
                )
            }

            Mode.Recover -> {
                Text(
                    text = "Reset with your recovery code",
                    color = colors.ink,
                    fontSize = 17.sp,
                    fontFamily = BooklitSerif,
                    fontWeight = FontWeight.SemiBold
                )
                Spacer(Modifier.height(4.dp))
                Text(
                    text = "No email needed. The code plus your email address sets a new password, even on a new phone.",
                    color = colors.inkMute,
                    fontSize = 12.sp,
                    lineHeight = 17.sp
                )
                Spacer(Modifier.height(14.dp))
                InkField(
                    value = email,
                    onValueChange = { email = it },
                    label = "Email on the account",
                    placeholder = "you@example.com",
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email)
                )
                Spacer(Modifier.height(12.dp))
                InkField(
                    value = code,
                    onValueChange = { code = it.uppercase() },
                    label = "Recovery code",
                    placeholder = "BLIT-XXXXX-XXXXX-XXXXX"
                )
                Spacer(Modifier.height(12.dp))
                InkField(
                    value = password,
                    onValueChange = { password = it },
                    label = "New password",
                    placeholder = "at least 8 characters",
                    isPassword = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password)
                )
                Spacer(Modifier.height(20.dp))
                LetterpressButton(
                    label = "Set password and open my library",
                    enabled = !state.busy,
                    onClick = { onRecover(email, code, password) }
                )
                Spacer(Modifier.height(10.dp))
                GhostButton(label = "Back to sign in", onClick = { mode = Mode.SignIn })
            }
        }

        Spacer(Modifier.height(24.dp))
        InkDivider()
        Spacer(Modifier.height(14.dp))

        Row(verticalAlignment = Alignment.CenterVertically) {
            SectionLabel("Server")
            Spacer(Modifier.width(8.dp))
            Text(
                text = state.serverUrl,
                color = colors.inkMute,
                fontSize = 10.sp,
                modifier = Modifier.weight(1f)
            )
            Text(
                text = if (showServer) "Done" else "Change",
                color = colors.accent,
                fontSize = 11.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.clickable { 
                    if (showServer) onServerUrlChange(serverUrl) else serverUrl = state.serverUrl
                    showServer = !showServer
                }
            )
        }
        if (showServer) {
            Spacer(Modifier.height(10.dp))
            InkField(
                value = serverUrl,
                onValueChange = { serverUrl = it },
                label = "Booklit address",
                placeholder = "https://booklit.example"
            )
        }

        Spacer(Modifier.height(24.dp))
        Text(
            text = "Every account carries an email so it can always be recovered. Passwords are never trimmed, only normalised.",
            color = colors.inkMute,
            fontSize = 10.sp,
            lineHeight = 15.sp
        )
    }
}
