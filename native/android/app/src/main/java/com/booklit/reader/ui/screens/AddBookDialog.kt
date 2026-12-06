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
import com.booklit.reader.data.SearchHit
import com.booklit.reader.ui.components.Chip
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

@Composable
fun SessionDialog(
    title: String,
    startPage: Int,
    pageCount: Int,
    onLog: (startPage: Int, endPage: Int, minutes: Double) -> Unit,
    onDismiss: () -> Unit
) {
    val colors = paperInk
    var from by remember { mutableStateOf(startPage.toString()) }
    var to by remember { mutableStateOf((startPage + 12).coerceAtMost(pageCount.coerceAtLeast(startPage + 1)).toString()) }
    var minutes by remember { mutableStateOf("25") }

    Dialog(onDismissRequest = onDismiss) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(18.dp))
                .background(colors.surface)
                .border(1.dp, colors.line, RoundedCornerShape(18.dp))
                .padding(18.dp)
        ) {
            Text(
                text = "Log a session",
                color = colors.ink,
                fontSize = 19.sp,
                fontFamily = BooklitSerif,
                fontWeight = FontWeight.SemiBold
            )
            Text(text = title, color = colors.inkMute, fontSize = 12.sp)
            SpacerH(14.dp)
            Row {
                InkField(
                    value = from,
                    onValueChange = { from = it.filter(Char::isDigit) },
                    label = "Start page",
                    modifier = Modifier.weight(1f)
                )
                Spacer(Modifier.width(10.dp))
                InkField(
                    value = to,
                    onValueChange = { to = it.filter(Char::isDigit) },
                    label = "End page",
                    modifier = Modifier.weight(1f)
                )
            }
            SpacerH(10.dp)
            InkField(
                value = minutes,
                onValueChange = { minutes = it.filter(Char::isDigit) },
                label = "Minutes read"
            )
            SpacerH(12.dp)
            Text(
                text = "Self-reported sessions are stored as unverified: 740/1000 honesty, no challenge credit. Scan a page on the website to make it count.",
                color = colors.inkMute,
                fontSize = 10.sp,
                lineHeight = 15.sp
            )
            SpacerH(14.dp)
            LetterpressButton(
                label = "Save to my log",
                onClick = {
                    val start = from.toIntOrNull() ?: startPage
                    val end = to.toIntOrNull() ?: start
                    val mins = minutes.toDoubleOrNull() ?: 0.0
                    if (mins > 0 && end >= start) onLog(start, end, mins)
                }
            )
            SpacerH(8.dp)
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(42.dp)
                    .clickable(onClick = onDismiss),
                contentAlignment = Alignment.Center
            ) {
                Text(text = "Cancel", color = colors.inkMute, fontSize = 12.sp, fontWeight = FontWeight.Medium)
            }
        }
    }
}
