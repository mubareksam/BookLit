package com.booklit.reader.ui.screens

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.booklit.reader.data.Book
import com.booklit.reader.data.ChallengeRow
import com.booklit.reader.data.DuelRow
import com.booklit.reader.data.ReadingSession
import com.booklit.reader.data.TbrItem
import com.booklit.reader.ui.components.Chip
import com.booklit.reader.ui.components.GhostButton
import com.booklit.reader.ui.components.HandNote
import com.booklit.reader.ui.components.InkGlyph
import com.booklit.reader.ui.components.InkIconButton
import com.booklit.reader.ui.components.LetterpressButton
import com.booklit.reader.ui.components.MarkerHeading
import com.booklit.reader.ui.components.PaperCard
import com.booklit.reader.ui.components.ProgressRule
import com.booklit.reader.ui.components.Reveal
import com.booklit.reader.ui.components.SectionLabel
import com.booklit.reader.ui.components.SpacerH
import com.booklit.reader.ui.components.SpacerW
import com.booklit.reader.ui.components.TextAction
import com.booklit.reader.ui.theme.BooklitType
import com.booklit.reader.ui.theme.Radius
import com.booklit.reader.ui.theme.Space
import com.booklit.reader.ui.theme.paperInk
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.roundToInt

// ---------------------------------------------------------------------------
// The pile
// ---------------------------------------------------------------------------

/**
 * The TBR queue, drawn as the website draws it: one book in front, the rest
 * stacked under it. Not a checklist — a pile you pick from.
 */
@Composable
fun TbrScreen(
    items: List<TbrItem>,
    books: List<Book>,
    onStart: (Book) -> Unit,
    onAddBook: () -> Unit
) {
    val colors = paperInk
    val byId = remember(books) { books.associateBy { it.id } }
    fun bookOf(item: com.booklit.reader.data.TbrItem) = item.bookId?.let { byId[it] }
        ?: books.firstOrNull { it.title == item.title }
    val top = items.firstOrNull()
    val rest = items.drop(1)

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
            Row(modifier = Modifier.fillMaxWidth().padding(top = Space.xs), verticalAlignment = Alignment.CenterVertically) {
                MarkerHeading(text = "The pile", hand = "${items.size} waiting")
                Spacer(Modifier.weight(1f))
                InkIconButton(
                    glyph = InkGlyph.Plus,
                    label = "Add a book",
                    onClick = onAddBook,
                    tint = colors.accentDeep
                )
            }
        }

        if (top == null) {
            item {
                PaperCard {
                    Text("The pile is clear", style = BooklitType.subheading, color = colors.ink)
                    SpacerH(4.dp)
                    HandNote("A reader always has a next book.")
                    SpacerH(Space.sm)
                    LetterpressButton(label = "Add to the pile", onClick = onAddBook, glyph = InkGlyph.Plus)
                }
            }
        } else {
            item {
                PaperCard(eyebrow = "Up next") {
                    Text(
                        text = top.title,
                        style = BooklitType.heading,
                        color = colors.ink,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        text = top.author,
                        style = BooklitType.small,
                        color = colors.inkMute,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    val book = bookOf(top)
                    if (book != null) {
                        SpacerH(Space.xs)
                        Chip("${book.pageCount} pages")
                    }
                    SpacerH(Space.sm)
                    LetterpressButton(
                        label = "Open this one",
                        onClick = { book?.let(onStart) },
                        enabled = book != null,
                        glyph = InkGlyph.Book
                    )
                }
            }

            if (rest.isNotEmpty()) {
                item {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        SectionLabel("Further down")
                        Spacer(Modifier.weight(1f))
                        Text("${rest.size} more", style = BooklitType.small, color = colors.inkMute)
                    }
                }
                items(rest, key = { it.id }) { item ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(Radius.control))
                            .background(colors.surface)
                            .clickable { bookOf(item)?.let(onStart) }
                            .padding(horizontal = Space.sm, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Box(
                            Modifier
                                .width(4.dp)
                                .height(30.dp)
                                .clip(RoundedCornerShape(2.dp))
                                .background(colors.accent.copy(alpha = 0.5f))
                        )
                        SpacerW(Space.xs)
                        Column(Modifier.weight(1f)) {
                            Text(
                                text = item.title,
                                style = BooklitType.body,
                                color = colors.ink,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            Text(
                                text = item.author,
                                style = BooklitType.small,
                                color = colors.inkMute,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                        InkIconButton(
                            glyph = InkGlyph.Feed,
                            label = "Open ${item.title}",
                            onClick = { bookOf(item)?.let(onStart) }
                        )
                    }
                }
            }
        }
    }
}

