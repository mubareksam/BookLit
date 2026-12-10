package com.booklit.reader.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.booklit.reader.UiState
import com.booklit.reader.data.Book
import com.booklit.reader.data.ReadingSession
import com.booklit.reader.ui.components.BookSpine
import com.booklit.reader.ui.components.Chip
import com.booklit.reader.ui.components.GhostButton
import com.booklit.reader.ui.components.HandNote
import com.booklit.reader.ui.components.HonestyStamp
import com.booklit.reader.ui.components.InkDivider
import com.booklit.reader.ui.components.InkGlyph
import com.booklit.reader.ui.components.InkIcon
import com.booklit.reader.ui.components.InkIconButton
import com.booklit.reader.ui.components.LetterpressButton
import com.booklit.reader.ui.components.MarkerHeading
import com.booklit.reader.ui.components.OpenBookMark
import com.booklit.reader.ui.components.PaperCard
import com.booklit.reader.ui.components.JourneyPlate
import com.booklit.reader.ui.components.ProgressRule
import com.booklit.reader.ui.components.Reveal
import com.booklit.reader.ui.components.SectionLabel
import com.booklit.reader.ui.components.SpacerH
import com.booklit.reader.ui.components.StreakShelf
import com.booklit.reader.ui.components.SpacerW
import com.booklit.reader.ui.components.TextAction
import com.booklit.reader.ui.theme.BooklitType
import com.booklit.reader.ui.theme.Radius
import com.booklit.reader.ui.theme.Space
import com.booklit.reader.ui.theme.paperInk
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale

/**
 * Today. One page of the notebook: the date, the book in hand, the day's goal,
 * the honesty stamp and the log. Nothing else competes for attention.
 */
@Composable
fun TodayScreen(
    state: UiState,
    onStartSession: (Book) -> Unit,
    onAddBook: () -> Unit,
    onOpenLibrary: () -> Unit,
    onOpenMore: () -> Unit = {}
) {
    val colors = paperInk
    val reader = state.reader
    val active = state.snapshot.activeBook
    val today = remember { LocalDate.now() }
    val todayMinutes = remember(state.snapshot.sessions) {
        state.snapshot.sessions
            .filter { it.endedAt.take(10) == today.toString() }
            .sumOf { it.minutes }
    }
    val goal = reader?.goalTarget ?: 30
    val progress = (todayMinutes / goal.coerceAtLeast(1)).toFloat()
    // The hour of *now*, not of midnight — this is why the app used to greet
    // every reader with "Morning" whatever time it was.
    val hour = java.time.LocalTime.now().hour
    // The habit engine counts verified work only: a session someone signed off on,
    // and a book actually closed.
    val verifiedSessions = remember(state.snapshot.sessions) {
        state.snapshot.sessions.count { it.verified }
    }
    val booksFinished = remember(state.snapshot.books) {
        state.snapshot.books.count { it.finished }
    }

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
                Column(Modifier.padding(top = Space.xs)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        SectionLabel(today.format(DateTimeFormatter.ofPattern("EEEE d MMMM", Locale.getDefault())))
                        Spacer(Modifier.weight(1f))
                        InkIconButton(
                            glyph = InkGlyph.Chevron,
                            label = "More pages",
                            onClick = onOpenMore,
                            tint = colors.inkMute
                        )
                    }
                    SpacerH(Space.xs)
                    Text(
                        text = greeting(reader?.displayName ?: "reader", hour),
                        style = BooklitType.display,
                        color = colors.ink
                    )
                    SpacerH(2.dp)
                    HandNote(
                        text = when {
                            todayMinutes >= goal -> "Goal met. Anything now is gravy."
                            active != null -> "${(goal - todayMinutes).toInt()}m left to close today's page."
                            state.guest -> "Look around. Your shelf starts when you sign in."
                            else -> "Pick up a book and start the clock."
                        }
                    )
                }
            }
        }

        item {
            Reveal(index = 1) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    HonestyStamp(state.snapshot.averageHonesty)
                    Spacer(Modifier.weight(1f))
                    Chip("${todayMinutes.toInt()}m today")
                }
            }
        }

        item {
            Reveal(index = 2) {
                PaperCard(padding = Space.md) {
                    StreakShelf(streakDays = reader?.streakCount ?: 0)
                }
            }
        }

        item {
            Reveal(index = 3) {
                JourneyPlate(
                    verifiedSessions = verifiedSessions,
                    booksFinished = booksFinished
                )
            }
        }

        if (active != null) {
            item {
                Reveal(index = 2) {
                    PaperCard(padding = Space.md) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            BookSpine(title = active.title, index = active.title.length, height = 84.dp, width = 56.dp)
                            SpacerW(Space.md)
                            Column(Modifier.weight(1f)) {
                                Chip("Reading now", accent = true)
                                SpacerH(Space.xs)
                                Text(
                                    text = active.title,
                                    style = BooklitType.subheading,
                                    color = colors.ink,
                                    maxLines = 2,
                                    overflow = TextOverflow.Ellipsis
                                )
                                Text(
                                    text = active.author,
                                    style = BooklitType.small.copy(fontStyle = androidx.compose.ui.text.font.FontStyle.Italic),
                                    color = colors.inkMute,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                                SpacerH(8.dp)
                                Text(
                                    text = "p.${active.currentPage} / ${active.pageCount}",
                                    style = BooklitType.small,
                                    color = colors.inkSoft
                                )
                            }
                        }
                        SpacerH(Space.sm)
                        ProgressRule(active.progress)
                        SpacerH(Space.md)
                        LetterpressButton(
                            label = "Start a session",
                            onClick = { onStartSession(active) },
                            glyph = InkGlyph.Clock
                        )
                    }
                }
            }
        } else {
            item {
                Reveal(index = 2) {
                    PaperCard(padding = Space.lg) {
                        Column(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalAlignment = Alignment.CenterHorizontally
                        ) {
                            OpenBookMark()
                            SpacerH(Space.sm)
                            Text("The first page is blank", style = BooklitType.heading, color = colors.ink)
                            SpacerH(4.dp)
                            Text(
                                text = "Add the book in your hands and Booklit keeps the pace honest.",
                                style = BooklitType.small,
                                color = colors.inkMute,
                                modifier = Modifier.padding(horizontal = Space.md)
                            )
                            SpacerH(Space.md)
                            LetterpressButton(
                                label = "Add your first book",
                                onClick = onAddBook,
                                glyph = InkGlyph.Plus
                            )
                        }
                    }
                }
            }
        }

        item {
            Reveal(index = 3) {
                PaperCard(padding = Space.md) {
                    Row(verticalAlignment = Alignment.Bottom) {
                        Column(Modifier.weight(1f)) {
                            SectionLabel("Today's goal")
                            SpacerH(2.dp)
                            Row(verticalAlignment = Alignment.Bottom) {
                                Text(
                                    text = "${(progress.coerceIn(0f, 1f) * 100).toInt()}",
                                    style = BooklitType.numeral.copy(fontSize = 38.sp),
                                    color = colors.ink
                                )
                                Text(
                                    text = "%",
                                    style = BooklitType.subheading,
                                    color = colors.inkMute,
                                    modifier = Modifier.padding(bottom = 5.dp, start = 2.dp)
                                )
                                Text(
                                    text = "of ${goal}m",
                                    style = BooklitType.small,
                                    color = colors.inkMute,
                                    modifier = Modifier.padding(bottom = 6.dp, start = 6.dp)
                                )
                            }
                        }
                        Text(
                            text = "${todayMinutes.toInt()}m logged",
                            style = BooklitType.small,
                            color = colors.accentDeep,
                            modifier = Modifier.padding(bottom = 6.dp)
                        )
                    }
                    SpacerH(Space.xs)
                    ProgressRule(progress)
                }
            }
        }

        item {
            Reveal(index = 4) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(Space.xs)) {
                    Box(Modifier.weight(1f)) {
                        GhostButton(label = "Library", onClick = onOpenLibrary, glyph = InkGlyph.Library)
                    }
                    Box(Modifier.weight(1f)) {
                        GhostButton(label = "Add book", onClick = onAddBook, glyph = InkGlyph.Plus)
                    }
                }
            }
        }

        item {
            Reveal(index = 5) {
                Row(
                    modifier = Modifier.padding(top = Space.sm),
                    verticalAlignment = Alignment.Bottom
                ) {
                    MarkerHeading("The log")
                    Spacer(Modifier.weight(1f))
                    if (state.snapshot.sessions.isNotEmpty()) {
                        Text(
                            text = "${state.snapshot.sessions.size} entries",
                            style = BooklitType.small,
                            color = colors.inkMute
                        )
                    }
                }
            }
        }

        if (state.snapshot.sessions.isEmpty()) {
            item {
                PaperCard(padding = Space.md) {
                    Text(
                        text = "Nothing logged yet — the first entry is always the hardest.",
                        style = BooklitType.small.copy(fontStyle = androidx.compose.ui.text.font.FontStyle.Italic),
                        color = colors.inkMute
                    )
                }
            }
        } else {
            itemsIndexed(state.snapshot.sessions.take(6)) { index, session ->
                Reveal(index = 6 + index) {
                    SessionRow(
                        session = session,
                        title = state.snapshot.books.firstOrNull { it.id == session.bookId }?.title ?: "Book"
                    )
                }
            }
        }
    }
}

