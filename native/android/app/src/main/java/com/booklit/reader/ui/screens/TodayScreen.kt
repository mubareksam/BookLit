package com.booklit.reader.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.booklit.reader.UiState
import com.booklit.reader.data.Book
import com.booklit.reader.data.ReadingSession
import com.booklit.reader.ui.components.BookSpine
import com.booklit.reader.ui.components.Chip
import com.booklit.reader.ui.components.GhostButton
import com.booklit.reader.ui.components.HonestyStamp
import com.booklit.reader.ui.components.InkDivider
import com.booklit.reader.ui.components.LetterpressButton
import com.booklit.reader.ui.components.MarkerHeading
import com.booklit.reader.ui.components.OpenBookMark
import com.booklit.reader.ui.components.PaperCard
import com.booklit.reader.ui.components.ProgressRule
import com.booklit.reader.ui.components.SectionLabel
import com.booklit.reader.ui.components.SpacerH
import com.booklit.reader.ui.theme.BooklitSerif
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
    onOpenLibrary: () -> Unit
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
    val hours = today.atStartOfDay().hour

    LazyColumn(
        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Column(modifier = Modifier.padding(top = 8.dp)) {
                SectionLabel(today.format(DateTimeFormatter.ofPattern("EEEE d MMMM", Locale.getDefault())))
                SpacerH(4.dp)
                Text(
                    text = greeting(reader?.displayName ?: "reader", hours),
                    color = colors.ink,
                    fontSize = 26.sp,
                    lineHeight = 30.sp,
                    fontFamily = BooklitSerif,
                    fontWeight = FontWeight.SemiBold,
                    letterSpacing = (-0.3).sp
                )
                SpacerH(2.dp)
                Text(
                    text = when {
                        todayMinutes >= goal -> "Goal met. Anything now is gravy."
                        active != null -> "${(goal - todayMinutes).toInt()}m left to close today's page."
                        else -> "Pick up a book and start the clock."
                    },
                    color = colors.inkSoft,
                    fontSize = 13.sp,
                    fontStyle = androidx.compose.ui.text.font.FontStyle.Italic
                )
            }
        }

        item {
            Row(verticalAlignment = Alignment.CenterVertically) {
                HonestyStamp(state.snapshot.averageHonesty)
                Spacer(Modifier.width(8.dp))
                Chip("${reader?.streakCount ?: 0}-day streak")
                Spacer(Modifier.weight(1f))
                Chip(if (state.feed.isEmpty()) "quiet table" else "${state.feed.size} sparks today")
            }
        }

        if (active != null) {
            item {
                PaperCard {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        BookSpine(title = active.title, index = active.title.length)
                        Spacer(Modifier.width(14.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Chip("Reading now", accent = true)
                            SpacerH(8.dp)
                            Text(
                                text = active.title,
                                color = colors.ink,
                                fontSize = 18.sp,
                                lineHeight = 22.sp,
                                fontFamily = BooklitSerif,
                                fontWeight = FontWeight.SemiBold
                            )
                            Text(
                                text = active.author,
                                color = colors.inkMute,
                                fontSize = 12.sp,
                                fontStyle = androidx.compose.ui.text.font.FontStyle.Italic
                            )
                            SpacerH(10.dp)
                            Text(
                                text = "p.${active.currentPage} / ${active.pageCount}",
                                color = colors.inkSoft,
                                fontSize = 11.sp,
                                fontFamily = FontFamily.Monospace
                            )
                            SpacerH(6.dp)
                            ProgressRule(active.progress)
                        }
                    }
                    SpacerH(14.dp)
                    LetterpressButton(label = "Start a session", onClick = { onStartSession(active) })
                }
            }
        } else {
            item {
                PaperCard {
                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        OpenBookMark()
                        SpacerH(10.dp)
                        Text(
                            text = "The first page is blank",
                            color = colors.ink,
                            fontSize = 17.sp,
                            fontFamily = BooklitSerif,
                            fontWeight = FontWeight.SemiBold
                        )
                        SpacerH(4.dp)
                        Text(
                            text = "Add the book in your hands and Booklit keeps the pace honest.",
                            color = colors.inkMute,
                            fontSize = 12.sp,
                            lineHeight = 17.sp
                        )
                        SpacerH(14.dp)
                        LetterpressButton(label = "Add your first book", onClick = onAddBook)
                    }
                }
            }
        }

        item {
            PaperCard {
                Row(verticalAlignment = Alignment.Bottom) {
                    Column(modifier = Modifier.weight(1f)) {
                        SectionLabel("Today's goal")
                        SpacerH(6.dp)
                        Row(verticalAlignment = Alignment.Bottom) {
                            Text(
                                text = "${(progress.coerceIn(0f, 1f) * 100).toInt()}",
                                color = colors.ink,
                                fontSize = 34.sp,
                                fontFamily = BooklitSerif,
                                fontWeight = FontWeight.SemiBold
                            )
                            Spacer(Modifier.width(3.dp))
                            Text(
                                text = "% of ${goal}m",
                                color = colors.inkMute,
                                fontSize = 11.sp,
                                modifier = Modifier.padding(bottom = 5.dp)
                            )
                        }
                    }
                    Text(
                        text = "${todayMinutes.toInt()}m logged",
                        color = colors.accent,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.padding(bottom = 4.dp)
                    )
                }
                SpacerH(10.dp)
                ProgressRule(progress)
            }
        }

        item {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Box(Modifier.weight(1f)) {
                    GhostButton(label = "Open library", onClick = onOpenLibrary)
                }
                Box(Modifier.weight(1f)) {
                    GhostButton(label = "Add a book", onClick = onAddBook)
                }
            }
        }

        item {
            Column(modifier = Modifier.padding(top = 4.dp)) {
                MarkerHeading("The log")
            }
        }

        if (state.snapshot.sessions.isEmpty()) {
            item {
                Text(
                    text = "Nothing logged yet — the first entry is always the hardest.",
                    color = colors.inkMute,
                    fontSize = 12.sp,
                    fontStyle = androidx.compose.ui.text.font.FontStyle.Italic,
                    modifier = Modifier.padding(vertical = 10.dp)
                )
            }
        } else {
            items(state.snapshot.sessions.take(6)) { session ->
                SessionRow(session = session, title = state.snapshot.books.firstOrNull { it.id == session.bookId }?.title ?: "Book")
                InkDivider()
            }
        }

        item { SpacerH(20.dp) }
    }
}

@Composable
private fun SessionRow(session: ReadingSession, title: String) {
    val colors = paperInk
    Row(
        modifier = Modifier.fillMaxWidth().padding(vertical = 9.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(text = title, color = colors.ink, fontSize = 13.sp, fontWeight = FontWeight.Medium)
            Text(
                text = "${session.endedAt.take(10)} · p.${session.startPage}→${session.endPage} · ${session.minutes.toInt()}m",
                color = colors.inkMute,
                fontSize = 10.sp
            )
        }
        Box(
            modifier = Modifier
                .background(if (session.verified) colors.accentSoft else colors.surfaceAlt)
                .padding(horizontal = 7.dp, vertical = 3.dp)
        ) {
            Text(
                text = if (session.verified) "verified" else "self-logged",
                color = if (session.verified) colors.accent else colors.inkMute,
                fontSize = 9.sp,
                fontWeight = FontWeight.SemiBold
            )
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
