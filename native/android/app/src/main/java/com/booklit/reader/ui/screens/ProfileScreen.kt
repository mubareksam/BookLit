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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import com.booklit.reader.UiState
import com.booklit.reader.ui.components.Chip
import com.booklit.reader.ui.components.GhostButton
import com.booklit.reader.ui.components.HonestyStamp
import com.booklit.reader.ui.components.InitialSeal
import com.booklit.reader.ui.components.InkDivider
import com.booklit.reader.ui.components.LetterpressButton
import com.booklit.reader.ui.components.PaperCard
import com.booklit.reader.ui.components.SectionLabel
import com.booklit.reader.ui.components.SpacerH
import com.booklit.reader.ui.theme.BooklitSerif
import com.booklit.reader.ui.theme.paperInk

@Composable
fun ProfileScreen(
    state: UiState,
    onCreateRecoveryCode: () -> Unit,
    onSignOut: () -> Unit,
    onRefresh: () -> Unit,
    onOpenAuth: () -> Unit = {}
) {
    val colors = paperInk
    val reader = state.reader

    if (reader == null) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 8.dp)
        ) {
            InitialSeal(initials = "?", size = 52.dp)
            SpacerH(14.dp)
            Text(
                text = "No account yet",
                color = colors.ink,
                fontSize = 20.sp,
                fontFamily = BooklitSerif,
                fontWeight = FontWeight.SemiBold
            )
            Text(
                text = "You can read everything on this app without signing in. Creating an account is what keeps a shelf, a streak and your place in a book — on every device you own.",
                color = colors.inkSoft,
                fontSize = 12.sp,
                lineHeight = 18.sp
            )
            SpacerH(16.dp)
            LetterpressButton(label = "Create an account", onClick = onOpenAuth)
            SpacerH(8.dp)
            GhostButton(label = "I already have one", onClick = onOpenAuth)
            SpacerH(18.dp)
            PaperCard {
                SectionLabel("Server")
                SpacerH(4.dp)
                Text(
                    text = state.serverUrl,
                    color = colors.inkSoft,
                    fontSize = 11.sp,
                    fontFamily = FontFamily.Monospace
                )
                SpacerH(4.dp)
                Text(
                    text = "Change it from the sign-in sheet if you run your own Booklit.",
                    color = colors.inkMute,
                    fontSize = 10.sp
                )
            }
        }
        return
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp, vertical = 8.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            InitialSeal(initials = reader?.displayName ?: "R", size = 52.dp)
            Column(modifier = Modifier.padding(start = 14.dp)) {
                Text(
                    text = reader?.displayName ?: "Reader",
                    color = colors.ink,
                    fontSize = 20.sp,
                    fontFamily = BooklitSerif,
                    fontWeight = FontWeight.SemiBold
                )
                Text(
                    text = "@${reader?.username ?: "reader"} · ${reader?.email ?: ""}",
                    color = colors.inkMute,
                    fontSize = 11.sp
                )
            }
        }

        SpacerH(16.dp)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            HonestyStamp(state.snapshot.averageHonesty)
            Chip("${reader?.streakCount ?: 0}-day streak")
            Chip("${state.snapshot.books.size} books")
        }

        SpacerH(18.dp)
        PaperCard {
            SectionLabel("Recovery")
            SpacerH(6.dp)
            Text(
                text = "A recovery code resets your password without email. It is shown once, then only its hash is kept on the server — so save it somewhere off this phone.",
                color = colors.inkSoft,
                fontSize = 12.sp,
                lineHeight = 18.sp
            )
            SpacerH(12.dp)
            LetterpressButton(label = "Create a new recovery code", onClick = onCreateRecoveryCode)
        }

        SpacerH(12.dp)
        PaperCard {
            SectionLabel("This build")
            SpacerH(6.dp)
            InfoRow("App", "Booklit for Android")
            InfoRow("Server", state.serverUrl)
            InfoRow("Session", if (state.reader != null) "signed in" else "signed out")
            InfoRow("Sync", "${state.snapshot.books.size} books · ${state.snapshot.sessions.size} sessions")
            SpacerH(10.dp)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                GhostButton(label = "Sync now", onClick = onRefresh, modifier = Modifier.width(130.dp))
            }
        }

        SpacerH(12.dp)
        PaperCard {
            SectionLabel("Account")
            SpacerH(8.dp)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .border(1.dp, colors.lineStrong, RoundedCornerShape(12.dp))
                    .clickable(onClick = onSignOut)
                    .padding(vertical = 12.dp),
                horizontalArrangement = Arrangement.Center
            ) {
                Text(
                    text = "Sign out",
                    color = colors.danger,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold
                )
            }
            SpacerH(8.dp)
            Text(
                text = "Signing out never deletes anything: your books, sessions and sparks stay on your account.",
                color = colors.inkMute,
                fontSize = 10.sp,
                lineHeight = 15.sp
            )
        }

        SpacerH(22.dp)
        InkDivider()
        SpacerH(10.dp)
        Text(
            text = "Booklit · paper, ink, spruce. Verified reading, no screenshots.",
            color = colors.inkMute,
            fontSize = 10.sp
        )
        SpacerH(24.dp)
    }

}

@Composable
private fun InfoRow(label: String, value: String) {
    val colors = paperInk
    Row(modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
        Text(text = label, color = colors.inkMute, fontSize = 11.sp, modifier = Modifier.width(70.dp))
        Text(text = value, color = colors.ink, fontSize = 11.sp)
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
                .clip(RoundedCornerShape(18.dp))
                .background(colors.surface)
                .border(1.dp, colors.line, RoundedCornerShape(18.dp))
                .padding(18.dp)
        ) {
            Text(
                text = "Your recovery code",
                color = colors.ink,
                fontSize = 18.sp,
                fontFamily = BooklitSerif,
                fontWeight = FontWeight.SemiBold
            )
            SpacerH(6.dp)
            Text(
                text = "Shown once. Write it on paper, not in a screenshot.",
                color = colors.inkMute,
                fontSize = 11.sp
            )
            SpacerH(14.dp)
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .border(1.dp, colors.accent.copy(alpha = 0.35f), RoundedCornerShape(12.dp))
                    .background(colors.accentSoft)
                    .padding(vertical = 16.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Text(
                    text = code,
                    color = colors.accent,
                    fontSize = 16.sp,
                    fontFamily = FontFamily.Monospace,
                    fontWeight = FontWeight.SemiBold,
                    letterSpacing = 1.5.sp
                )
            }
            SpacerH(14.dp)
            LetterpressButton(
                label = "Copy code",
                onClick = { clipboard.setText(AnnotatedString(code)) }
            )
            SpacerH(8.dp)
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(40.dp)
                    .clickable(onClick = onDismiss),
                contentAlignment = Alignment.Center
            ) {
                Text(text = "I saved it", color = colors.inkMute, fontSize = 12.sp, fontWeight = FontWeight.Medium)
            }
        }
    }
}
