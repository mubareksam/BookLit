package com.booklit.reader.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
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
import androidx.compose.ui.window.Dialog
import com.booklit.reader.data.PageScanner
import com.booklit.reader.data.SearchHit
import com.booklit.reader.ui.components.Chip
import com.booklit.reader.ui.components.GhostButton
import com.booklit.reader.ui.components.InkGlyph
import com.booklit.reader.ui.components.rememberPageScan
import com.booklit.reader.ui.components.InkField
import com.booklit.reader.ui.components.LetterpressButton
import com.booklit.reader.ui.components.SectionLabel
import com.booklit.reader.ui.components.SpacerH
import com.booklit.reader.ui.theme.BooklitSerif
import com.booklit.reader.ui.theme.paperInk
import kotlinx.coroutines.delay

/**
 * Add a book. Search is debounced and the catalog answers with ranked fuzzy
 * matches, so a half-remembered title still lands — the same endpoint the
 * website uses, which is also what keeps both shelves identical.
 */
@Composable
fun AddBookDialog(
    results: List<SearchHit>,
    searching: Boolean,
    onSearch: (String) -> Unit,
    onPick: (SearchHit) -> Unit,
    onDismiss: () -> Unit
) {
    val colors = paperInk
    var query by remember { mutableStateOf("") }
    var scanNote by remember { mutableStateOf<String?>(null) }
    var scanning by remember { mutableStateOf(false) }

    // The same on-device OCR that reads a page reads the ISBN printed beside a
    // barcode, so "scan a book" needs no barcode library and no photograph leaves
    // the phone. If there is no ISBN in the frame, the words found become the
    // search — a half-seen title is still a search.
    val scanBook = rememberPageScan(
        onScanned = { payload ->
            scanning = false
            val isbn = PageScanner.findIsbn(payload.text)
            if (isbn != null) {
                query = isbn
                scanNote = "ISBN $isbn read from the cover."
            } else {
                val guess = payload.text
                    .split('\n')
                    .map { it.trim() }
                    .filter { it.length in 3..60 }
                    .maxByOrNull { it.length }
                if (guess != null) {
                    query = guess
                    scanNote = "No ISBN in the frame. Searching the words it could read."
                } else {
                    scanNote = "Nothing readable in that frame. Try the back cover, in good light."
                }
            }
        },
        onFailed = { message ->
            scanning = false
            scanNote = message
        }
    )

    LaunchedEffect(query) {
        delay(220)
        onSearch(query)
    }

    Dialog(onDismissRequest = onDismiss) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .fillMaxHeight(0.88f)
                .clip(RoundedCornerShape(18.dp))
                .background(colors.surface)
                .border(1.dp, colors.line, RoundedCornerShape(18.dp))
                .padding(16.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "Add a book",
                        color = colors.ink,
                        fontSize = 19.sp,
                        fontFamily = BooklitSerif,
                        fontWeight = FontWeight.SemiBold
                    )
                    Text(
                        text = "Fuzzy search — typos are fine.",
                        color = colors.inkMute,
                        fontSize = 11.sp
                    )
                }
                Text(
                    text = "Close",
                    color = colors.accent,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.clickable(onClick = onDismiss)
                )
            }

            SpacerH(12.dp)
            InkField(
                value = query,
                onValueChange = { query = it },
                label = "Title, author or ISBN",
                placeholder = "e.g. dune, Ishiguro, 9780441013593"
            )
            SpacerH(8.dp)
            GhostButton(
                label = if (scanning) "Reading the cover…" else "Scan a book",
                onClick = {
                    scanning = true
                    scanNote = null
                    scanBook()
                },
                glyph = InkGlyph.Camera
            )
            scanNote?.let { note ->
                SpacerH(2.dp)
                Text(text = note, color = colors.inkMute, fontSize = 11.sp)
            }
            SpacerH(10.dp)
            SectionLabel(if (searching) "Searching…" else "${results.size} matches")

            LazyColumn(
                modifier = Modifier.fillMaxWidth().weight(1f),
                verticalArrangement = Arrangement.spacedBy(2.dp)
            ) {
                items(results) { hit ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { onPick(hit) }
                            .padding(vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = hit.title,
                                color = colors.ink,
                                fontSize = 14.sp,
                                fontWeight = FontWeight.Medium
                            )
                            Text(
                                text = "${hit.author} · ${hit.pageCount}p",
                                color = colors.inkMute,
                                fontSize = 11.sp
                            )
                        }
                        Chip("add", accent = true)
                    }
                }
            }

            SpacerH(8.dp)
            LetterpressButton(
                label = "Add the book I typed below",
                onClick = {
                    onPick(
                        SearchHit(
                            title = query.ifBlank { "Untitled" },
                            author = "Unknown",
                            isbn = "",
                            pageCount = 300,
                            genre = listOf("general_nonfiction"),
                            difficulty = 3,
                            description = ""
                        )
                    )
                }
            )
        }
    }
}
