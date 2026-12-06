package com.booklit.reader.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.booklit.reader.data.FeedEntry
import com.booklit.reader.ui.components.HandNote
import com.booklit.reader.ui.components.InitialSeal
import com.booklit.reader.ui.components.InkDivider
import com.booklit.reader.ui.components.InkGlyph
import com.booklit.reader.ui.components.InkIconButton
import com.booklit.reader.ui.components.LetterpressButton
import com.booklit.reader.ui.components.MarkerHeading
import com.booklit.reader.ui.components.PaperCard
import com.booklit.reader.ui.components.Reveal
import com.booklit.reader.ui.components.SpacerH
import com.booklit.reader.ui.components.SpacerW
import com.booklit.reader.ui.theme.BooklitType
import com.booklit.reader.ui.theme.Radius
import com.booklit.reader.ui.theme.Space
import com.booklit.reader.ui.theme.paperInk

/**
 * The feed, live.
 *
 * Every row is a real event in the shared database, ranked by how closely the
 * author's reading taste matches yours, with the reason printed. Two things you
 * can do about it: **spark** it (an endorsement that lands on that reader's
 * profile and lifts their rank) or open their profile and this them.
 */
@Composable
fun FeedScreen(
    feed: List<FeedEntry>,
    signedIn: Boolean,
    refreshing: Boolean,
    onRefresh: () -> Unit,
    onSpark: (String) -> Unit,
    onOpenReader: (String) -> Unit,
    onSignIn: () -> Unit
) {
    val colors = paperInk

    LazyColumn(
        modifier = Modifier.fillMaxWidth(),
        contentPadding = androidx.compose.foundation.layout.PaddingValues(
            start = Space.gutter,
            end = Space.gutter,
            top = Space.sm,
            bottom = Space.xl
        ),
        verticalArrangement = Arrangement.spacedBy(Space.sm)
    ) {
        item {
            Reveal {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(top = Space.xs),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    MarkerHeading(text = "Feed", hand = "readers near your taste")
                    Spacer(Modifier.weight(1f))
                    InkIconButton(
                        glyph = InkGlyph.Refresh,
                        label = if (refreshing) "Refreshing" else "Refresh feed",
                        onClick = onRefresh,
                        tint = if (refreshing) colors.accent else colors.inkSoft
                    )
                }
            }
        }

        if (!signedIn) {
            item {
                PaperCard {
                    Text(
                        text = "The feed is where other readers are.",
                        style = BooklitType.subheading,
                        color = colors.ink
                    )
                    SpacerH(4.dp)
                    Text(
                        text = "Sign in to see verified sessions from readers who read what you read, " +
                            "spark them, and this the ones worth following.",
                        style = BooklitType.prose,
                        color = colors.inkSoft
                    )
                    SpacerH(Space.sm)
                    LetterpressButton(label = "Sign in", onClick = onSignIn, glyph = InkGlyph.Check)
                }
            }
        } else if (feed.isEmpty()) {
            item {
                PaperCard {
                    Text("Nothing here yet.", style = BooklitType.subheading, color = colors.ink)
                    SpacerH(4.dp)
                    HandNote("Log a session, or this a reader — the feed fills from the database.")
                    SpacerH(Space.sm)
                    LetterpressButton(label = "Refresh", onClick = onRefresh, glyph = InkGlyph.Refresh)
                }
            }
        } else {
            items(feed, key = { it.id }) { entry ->
                FeedRow(
                    entry = entry,
                    onSpark = { onSpark(entry.id) },
                    onOpenReader = { onOpenReader(entry.username) }
                )
            }
        }
    }
}

@Composable
private fun FeedRow(entry: FeedEntry, onSpark: () -> Unit, onOpenReader: () -> Unit) {
    val colors = paperInk
    Reveal {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(Radius.plate))
                .background(colors.surface)
                .padding(Space.sm)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(modifier = Modifier.clickable { onOpenReader() }) {
                    InitialSeal(entry.displayName.take(1).uppercase(), size = 38.dp)
                }
                SpacerW(Space.xs)
                Column(modifier = Modifier.weight(1f).clickable { onOpenReader() }) {
                    Text(
                        text = "@${entry.username}",
                        style = BooklitType.body,
                        color = colors.ink,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        text = buildString {
                            append(entry.createdAt.take(10))
                            entry.trustScore?.let { append(" · Honest $it/1000") }
                        },
                        style = BooklitType.small,
                        color = colors.inkMute,
                        maxLines = 1
                    )
                }
                SparkButton(entry = entry, onSpark = onSpark)
            }

            SpacerH(6.dp)
            Text(
                text = entry.summary,
                style = BooklitType.prose,
                color = colors.inkSoft
            )

            if (entry.why != null || entry.matchScore > 0) {
                SpacerH(4.dp)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(
                        Modifier
                            .size(5.dp)
                            .clip(RoundedCornerShape(Radius.chip))
                            .background(colors.accent)
                    )
                    SpacerW(6.dp)
                    Text(
                        text = buildString {
                            append(entry.why ?: "Reads in your genres")
                            if (entry.matchScore > 0) append(" · ${entry.matchScore}% match")
                        },
                        style = BooklitType.small,
                        color = colors.accentDeep,
                        maxLines = 2
                    )
                }
            }

            SpacerH(6.dp)
            InkDivider()
            SpacerH(4.dp)
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    text = "Open profile",
                    style = BooklitType.small,
                    color = colors.inkMute,
                    modifier = Modifier.clickable { onOpenReader() }
                )
                Spacer(Modifier.weight(1f))
                Text(
                    text = if (entry.sparkedByMe) "Sparked" else "Spark this",
                    style = BooklitType.small,
                    color = if (entry.sparkedByMe) colors.accentDeep else colors.inkMute
                )
            }
        }
    }
}

/**
 * A spark is an endorsement, so the button looks like a stamp rather than a
 * heart: it fills with spruce ink and says how many readers have backed the
 * session.
 */
@Composable
private fun SparkButton(entry: FeedEntry, onSpark: () -> Unit) {
    val colors = paperInk
    val filled = entry.sparkedByMe
    Row(
        modifier = Modifier
            .clip(RoundedCornerShape(Radius.chip))
            .background(if (filled) colors.accentSoft else colors.surfaceAlt)
            .clickable { onSpark() }
            .padding(horizontal = Space.sm, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(
            text = "✦",
            style = BooklitType.body,
            color = if (filled) colors.accentDeep else colors.inkMute
        )
        SpacerW(4.dp)
        Text(
            text = "${entry.sparkCount}",
            style = BooklitType.small,
            color = if (filled) colors.accentDeep else colors.inkSoft,
            modifier = Modifier.width(16.dp)
        )
    }
}
