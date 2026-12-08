package com.booklit.reader.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.booklit.reader.data.DiscoveredBook
import com.booklit.reader.data.DiscoveredReader
import com.booklit.reader.data.Discovery
import com.booklit.reader.ui.components.Chip
import com.booklit.reader.ui.components.GhostButton
import com.booklit.reader.ui.components.HandNote
import com.booklit.reader.ui.components.BookSpine
import com.booklit.reader.ui.components.MarkerHeading
import com.booklit.reader.ui.components.PaperCard
import com.booklit.reader.ui.components.Reveal
import com.booklit.reader.ui.components.SectionLabel
import com.booklit.reader.ui.components.SpacerH
import com.booklit.reader.ui.components.SpacerW
import com.booklit.reader.ui.theme.BooklitType
import com.booklit.reader.ui.theme.Space
import com.booklit.reader.ui.theme.paperInk

/**
 * Discovery: who to read beside, and what to pick up next.
 *
 * The ranking is the server's, from this reader's own shelf and sessions, so the
 * list here is the list the website gives — the phone does not improvise its own
 * recommendations. The card at the top says what the server thinks the reader's
 * taste is, in plain words, because a recommendation you cannot argue with is
 * just an advert.
 */
@Composable
fun DiscoverScreen(
    discovery: Discovery?,
    loading: Boolean,
    busy: Boolean,
    signedIn: Boolean,
    onRefresh: () -> Unit,
    onOpenReader: (String) -> Unit,
    onShelve: (DiscoveredBook) -> Unit,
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
                    MarkerHeading(
                        "Discover",
                        modifier = Modifier.weight(1f),
                        hand = when {
                            !signedIn -> "sign in to see it"
                            loading -> "reading your shelf…"
                            else -> discovery?.taste?.summary?.takeIf { it.isNotBlank() } ?: "a short list"
                        }
                    )
                    if (signedIn) {
                        GhostButton(
                            label = "Again",
                            onClick = onRefresh,
                            modifier = Modifier.fillMaxWidth(0.32f)
                        )
                    }
                }
            }
        }

        if (!signedIn) {
            item {
                Reveal(index = 1) {
                    PaperCard(padding = Space.lg) {
                        Text(
                            text = "Discovery needs a shelf",
                            style = BooklitType.heading,
                            color = colors.ink
                        )
                        SpacerH(4.dp)
                        Text(
                            text = "Booklit ranks readers and books against what you have actually " +
                                "read. An empty account has no taste to match yet.",
                            style = BooklitType.small,
                            color = colors.inkMute
                        )
                        SpacerH(Space.md)
                        GhostButton(label = "Sign in", onClick = onSignIn)
                    }
                }
            }
            return@LazyColumn
        }

        discovery?.taste?.let { taste ->
            item {
                Reveal(index = 1) {
                    PaperCard(eyebrow = "Your taste, as the shelf sees it") {
                        if (taste.topGenres.isNotEmpty()) {
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                taste.topGenres.take(3).forEach { genre ->
                                    Chip(genre.replace('_', ' '))
                                }
                            }
                            SpacerH(8.dp)
                        }
                        Text(
                            text = taste.summary.ifBlank { "Not enough read to say anything yet." },
                            style = BooklitType.prose,
                            color = colors.inkSoft
                        )
                        SpacerH(8.dp)
                        Text(
                            text = "${taste.finishedCount} finished · about ${taste.minutesPerDay} " +
                                "minutes a day · ${Math.round(taste.confidence * 100)}% sure",
                            style = BooklitType.small,
                            color = colors.inkMute
                        )
                    }
                }
            }
        }

        if (discovery != null && discovery.readers.isNotEmpty()) {
            item {
                Reveal(index = 2) {
                    SectionLabel("Readers who read like you")
                }
            }
            items(discovery.readers) { reader ->
                ReaderPick(reader = reader, onOpen = { onOpenReader(reader.username) })
            }
        }

        if (discovery != null && discovery.books.isNotEmpty()) {
            item {
                Reveal(index = 3) {
                    SectionLabel("Books you have not met")
                }
            }
            items(discovery.books) { book ->
                BookPick(book = book, busy = busy, onShelve = { onShelve(book) })
            }
        }

        if (discovery != null && discovery.isEmpty && !loading) {
            item {
                Reveal(index = 4) {
                    PaperCard(padding = Space.lg) {
                        Text(
                            text = "Nothing to suggest yet",
                            style = BooklitType.heading,
                            color = colors.ink
                        )
                        SpacerH(4.dp)
                        Text(
                            text = "Read something, or shelve a book, and this page fills itself in.",
                            style = BooklitType.small,
                            color = colors.inkMute
                        )
                    }
                }
            }
        }

        item {
            Reveal(index = 5) {
                HandNote(
                    if (loading) "Ranking readers and books against your shelf…"
                    else "Ranked on the server from your own reading. Nobody can buy a place on this page."
                )
            }
        }
    }
}

