package com.booklit.reader.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.booklit.reader.data.FeedEntry
import com.booklit.reader.ui.components.InitialSeal
import com.booklit.reader.ui.components.InkDivider
import com.booklit.reader.ui.components.MarkerHeading
import com.booklit.reader.ui.components.PaperCard
import com.booklit.reader.ui.components.SpacerH
import com.booklit.reader.ui.theme.paperInk

/**
 * The table where your readers sit. Verified activity only — sparks and tethers,
 * not a timeline of opinions.
 */
@Composable
fun FeedScreen(feed: List<FeedEntry>, onRefresh: () -> Unit) {
    val colors = paperInk
    LazyColumn(
        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        item {
            Row(
                modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                MarkerHeading("Feed & readers", modifier = Modifier.weight(1f))
                Text(
                    text = "Refresh",
                    color = colors.accent,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.padding(end = 4.dp)
                )
            }
        }

        if (feed.isEmpty()) {
            item {
                PaperCard {
                    Text(
                        text = "Quiet at this table",
                        color = colors.ink,
                        fontSize = 16.sp,
                        fontFamily = com.booklit.reader.ui.theme.BooklitSerif,
                        fontWeight = FontWeight.SemiBold
                    )
                    SpacerH(4.dp)
                    Text(
                        text = "Tether with another reader on the website and their verified sessions appear here — every spark is real.",
                        color = colors.inkMute,
                        fontSize = 12.sp,
                        lineHeight = 17.sp
                    )
                }
            }
        } else {
            items(feed.take(30)) { entry ->
                Row(
                    modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    InitialSeal(initials = entry.username)
                    SpacerH(0.dp)
                    Column(modifier = Modifier.weight(1f).padding(start = 12.dp)) {
                        Text(
                            text = "@${entry.username}",
                            color = colors.ink,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                        Text(
                            text = entry.summary,
                            color = colors.inkSoft,
                            fontSize = 12.sp,
                            lineHeight = 17.sp
                        )
                        Text(
                            text = entry.whenLabel,
                            color = colors.inkMute,
                            fontSize = 10.sp
                        )
                    }
                }
                InkDivider()
            }
        }

        item { SpacerH(24.dp) }
    }
}
