package com.booklit.reader.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import com.booklit.reader.data.Book
import com.booklit.reader.data.Note
import com.booklit.reader.data.NoteLayout
import com.booklit.reader.ui.components.Chip
import com.booklit.reader.ui.components.GhostButton
import com.booklit.reader.ui.components.HandNote
import com.booklit.reader.ui.components.InkField
import com.booklit.reader.ui.components.InkGlyph
import com.booklit.reader.ui.components.InkIconButton
import com.booklit.reader.ui.components.LetterpressButton
import com.booklit.reader.ui.components.MarkerHeading
import com.booklit.reader.ui.components.NoteDesk
import com.booklit.reader.ui.components.PaperCard
import com.booklit.reader.ui.components.parseTint
import com.booklit.reader.ui.components.SectionLabel
import com.booklit.reader.ui.components.SpacerH
import com.booklit.reader.ui.components.SpacerW
import com.booklit.reader.ui.components.TextAction
import com.booklit.reader.ui.theme.BooklitType
import com.booklit.reader.ui.theme.Radius
import com.booklit.reader.ui.theme.Space
import com.booklit.reader.ui.theme.paperInk
import java.time.Instant
import java.util.UUID

/**
 * The margin, on the phone.
 *
 * Two kinds of note, same as the website: a **sticky** is a scrap kept in sight,
 * a **note** is a page of thinking. Notes are written to the device first so a
 * thought on a train survives a dead signal, then pushed to the account.
 */
@Composable
fun NotesScreen(
    notes: List<Note>,
    books: List<Book>,
    signedIn: Boolean,
    onSave: (Note) -> Unit,
    onMoveNote: (Note) -> Unit,
    onDelete: (String) -> Unit,
    onSignIn: () -> Unit
) {
    val colors = paperInk
    var editing by remember { mutableStateOf<Note?>(null) }
    var creating by remember { mutableStateOf<String?>(null) }
    // A scrap started by tapping the desk keeps the spot the thumb chose.
    var pendingLayout by remember { mutableStateOf<NoteLayout?>(null) }

    val stickies = notes.filter { it.isSticky }
    val pages = notes.filterNot { it.isSticky }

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
                MarkerHeading(text = "Notes", hand = "the margin of the desk")
                Spacer(Modifier.weight(1f))
                InkIconButton(
                    glyph = InkGlyph.Plus,
                    label = "New note",
                    onClick = { creating = "note" },
                    tint = colors.accentDeep
                )
            }
        }

        if (!signedIn) {
            item {
                PaperCard {
                    Text(
                        text = "Notes stay on this device until you sign in.",
                        style = BooklitType.prose,
                        color = colors.inkSoft
                    )
                    SpacerH(Space.xs)
                    TextAction("Sign in to sync them", onSignIn)
                }
            }
        }

        item {
            Row(verticalAlignment = Alignment.CenterVertically) {
                SectionLabel("The desk")
                Spacer(Modifier.weight(1f))
                TextAction("Next scrap", { creating = "sticky" })
            }
        }

        item {
            NoteDesk(
                stickies = stickies,
                onOpen = { editing = it },
                onMove = { note, layout -> onMoveNote(note.copy(layout = layout)) },
                onDelete = { onDelete(it.id) },
                onCreate = { layout ->
                    creating = "sticky"
                    pendingLayout = layout
                }
            )
        }

        if (stickies.isEmpty()) {
            item { HandNote("Pin one thought you want to see every day.") }
        }

        item {
            SpacerH(Space.xs)
            Row(verticalAlignment = Alignment.CenterVertically) {
                SectionLabel("Notes")
                Spacer(Modifier.weight(1f))
                TextAction("Add", { creating = "note" })
            }
        }

        if (pages.isEmpty()) {
            item {
                PaperCard {
                    Text(
                        text = "A note can hold a quotation, a page number, or what you argued with.",
                        style = BooklitType.prose,
                        color = colors.inkSoft
                    )
                    SpacerH(Space.xs)
                    TextAction("Start one", { creating = "note" })
                }
            }
        } else {
            items(pages, key = { it.id }) { note ->
                NoteCard(
                    note = note,
                    bookTitle = books.firstOrNull { it.id == note.bookId }?.title,
                    onOpen = { editing = note },
                    onDelete = { onDelete(note.id) }
                )
            }
        }
    }

    val target = editing
    if (target != null) {
        NoteEditor(note = target, books = books, onDismiss = { editing = null }, onSave = {
            onSave(it)
            editing = null
        })
    }

    creating?.let { kind ->
        NoteEditor(
            note = null,
            kind = kind,
            books = books,
            layout = pendingLayout,
            onDismiss = {
                creating = null
                pendingLayout = null
            },
            onSave = {
                onSave(it)
                creating = null
                pendingLayout = null
            }
        )
    }
}

