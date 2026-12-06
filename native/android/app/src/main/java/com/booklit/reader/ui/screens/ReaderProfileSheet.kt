package com.booklit.reader.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.booklit.reader.data.PublicProfile
import com.booklit.reader.ui.components.Chip
import com.booklit.reader.ui.components.GhostButton
import com.booklit.reader.ui.components.HandNote
import com.booklit.reader.ui.components.HonestyStamp
import com.booklit.reader.ui.components.InkDivider
import com.booklit.reader.ui.components.InkGlyph
import com.booklit.reader.ui.components.InkIconButton
import com.booklit.reader.ui.components.InitialSeal
import com.booklit.reader.ui.components.LetterpressButton
import com.booklit.reader.ui.components.PaperCard
import com.booklit.reader.ui.components.ProgressRule
import com.booklit.reader.ui.components.SectionLabel
import com.booklit.reader.ui.components.SpacerH
import com.booklit.reader.ui.components.SpacerW
import com.booklit.reader.ui.theme.BooklitType
import com.booklit.reader.ui.theme.Radius
import com.booklit.reader.ui.theme.Space
import com.booklit.reader.ui.theme.paperInk

/**
 * The Reader Profile, the same one the website shows: rank, honesty with its
 * strike penalty printed, streaks, duels, tethers, sparks received, what they
 * are reading right now, and the badges they earned.
 */
@Composable
fun ReaderProfileSheet(
    profile: PublicProfile,
    loading: Boolean,
    onClose: () -> Unit,
    onToggleTether: (String) -> Unit
) {
    val colors = paperInk
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(topStart = Radius.sheet, topEnd = Radius.sheet))
            .background(colors.paper)
            .verticalScroll(rememberScrollState())
            .padding(Space.gutter)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            InitialSeal(profile.displayName.take(1).uppercase(), size = 46.dp)
            SpacerW(Space.sm)
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = profile.displayName,
                    style = BooklitType.heading,
                    color = colors.ink,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Text(
                    text = "@${profile.username} · ${profile.rankTitle}",
                    style = BooklitType.small,
                    color = colors.inkMute,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
            InkIconButton(glyph = InkGlyph.Close, label = "Close profile", onClick = onClose)
        }

        if (profile.bio.isNotBlank()) {
            SpacerH(Space.xs)
            HandNote(profile.bio)
        }

        SpacerH(Space.sm)
        Row(verticalAlignment = Alignment.CenterVertically) {
            HonestyStamp(profile.avgTrustScore)
            SpacerW(Space.xs)
            Chip("${profile.streakCount}-day streak", accent = profile.streakCount > 0)
            SpacerW(Space.xs)
            if (profile.isTethered) Chip("Tethered", accent = true) else if (profile.isFollowing) Chip("Thising")
        }

        if (profile.strikePenalty > 0) {
            SpacerH(4.dp)
            Text(
                text = "Honest Rate includes −${profile.strikePenalty} for ${profile.strikePenalty / 90} active strike(s).",
                style = BooklitType.small,
                color = colors.warn
            )
        }

        SpacerH(Space.md)
        Row(horizontalArrangement = Arrangement.spacedBy(Space.xs)) {
            StatPlate("Sessions", "${profile.verifiedSessionsCount}", Modifier.weight(1f))
            StatPlate("Minutes", "${profile.verifiedMinutesTotal}", Modifier.weight(1f))
            StatPlate("Pages", "${profile.verifiedPagesTotal}", Modifier.weight(1f))
        }
        SpacerH(Space.xs)
        Row(horizontalArrangement = Arrangement.spacedBy(Space.xs)) {
            StatPlate("Thisers", "${profile.followersCount}", Modifier.weight(1f))
            StatPlate("Thising", "${profile.followingCount}", Modifier.weight(1f))
            StatPlate("Sparks ✦", "${profile.sparkCount}", Modifier.weight(1f))
        }
        SpacerH(Space.xs)
        Row(horizontalArrangement = Arrangement.spacedBy(Space.xs)) {
            StatPlate("Duels", "${profile.duelWins}W–${profile.duelLosses}L", Modifier.weight(1f))
            StatPlate("Joined", profile.joinedAt.take(7), Modifier.weight(1f))
        }

        if (profile.currentlyReading != null) {
            SpacerH(Space.md)
            PaperCard(eyebrow = "Reading now") {
                Text(
                    text = profile.currentlyReading,
                    style = BooklitType.subheading,
                    color = colors.ink,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
                SpacerH(Space.xs)
                ProgressRule(profile.readingProgressPct / 100f)
                SpacerH(4.dp)
                Text(
                    text = "${profile.readingProgressPct}% through",
                    style = BooklitType.small,
                    color = colors.inkMute
                )
            }
        }

        if (profile.badges.isNotEmpty()) {
            SpacerH(Space.md)
            SectionLabel("Badges")
            SpacerH(4.dp)
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                profile.badges.take(6).forEach { badge ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(Radius.control))
                            .background(colors.surfaceAlt.copy(alpha = 0.6f))
                            .padding(horizontal = Space.sm, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text("✦", style = BooklitType.body, color = colors.accent)
                        SpacerW(Space.xs)
                        Text(badge, style = BooklitType.small, color = colors.inkSoft)
                    }
                }
            }
        }

        SpacerH(Space.md)
        InkDivider()
        SpacerH(Space.sm)
        LetterpressButton(
            label = when {
                profile.isTethered -> "Untether"
                profile.isFollowing -> "Thising — tap to stop"
                else -> "This reader"
            },
            onClick = { onToggleTether(profile.userId) },
            loading = loading,
            glyph = InkGlyph.Check
        )
        SpacerH(Space.xs)
        Text(
            text = "Thising is one-way. A tether is both — that is when their sessions land in your feed first.",
            style = BooklitType.small,
            color = colors.inkMute
        )
        SpacerH(Space.lg)
    }
}

@Composable
private fun StatPlate(label: String, value: String, modifier: Modifier = Modifier) {
    val colors = paperInk
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(Radius.control))
            .background(colors.surface)
            .padding(vertical = Space.sm, horizontal = Space.xs),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Text(
            text = value,
            style = BooklitType.subheading,
            color = colors.ink,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
        )
        SpacerH(2.dp)
        Text(
            text = label.uppercase(),
            style = BooklitType.label,
            color = colors.inkMute,
            maxLines = 1
        )
    }
}
