package com.booklit.reader.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.booklit.reader.data.Book
import com.booklit.reader.ui.components.BookSpine
import com.booklit.reader.ui.components.Chip
import com.booklit.reader.ui.components.GhostButton
import com.booklit.reader.ui.components.MarkerHeading
import com.booklit.reader.ui.components.PaperCard
import com.booklit.reader.ui.components.ProgressRule
import com.booklit.reader.ui.components.SpacerH
import com.booklit.reader.ui.theme.BooklitSerif
import com.booklit.reader.ui.theme.paperInk

/**
 * The shelf. Cloth spines in two bindings, no stock photos, no cover scraping:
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
        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        item {
            Row(
                modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                MarkerHeading("Library", modifier = Modifier.weight(1f))
                Box(Modifier.width(120.dp)) {
                    GhostButton(label = "Add book", onClick = onAddBook)
                }
            }
        }

        item {
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                listOf("reading" to "Reading", "finished" to "Finished", "all" to "All").forEach { (value, label) ->
                    val active = filter == value
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .background(if (active) colors.ink else colors.surface)
                            .border(1.dp, if (active) colors.ink else colors.line, RoundedCornerShape(999.dp))
                            .clickable { filter = value }
                            .padding(horizontal = 12.dp, vertical = 6.dp)
                    ) {
                        Text(
                            text = label,
                            color = if (active) colors.paper else colors.inkSoft,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                }
            }
        }

        if (visible.isEmpty()) {
            item {
                PaperCard {
                    Text(
                        text = if (books.isEmpty()) "Your shelf is empty."
                        else "Nothing here yet — try another filter.",
                        color = colors.ink,
                        fontSize = 15.sp,
                        fontFamily = BooklitSerif,
                        fontWeight = FontWeight.SemiBold
                    )
                    SpacerH(4.dp)
                    Text(
                        text = "Search the catalog — fuzzy search finds a book from half its title.",
                        color = colors.inkMute,
                        fontSize = 12.sp
                    )
                    SpacerH(12.dp)
                    GhostButton(label = "Find a book", onClick = onAddBook)
                }
            }
        } else {
            items(visible) { book ->
                PaperCard(modifier = Modifier.clickable { onOpenBook(book) }, padding = 12.dp) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        BookSpine(
                            title = book.title,
                            index = book.title.length + book.author.length,
                            width = 46.dp,
                            height = 66.dp
                        )
                        Spacer(Modifier.width(12.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = book.title,
                                color = colors.ink,
                                fontSize = 15.sp,
                                fontFamily = BooklitSerif,
                                fontWeight = FontWeight.SemiBold
                            )
                            Text(
                                text = book.author,
                                color = colors.inkMute,
                                fontSize = 11.sp
                            )
                            SpacerH(8.dp)
                            ProgressRule(book.progress, height = 4.dp)
                            SpacerH(6.dp)
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Chip(if (book.status == "finished") "finished" else "p.${book.currentPage}/${book.pageCount}")
                                Spacer(Modifier.weight(1f))
                                if (book.status == "finished") Chip("done", accent = true)
                            }
                        }
                    }
                }
            }
        }

        item { SpacerH(24.dp) }
    }
}