@Composable
private fun StickyCard(note: Note, onOpen: () -> Unit, onDelete: () -> Unit) {
    val colors = paperInk
    val tint = stickyTint(note.color)
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(3.dp))
            .background(tint)
            .border(1.dp, colors.line.copy(alpha = 0.4f), RoundedCornerShape(3.dp))
            .clickable { onOpen() }
            .padding(Space.sm)
    ) {
        if (note.title.isNotBlank()) {
            Text(
                text = note.title,
                style = BooklitType.subheading,
                color = colors.ink,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis
            )
        }
        Text(
            text = note.body.ifBlank { "Empty scrap" },
            style = BooklitType.small,
            color = colors.inkSoft,
            maxLines = 3,
            overflow = TextOverflow.Ellipsis
        )
        SpacerH(4.dp)
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (note.pinned) Chip("Pinned", accent = true)
            Spacer(Modifier.weight(1f))
            TextAction("Delete", onDelete, tone = colors.danger)
        }
    }
}

@Composable
private fun NoteCard(note: Note, bookTitle: String?, onOpen: () -> Unit, onDelete: () -> Unit) {
    val colors = paperInk
    PaperCard(modifier = Modifier.clickable { onOpen() }) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(
                Modifier
                    .size(6.dp)
                    .clip(RoundedCornerShape(2.dp))
                    .background(stickyTint(note.color))
            )
            SpacerW(Space.xs)
            Text(
                text = note.title.ifBlank { "Untitled note" },
                style = BooklitType.subheading,
                color = colors.ink,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f)
            )
            TextAction("Delete", onDelete, tone = colors.danger)
        }
        if (note.body.isNotBlank()) {
            SpacerH(4.dp)
            Text(
                text = note.body,
                style = BooklitType.prose,
                color = colors.inkSoft,
                maxLines = 4,
                overflow = TextOverflow.Ellipsis
            )
        }
        if (bookTitle != null) {
            SpacerH(6.dp)
            Row(verticalAlignment = Alignment.CenterVertically) {
                Chip(bookTitle)
                if (note.page != null) {
                    SpacerW(4.dp)
                    Chip("p.${note.page}")
                }
            }
        }
    }
}