// ---------------------------------------------------------------------------
// Analytics
// ---------------------------------------------------------------------------

/** Trends from the same session rows the website charts. */
@Composable
fun AnalyticsScreen(books: List<Book>, sessions: List<ReadingSession>) {
    val colors = paperInk
    val today = LocalDate.now()
    val days = remember(sessions) {
        (0 until 14).map { offset ->
            val day = today.minusDays((13 - offset).toLong())
            val key = day.toString()
            val minutes = sessions.filter { it.endedAt.take(10) == key }.sumOf { it.minutes }
            day to minutes
        }
    }
    val totalMinutes = sessions.sumOf { it.minutes }.roundToInt()
    val totalPages = sessions.sumOf { (it.endPage - it.startPage).coerceAtLeast(0) }
    val verified = sessions.count { it.verified }
    val peak = days.maxOfOrNull { it.second } ?: 0.0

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
            Column(Modifier.padding(top = Space.xs)) {
                MarkerHeading(text = "Analytics", hand = "fourteen days of pages")
            }
        }

        item {
            Row(horizontalArrangement = Arrangement.spacedBy(Space.xs)) {
                BigStat("Minutes", "$totalMinutes", Modifier.weight(1f))
                BigStat("Pages", "$totalPages", Modifier.weight(1f))
                BigStat("Sessions", "${sessions.size}", Modifier.weight(1f))
            }
        }

        item {
            PaperCard(eyebrow = "Last 14 days") {
                if (peak <= 0.0) {
                    HandNote("No sessions yet. The chart fills itself.")
                } else {
                    Canvas(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(96.dp)
                    ) {
                        val barWidth = size.width / (days.size * 1.8f)
                        val gap = (size.width - barWidth * days.size) / (days.size + 1)
                        days.forEachIndexed { index, entry ->
                            val ratio = (entry.second / peak).toFloat().coerceIn(0f, 1f)
                            val height = (size.height * ratio).coerceAtLeast(2f)
                            drawRoundRect(
                                color = if (ratio > 0.66f) colors.accent else colors.accent.copy(alpha = 0.55f),
                                topLeft = Offset(gap + index * (barWidth + gap), size.height - height),
                                size = Size(barWidth, height),
                                cornerRadius = androidx.compose.ui.geometry.CornerRadius(barWidth / 2f)
                            )
                        }
                    }
                    SpacerH(4.dp)
                    Text(
                        text = "peak ${peak.roundToInt()} min · busiest day",
                        style = BooklitType.small,
                        color = colors.inkMute
                    )
                }
            }
        }

        item {
            PaperCard(eyebrow = "Honesty") {
                val verifiedRatio = if (sessions.isEmpty()) 0 else (verified * 100) / sessions.size
                Text(
                    text = "$verified of ${sessions.size} sessions verified",
                    style = BooklitType.body,
                    color = colors.ink
                )
                SpacerH(6.dp)
                ProgressRule(verifiedRatio / 100f)
                SpacerH(4.dp)
                Text(
                    text = "$verifiedRatio% carry a live page scan or e-reader checkpoint.",
                    style = BooklitType.small,
                    color = colors.inkMute
                )
            }
        }

        item {
            PaperCard(eyebrow = "Shelf") {
                val reading = books.count { it.status == "reading" }
                val finished = books.count { it.status == "finished" }
                val tbr = books.count { it.status == "tbr" }
                Text("$reading reading · $finished finished · $tbr waiting", style = BooklitType.body, color = colors.ink)
                SpacerH(6.dp)
                if (books.isNotEmpty()) {
                    ProgressRule(finished.toFloat() / books.size)
                }
                SpacerH(4.dp)
                Text(
                    text = "Every finished book is a page you actually turned.",
                    style = BooklitType.small,
                    color = colors.inkMute
                )
            }
        }

        if (sessions.isNotEmpty()) {
            item {
                SectionLabel("Every session · ${sessions.size}")
            }
            // Every session, newest first: the whole record, not a preview of it.
            items(
                sessions.sortedByDescending { it.endedAt },
                key = { it.id }
            ) { session ->
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(Radius.control))
                        .background(colors.surface)
                        .padding(horizontal = Space.sm, vertical = 9.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(Modifier.weight(1f)) {
                        Text(
                            text = books.firstOrNull { it.id == session.bookId }?.title ?: "A book",
                            style = BooklitType.body,
                            color = colors.ink,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        Text(
                            text = "${session.minutes.roundToInt()} min · ${session.tier}",
                            style = BooklitType.small,
                            color = colors.inkMute
                        )
                        session.evidenceLine?.let { proof ->
                            // The proof the database kept, not a badge this app decided on.
                            Text(
                                text = proof,
                                style = BooklitType.small,
                                color = colors.inkMute.copy(alpha = 0.8f),
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                    }
                    Chip("${session.trustScore}", accent = session.verified)
                }
            }
        }
    }
}

