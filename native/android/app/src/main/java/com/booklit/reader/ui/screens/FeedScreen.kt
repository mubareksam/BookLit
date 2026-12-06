package com.booklit.reader.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.booklit.reader.data.FeedEntry
import com.booklit.reader.ui.components.GhostButton
import com.booklit.reader.ui.components.InitialSeal
import com.booklit.reader.ui.components.InkDivider
import com.booklit.reader.ui.components.InkGlyph
import com.booklit.reader.ui.components.InkIconButton
import com.booklit.reader.ui.components.MarkerHeading
import com.booklit.reader.ui.components.PaperCard
import com.booklit.reader.ui.components.Reveal
import com.booklit.reader.ui.components.SpacerH
import com.booklit.reader.ui.components.SpacerW
import com.booklit.reader.ui.components.TextAction
import com.booklit.reader.ui.theme.BooklitType
import com.booklit.reader.ui.theme.Space
import com.booklit.reader.ui.theme.paperInk

/**
 * The table where your readers sit. Verified activity only — sparks and tethers,
 * not a timeline of opinions.
 */
@Composable
fun FeedScreen(
    feed: List<FeedEntry>,
    onRefresh: () -> Unit,
    signedIn: Boolean = true,
    onSignIn: () -> Unit = {}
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
                    MarkerHeading(
                        "Feed",
                        modifier = Modifier.weight(1f),
                        hand = if (signedIn) "the readers at your table" else "sign in to see your table"
                    )
                    if (signedIn) {
                        InkIconButton(
                            glyph = InkGlyph.Refresh,
                            label = "Refresh the feed",
                            onClick = onRefresh,
                            tint = colors.inkSoft
                        )
                    }
                }
            }
        }

        if (!signedIn) {
            item {
                Reveal(index = 1) {
                    PaperCard(padding = Space.lg) {
                        Text("Your table is set, but empty", style = BooklitType.heading, color = colors.ink)
                        SpacerH(4.dp)
                        Text(
                            text = "Signed-in readers see their tethers' verified sessions here — every spark is real, none of it is opinion.",
                            style = BooklitType.small,
                            color = colors.inkMute
                        )
                        SpacerH(Space.md)
                        GhostButton(label = "Sign in to see it", onClick = onSignIn, glyph = InkGlyph.Lock)
                    }
                }
            }
        } else if (feed.isEmpty()) {
            item {
                Reveal(index = 1) {
                    PaperCard(padding = Space.lg) {
                        Text("Quiet at this table", style = BooklitType.heading, color = colors.ink)
                        SpacerH(4.dp)
                        Text(
                            text = "Tether with another reader on the website and their verified sessions appear here.",
                            style = BooklitType.small,
                            color = colors.inkMute
                        )
                        SpacerH(Space.sm)
                        TextAction("Check again", onClick = onRefresh, glyph = InkGlyph.Refresh)
                    }
                }
            }
        } else {
            itemsIndexed(feed.take(30)) { index, entry ->
                Reveal(index = 2 + index, stepMillis = 28) {
                    Column {
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(vertical = Space.sm),
                            verticalAlignment = Alignment.Top
                        ) {
                            InitialSeal(initials = entry.username, size = 38.dp)
                            SpacerW(Space.sm)
                            Column(Modifier.weight(1f)) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Text(
                                        text = "@${entry.username}",
                                        style = BooklitType.body.copy(fontSize = 13.sp),
                                        color = colors.ink
                                    )
                                    SpacerW(Space.xs)
                                    Text(
                                        text = entry.whenLabel,
                                        style = BooklitType.small.copy(fontSize = 10.5.sp),
                                        color = colors.inkMute
                                    )
                                }
                                SpacerH(2.dp)
                                Text(
                                    text = entry.summary,
                                    style = BooklitType.prose.copy(fontSize = 13.5.sp, lineHeight = 20.sp),
                                    color = colors.inkSoft
                                )
                            }
                        }
                        InkDivider()
                    }
                }
            }
        }
    }
}