@Composable
private fun NoteEditor(
    note: Note?,
    kind: String = note?.kind ?: "note",
    books: List<Book>,
    layout: NoteLayout? = null,
    onDismiss: () -> Unit,
    onSave: (Note) -> Unit
) {
    val colors = paperInk
    var title by remember { mutableStateOf(note?.title ?: "") }
    var body by remember { mutableStateOf(note?.body ?: "") }
    var color by remember { mutableStateOf(note?.color ?: if (kind == "sticky") "ochre" else "spruce") }
    // Paper colour for a scrap: any of the eight desk tints, hand-written by default.
    var tint by remember {
        mutableStateOf(note?.layout?.tint ?: layout?.tint ?: NoteLayout.TINTS.first())
    }
    var bookId by remember { mutableStateOf(note?.bookId) }
    var page by remember { mutableStateOf(note?.page?.toString() ?: "") }

    Dialog(onDismissRequest = onDismiss) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(Radius.sheet))
                .background(colors.paper)
                .verticalScroll(rememberScrollState())
                .padding(Space.gutter)
        ) {
            SectionLabel(if (note == null) "New ${if (kind == "sticky") "sticky" else "note"}" else "Edit")
            SpacerH(Space.sm)
            InkField(value = title, onValueChange = { title = it }, label = "Title")
            SpacerH(Space.sm)

            Column {
                SectionLabel("Body")
                SpacerH(6.dp)
                BasicTextField(
                    value = body,
                    onValueChange = { body = it },
                    textStyle = BooklitType.prose.copy(color = colors.ink),
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(if (kind == "sticky") 96.dp else 168.dp)
                        .clip(RoundedCornerShape(Radius.control))
                        .background(colors.surface)
                        .border(1.dp, colors.line, RoundedCornerShape(Radius.control))
                        .padding(Space.sm)
                )
            }

            if (kind == "sticky") {
                SpacerH(Space.sm)
                SectionLabel("Paper")
                SpacerH(6.dp)
                Row(horizontalArrangement = Arrangement.spacedBy(Space.xs)) {
                    NoteLayout.TINTS.forEach { paper ->
                        Box(
                            Modifier
                                .size(26.dp)
                                .clip(RoundedCornerShape(Radius.chip))
                                .background(parseTint(paper))
                                .border(
                                    width = if (tint == paper) 2.dp else 1.dp,
                                    color = if (tint == paper) colors.accent else colors.line,
                                    shape = RoundedCornerShape(Radius.chip)
                                )
                                .clickable { tint = paper }
                        )
                    }
                }
            }

            SpacerH(Space.sm)
            Row(horizontalArrangement = Arrangement.spacedBy(Space.xs)) {
                listOf("ochre", "spruce", "rose", "slate").forEach { tone ->
                    Box(
                        Modifier
                            .size(26.dp)
                            .clip(RoundedCornerShape(Radius.chip))
                            .background(stickyTint(tone))
                            .border(
                                width = if (color == tone) 2.dp else 1.dp,
                                color = if (color == tone) colors.accent else colors.line,
                                shape = RoundedCornerShape(Radius.chip)
                            )
                            .clickable { color = tone }
                    )
                }
            }

            if (kind == "note" && books.isNotEmpty()) {
                SpacerH(Space.sm)
                Text("Attach to a book", style = BooklitType.label, color = colors.inkMute)
                SpacerH(6.dp)
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    books.take(6).forEach { book ->
                        Box(modifier = Modifier.clickable { bookId = if (bookId == book.id) null else book.id }) {
                            Chip(
                                text = book.title.take(18),
                                accent = bookId == book.id
                            )
                        }
                    }
                }
                SpacerH(Space.xs)
                InkField(
                    value = page,
                    onValueChange = { page = it.filter { ch -> ch.isDigit() } },
                    label = "Page (optional)",
                    modifier = Modifier.width(140.dp)
                )
            }

            SpacerH(Space.md)
            LetterpressButton(
                label = if (note == null) "Save" else "Save changes",
                onClick = {
                    val now = Instant.now().toString()
                    onSave(
                        Note(
                            id = note?.id ?: "note-${UUID.randomUUID()}",
                            kind = kind,
                            title = title.trim(),
                            body = body,
                            color = color,
                            bookId = bookId,
                            page = page.toIntOrNull(),
                            pinned = note?.pinned ?: (kind == "sticky"),
                            createdAt = note?.createdAt?.ifBlank { now } ?: now,
                            updatedAt = now,
                            // A sticky keeps the desk spot it was given, wearing the
                            // paper it was given; a long note has no place on the desk.
                            layout = if (kind == "sticky") {
                                (note?.layout ?: layout ?: NoteLayout.default(0)).copy(tint = tint)
                            } else {
                                null
                            }
                        )
                    )
                },
                enabled = title.isNotBlank() || body.isNotBlank()
            )
            SpacerH(Space.xs)
            GhostButton(label = "Cancel", onClick = onDismiss)
        }
    }
}

private fun stickyTint(color: String): Color = when (color) {
    "ochre" -> Color(0x47D6A85C)
    "rose" -> Color(0x24A33A2A)
    "slate" -> Color(0x1F544C40)
    else -> Color(0x2A2F6B57)
}
