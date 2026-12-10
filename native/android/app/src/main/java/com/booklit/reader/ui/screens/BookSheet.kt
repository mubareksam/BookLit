package com.booklit.reader.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.booklit.reader.data.Book
import com.booklit.reader.ui.components.GhostButton
import com.booklit.reader.ui.components.HandNote
import com.booklit.reader.ui.components.InkDivider
import com.booklit.reader.ui.components.InkField
import com.booklit.reader.ui.components.InkGlyph
import com.booklit.reader.ui.components.LetterpressButton
import com.booklit.reader.ui.components.MarkerHeading
import com.booklit.reader.ui.components.PaperCard
import com.booklit.reader.ui.components.ProgressRule
import com.booklit.reader.ui.components.SectionLabel
import com.booklit.reader.ui.components.SpacerH
import com.booklit.reader.ui.theme.BooklitType
import com.booklit.reader.ui.theme.Space
import com.booklit.reader.ui.theme.paperInk

/**
 * One book, and everything a reader can do with it.
 *
 * This is the sheet the website has had all along: start reading, move the
 * bookmark, close the book, put it on the waiting pile, set it aside, take it off
 * the shelf. Each of those is a server write through `/api/books`, so the same
 * changes appear on the website and the Windows app — the phone is not keeping a
 * private opinion about your library.
 */
@Composable
fun BookSheet(
    book: Book,
    busy: Boolean,
    onStartReading: () -> Unit,
    onStatus: (String) -> Unit,
    onPage: (Int) -> Unit,
    onRemove: () -> Unit,
    onClose: () -> Unit
) {
    val colors = paperInk
    var pageDraft by remember(book.id) { mutableStateOf(book.currentPage.toString()) }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(Space.gutter),
        verticalArrangement = Arrangement.spacedBy(Space.sm)
    ) {
        MarkerHeading(text = book.title, hand = book.author)

        PaperCard(padding = Space.md) {
            Text(
                text = if (book.status == "finished") {
                    "Finished · ${book.pageCount} pages"
                } else {
                    "p.${book.currentPage} of ${book.pageCount} · ${book.status}"
                },
                style = BooklitType.small,
                color = colors.inkMute
            )
            SpacerH(8.dp)
            ProgressRule(book.progress, height = 5.dp)
        }

        InkDivider()
        SectionLabel("Read it")

        Row(horizontalArrangement = Arrangement.spacedBy(Space.xs)) {
            LetterpressButton(
                label = "Start reading",
                onClick = onStartReading,
                glyph = InkGlyph.Clock,
                modifier = Modifier.weight(1f)
            )
            GhostButton(
                label = if (book.status == "finished") "Re-read" else "Finished",
                onClick = { onStatus("finished") },
                modifier = Modifier.weight(1f),
                glyph = InkGlyph.Check
            )
        }

        SectionLabel("Move the bookmark")
        InkField(
            value = pageDraft,
            onValueChange = { text -> pageDraft = text.filter { it.isDigit() } },
            label = "Page you are on",
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number)
        )
        GhostButton(
            label = "Save the bookmark",
            onClick = { pageDraft.toIntOrNull()?.let(onPage) },
            glyph = InkGlyph.Clock
        )

        SectionLabel("The shelf")
        Row(horizontalArrangement = Arrangement.spacedBy(Space.xs)) {
            GhostButton(
                label = "Waiting pile",
                onClick = { onStatus("tbr") },
                modifier = Modifier.weight(1f)
            )
            GhostButton(
                label = "Set aside",
                onClick = { onStatus("paused") },
                modifier = Modifier.weight(1f)
            )
        }
        GhostButton(label = "Back to reading", onClick = { onStatus("reading") }, glyph = InkGlyph.Book)
        GhostButton(label = "Take off the shelf", onClick = onRemove, glyph = InkGlyph.Close)

        SpacerH(Space.xs)
        HandNote(
            if (busy) "Saving to your account…"
            else "Saved to your account, not to this phone. Open Booklit anywhere and it is the same shelf."
        )
        GhostButton(label = "Close", onClick = onClose)
    }
}