@Composable
private fun BigStat(label: String, value: String, modifier: Modifier = Modifier) {
    val colors = paperInk
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(Radius.control))
            .background(colors.surface)
            .padding(vertical = Space.sm, horizontal = Space.xs),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Text(text = value, style = BooklitType.heading, color = colors.ink)
        Text(text = label.uppercase(), style = BooklitType.label, color = colors.inkMute)
    }
}

// ---------------------------------------------------------------------------
// Arena
// ---------------------------------------------------------------------------

/** Challenges and duels, read from the same endpoints the website uses. */
@Composable
fun ArenaScreen(
    challenges: List<ChallengeRow>,
    duels: List<DuelRow> = emptyList(),
    onAnswerDuel: (String, Boolean) -> Unit = { _, _ -> },
    signedIn: Boolean,
    onJoin: (String) -> Unit,
    onSignIn: () -> Unit,
    onRefresh: () -> Unit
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
            Row(modifier = Modifier.fillMaxWidth().padding(top = Space.xs), verticalAlignment = Alignment.CenterVertically) {
                MarkerHeading(text = "Arena", hand = "read against someone")
                Spacer(Modifier.weight(1f))
                InkIconButton(glyph = InkGlyph.Refresh, label = "Refresh arena", onClick = onRefresh)
            }
        }

        if (signedIn && duels.isNotEmpty()) {
            item {
                Reveal {
                    Column {
                        SectionLabel("Duels · one reader against one reader")
                        SpacerH(2.dp)
                        HandNote("Both sides count verified minutes or pages. Nothing else counts.")
                    }
                }
            }
            items(duels, key = { "duel-${it.id}" }) { duel ->
                DuelCard(duel = duel, onAnswer = onAnswerDuel)
            }
        }

        if (!signedIn) {
            item {
                PaperCard {
                    Text("The arena keeps score across accounts.", style = BooklitType.subheading, color = colors.ink)
                    SpacerH(4.dp)
                    Text(
                        text = "Challenges and duels compare real readers, so they need an account. " +
                            "Your shelf moves onto it when you make one.",
                        style = BooklitType.prose,
                        color = colors.inkSoft
                    )
                    SpacerH(Space.sm)
                    LetterpressButton(label = "Sign in", onClick = onSignIn, glyph = InkGlyph.Check)
                }
            }
        } else if (challenges.isEmpty()) {
            item {
                PaperCard {
                    Text("No challenges open right now.", style = BooklitType.subheading, color = colors.ink)
                    SpacerH(4.dp)
                    HandNote("Create one on the website, or wait for a reader to open the floor.")
                }
            }
        } else {
            items(challenges, key = { it.id }) { row ->
                PaperCard {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            text = row.title,
                            style = BooklitType.subheading,
                            color = colors.ink,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f)
                        )
                        if (row.joined) Chip("Joined", accent = true)
                    }
                    if (row.description.isNotBlank()) {
                        SpacerH(4.dp)
                        Text(
                            text = row.description,
                            style = BooklitType.small,
                            color = colors.inkSoft,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                    SpacerH(6.dp)
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Chip(
                            if (row.metric == "verified_pages") "${row.targetValue} pages" else "${row.targetValue} min"
                        )
                        Chip("${row.participants} readers")
                        if (row.strict) Chip("Strict", accent = true)
                    }
                    if (row.joined && row.targetValue > 0) {
                        SpacerH(Space.xs)
                        ProgressRule((row.myValue.toFloat() / row.targetValue).coerceIn(0f, 1f))
                        SpacerH(4.dp)
                        Text(
                            text = "${row.myValue} of ${row.targetValue} · ${row.creatorName} started it",
                            style = BooklitType.small,
                            color = colors.inkMute
                        )
                    } else {
                        SpacerH(Space.sm)
                        LetterpressButton(label = "Join challenge", onClick = { onJoin(row.id) })
                    }
                }
            }
        }
    }
}

