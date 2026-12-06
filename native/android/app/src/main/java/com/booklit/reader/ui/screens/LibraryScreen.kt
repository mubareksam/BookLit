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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.booklit.reader.data.Book
import com.booklit.reader.ui.components.BookSpine
import com.booklit.reader.ui.components.Chip
import com.booklit.reader.ui.components.GhostButton
import com.booklit.reader.ui.components.InkGlyph
import com.booklit.reader.ui.components.InkIconButton
import com.booklit.reader.ui.components.MarkerHeading
import com.booklit.reader.ui.components.PaperCard
import com.booklit.reader.ui.components.ProgressRule
import com.booklit.reader.ui.components.Reveal
import com.booklit.reader.ui.components.SpacerH
import com.booklit.reader.ui.components.SpacerW
import com.booklit.reader.ui.theme.BooklitType
import com.booklit.reader.ui.theme.Radius
import com.booklit.reader.ui.theme.Space
import com.booklit.reader.ui.theme.paperInk

/**
 * The shelf. Cloth spines in three bindings, no stock photos, no cover scraping:
 * a library is a physical thing and the list should feel like one.
 */
@Composable
fun LibraryScreen(
    books: List<Book>,
    onAddBook: () -> Unit,
    onOpenBook: (Book) -> Unit
) {
    val colors = paperInk
    var filter by remember { mutableStateOf("reading") }
    val visible = books.filter {
        when (filter) {
            "reading" -> it.status == "reading"
            "finished" -> it.status == "finished"
            else -> true
        }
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
                Row(
                    modifier = Modifier.fillMaxWidth().padding(top = Space.xs),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    MarkerHeading("Library", modifier = Modifier.weight(1f), hand = "${books.size} on the shelf")
                    InkIconButton(
                        glyph = InkGlyph.Plus,
                        label = "Add a book",
                        onClick = onAddBook,
                        tint = colors.onAccent,
                        filled = false,
                        modifier = Modifier
                            .clip(RoundedCornerShape(Radius.control))
                            .background(colors.accent)
                    )
                }
            }
        }

        item {
            Reveal(index = 1) {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf("reading" to "Reading", "finished" to "Finished", "all" to "All").forEach { (value, label) ->
                        val active = filter == value
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(Radius.chip))
                                .background(if (active) colors.ink else colors.surface)
                                .clickable { filter = value }
                                .padding(horizontal = Space.sm, vertical = 7.dp)
                        ) {
                            Text(
                                text = label,
                                style = BooklitType.small.copy(fontSize = 12.sp),
                                color = if (active) colors.paper else colors.inkSoft
                            )
                        }
                    }
                }
            }
        }

        if (visible.isEmpty()) {
            item {
                Reveal(index = 2) {
                    PaperCard(padding = Space.lg) {
                        Text(
                            text = if (books.isEmpty()) "Your shelf is empty" else "Nothing on this shelf yet",
                            style = BooklitType.heading,
                            color = colors.ink
                        )
                        SpacerH(4.dp)
                        Text(
                            text = "Search the catalog — fuzzy search finds a book from half its title.",
                            style = BooklitType.small,
                            color = colors.inkMute
                        )
                        SpacerH(Space.md)
                        GhostButton(label = "Find a book", onClick = onAddBook, glyph = InkGlyph.Search)
                    }
                }
            }
        } else {
            itemsIndexed(visible) { index, book ->
                Reveal(index = 2 + index) {
                    PaperCard(
                        modifier = Modifier.clickable(
                            interactionSource = remember { androidx.compose.foundation.interaction.MutableInteractionSource() },
                            indication = null
                        ) { onOpenBook(book) },
                        padding = Space.md
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            BookSpine(
                                title = book.title,
                                index = book.title.length + book.author.length,
                                width = 48.dp,
                                height = 70.dp
                            )
                            SpacerW(Space.md)
                            Column(Modifier.weight(1f)) {
                                Text(
                                    text = book.title,
                                    style = BooklitType.subheading.copy(fontSize = 16.sp),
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
                                SpacerH(8.dp)
                                ProgressRule(book.progress, height = 4.dp)
                                SpacerH(8.dp)
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Chip(
                                        if (book.status == "finished") "finished"
                                        else "p.${book.currentPage}/${book.pageCount}"
                                    )
                                    Spacer(Modifier.weight(1f))
                                    Text(
                                        text = "${(book.progress * 100).toInt()}%",
                                        style = BooklitType.small,
                                        color = colors.inkMute
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