@Composable
private fun SessionRow(session: ReadingSession, title: String) {
    val colors = paperInk
    val verified = session.verified
    Row(
        modifier = Modifier.fillMaxWidth().padding(vertical = Space.sm),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(Modifier.weight(1f)) {
            Text(
                text = title,
                style = BooklitType.body.copy(fontWeight = androidx.compose.ui.text.font.FontWeight.Medium),
                color = colors.ink,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            SpacerH(1.dp)
            Text(
                text = "${session.endedAt.take(10)} · p.${session.startPage}→${session.endPage} · ${session.minutes.toInt()}m",
                style = BooklitType.small,
                color = colors.inkMute
            )
        }
        SpacerW(Space.xs)
        Box(
            modifier = Modifier
                .clip(RoundedCornerShape(Radius.control))
                .background(if (verified) colors.accentSoft else colors.surfaceAlt)
                .padding(horizontal = 8.dp, vertical = 4.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (verified) {
                    InkIcon(InkGlyph.Check, size = 11.dp, tint = colors.accentDeep)
                    SpacerW(3.dp)
                }
                Text(
                    text = if (verified) "verified" else "self-logged",
                    style = BooklitType.label.copy(fontSize = 8.5.sp, letterSpacing = 0.8.sp),
                    color = if (verified) colors.accentDeep else colors.inkMute
                )
            }
        }
    }
}

private fun greeting(name: String, hour: Int): String {
    val first = name.trim().split(" ").firstOrNull()?.takeIf { it.isNotBlank() } ?: "reader"
    val salutation = when {
        hour < 12 -> "Morning"
        hour < 18 -> "Afternoon"
        else -> "Evening"
    }
    return "$salutation, $first."
}

@Suppress("unused")
private fun nowIso(): String = LocalDateTime.now().toString()