/** A small date helper shared by the arena rows. */
fun arenaDateLabel(iso: String): String = runCatching {
    LocalDate.parse(iso.take(10)).format(DateTimeFormatter.ofPattern("d MMM", Locale.getDefault()))
}.getOrDefault("")

@Suppress("unused")
private fun inkOn(color: Color): Color = color

/**
 * One duel, drawn as a card with two progress rules facing each other: your
 * verified progress and theirs, against the same target. An open duel can be
 * taken on; an invited one names the reader it wants.
 */
@Composable
private fun DuelCard(duel: DuelRow, onAnswer: (String, Boolean) -> Unit) {
    val colors = paperInk
    val unit = if (duel.metric == "verified_pages") "pages" else "minutes"
    val target = duel.targetValue.coerceAtLeast(1)
    val mine = (duel.myProgress.toFloat() / target).coerceIn(0f, 1f)
    val rival = (duel.rivalProgress.toFloat() / target).coerceIn(0f, 1f)

    PaperCard {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                text = duel.title,
                style = BooklitType.subheading,
                color = colors.ink,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f)
            )
            Chip(
                text = when (duel.status) {
                    "active" -> "Running"
                    "completed" -> "Settled"
                    else -> "Open"
                },
                accent = duel.status == "active"
            )
        }
        SpacerH(6.dp)
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Chip("${duel.targetValue} $unit")
            Chip("${duel.durationHours}h")
            if (duel.invitedUsername != null) Chip("@${duel.invitedUsername}")
        }

        if (duel.isMine) {
            SpacerH(Space.sm)
            Text("You · ${duel.myProgress} $unit", style = BooklitType.small, color = colors.inkSoft)
            SpacerH(3.dp)
            ProgressRule(mine)
            SpacerH(Space.xs)
            Text(
                text = "${duel.rivalProgress} $unit on the other side",
                style = BooklitType.small,
                color = colors.inkMute
            )
            SpacerH(3.dp)
            ProgressRule(rival)
        } else {
            SpacerH(Space.sm)
            Text(
                text = "${duel.challengerName} is asking for ${duel.targetValue} verified $unit.",
                style = BooklitType.small,
                color = colors.inkSoft
            )
            SpacerH(Space.xs)
            Row(horizontalArrangement = Arrangement.spacedBy(Space.xs)) {
                LetterpressButton(
                    label = "Accept",
                    onClick = { onAnswer(duel.id, true) },
                    glyph = InkGlyph.Check
                )
                GhostButton(label = "Decline", onClick = { onAnswer(duel.id, false) })
            }
        }
    }
}