@Composable
private fun ReaderPick(reader: DiscoveredReader, onOpen: () -> Unit) {
    val colors = paperInk
    PaperCard(modifier = Modifier.fillMaxWidth(), padding = Space.md) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(
                    text = reader.displayName,
                    style = BooklitType.subheading,
                    color = colors.ink,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Text(
                    text = reader.username,
                    style = BooklitType.small,
                    color = colors.inkMute,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
            Spacer(Modifier.weight(0.2f))
            Text(
                text = "${reader.score}%",
                style = BooklitType.small,
                color = colors.inkSoft
            )
        }
        if (reader.sharedGenres.isNotEmpty()) {
            SpacerH(6.dp)
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                reader.sharedGenres.take(2).forEach { genre -> Chip(genre.replace('_', ' ')) }
            }
        }
        reader.reasons.firstOrNull()?.let { reason ->
            SpacerH(6.dp)
            Text(text = reason, style = BooklitType.small, color = colors.inkMute)
        }
        if (reader.currentlyReading.isNotEmpty()) {
            SpacerH(4.dp)
            Text(
                text = "reading ${reader.currentlyReading.take(2).joinToString(", ")}",
                style = BooklitType.small,
                color = colors.inkMute,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis
            )
        }
        SpacerH(8.dp)
        Row(verticalAlignment = Alignment.CenterVertically) {
            GhostButton(
                label = if (reader.isTethered) "Tethered" else "Their page",
                onClick = onOpen,
                modifier = Modifier.weight(1f)
            )
            SpacerW(Space.xs)
            Text(
                text = "${reader.verifiedMinutesTotal}m verified · ${reader.streakCount}d",
                style = BooklitType.small,
                color = colors.inkMute
            )
        }
    }
}

@Composable
private fun BookPick(book: DiscoveredBook, busy: Boolean, onShelve: () -> Unit) {
    val colors = paperInk
    PaperCard(modifier = Modifier.fillMaxWidth(), padding = Space.md) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            BookSpine(
                title = book.title,
                width = 44.dp,
                height = 64.dp,
                index = book.title.length + book.author.length
            )
            SpacerW(Space.md)
            Column(Modifier.weight(1f)) {
                Text(
                    text = book.title,
                    style = BooklitType.subheading,
                    color = colors.ink,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
                Text(
                    text = book.author,
                    style = BooklitType.small,
                    color = colors.inkMute,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                SpacerH(4.dp)
                Text(
                    text = "${book.pageCount}p · about ${book.estimatedHours}h for you",
                    style = BooklitType.small,
                    color = colors.inkMute
                )
            }
        }
        book.reasons.firstOrNull()?.let { reason ->
            SpacerH(6.dp)
            Text(text = reason, style = BooklitType.small, color = colors.inkSoft)
        }
        SpacerH(8.dp)
        GhostButton(
            label = if (busy) "Shelving…" else "Put it on the shelf",
            onClick = onShelve
        )
    }
}
