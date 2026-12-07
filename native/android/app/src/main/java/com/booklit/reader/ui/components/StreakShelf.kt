package com.booklit.reader.ui.components

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import com.booklit.reader.data.JourneyRules
import com.booklit.reader.ui.theme.BooklitType
import com.booklit.reader.ui.theme.Radius
import com.booklit.reader.ui.theme.Space
import com.booklit.reader.ui.theme.paperInk
import kotlin.math.roundToInt

/**
 * A streak, drawn as a shelf.
 *
 * Not a row of tally marks — Booklit does not use them — and not a flame. One
 * book per day read, leaning the way the rules say it leans, and a second shelf
 * when the first one fills. An empty day is a gap on the shelf, which is a
 * truthful thing to look at.
 *
 * The spine shapes come from [JourneyRules.shelfFor], which is the same function
 * the website draws from, so a twelve-day streak looks like the same twelve
 * books everywhere.
 */
@Composable
fun StreakShelf(
    streakDays: Int,
    modifier: Modifier = Modifier
) {
    val colors = paperInk
    val shelves = JourneyRules.shelfFor(streakDays)
    Row(modifier = modifier.fillMaxWidth(), verticalAlignment = Alignment.Bottom) {
        Column(Modifier.weight(1f)) {
            Text(
                text = if (streakDays <= 0) "No shelf yet" else "$streakDays ${if (streakDays == 1) "day" else "days"} running",
                style = BooklitType.subheading,
                color = colors.ink
            )
            SpacerH(1.dp)
            Text(
                text = when {
                    streakDays <= 0 -> "Log one verified session and a book appears here."
                    shelves.uncounted > 0 -> "${shelves.uncounted} more not drawn — the shelf has limits, the reading does not."
                    else -> "One book per day you actually read."
                },
                style = BooklitType.small,
                color = colors.inkMute
            )
        }
    }
    SpacerH(Space.sm)

    val sweep by animateFloatAsState(
        targetValue = if (streakDays <= 0) 0f else 1f,
        animationSpec = tween(durationMillis = 520),
        label = "shelf"
    )

    Column(
        modifier = Modifier.fillMaxWidth(),
        verticalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(6.dp)
    ) {
        shelves.rows.forEachIndexed { rowIndex, spines ->
            val rowHeight = 96.dp
            Canvas(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(rowHeight)
            ) {
                val unit = size.width / (JourneyRules.SHELF_CAPACITY * 16f)
                val baseline = size.height - 3f
                var x = 6f
                spines.forEachIndexed { index, spine ->
                    val width = spine.width * unit
                    val height = spine.height * unit * 1.05f
                    val filled = spine.filled && sweep > 0f
                    val body = if (filled) tintFor(index, colors.ink, colors.accentDeep) else colors.line
                    val lean = spine.lean.toFloat()

                    // A book with a bottom edge on the shelf and a slight lean.
                    val topLeft = Offset(x + lean * 0.6f, baseline - height)
                    val topRight = Offset(x + width + lean, baseline - height)
                    val path = androidx.compose.ui.graphics.Path().apply {
                        moveTo(topLeft.x, topLeft.y)
                        lineTo(topRight.x, topRight.y)
                        lineTo(x + width, baseline)
                        lineTo(x, baseline)
                        close()
                    }
                    drawPath(path, color = body, alpha = if (filled) 0.92f else 0.5f)
                    // The spine's tool band: two rules near the top, in paper ink.
                    if (filled) {
                        drawLine(
                            color = colors.paper.copy(alpha = 0.55f),
                            start = Offset(topLeft.x + 1.5f, topLeft.y + height * 0.18f),
                            end = Offset(topRight.x - 1.5f, topRight.y + height * 0.18f),
                            strokeWidth = 1f
                        )
                        drawLine(
                            color = colors.paper.copy(alpha = 0.35f),
                            start = Offset(topLeft.x + 1.5f, topLeft.y + height * 0.26f),
                            end = Offset(topRight.x - 1.5f, topRight.y + height * 0.26f),
                            strokeWidth = 1f
                        )
                    }
                    x += width + 2f * unit
                }
                // The shelf board itself.
                drawLine(
                    color = colors.inkMute.copy(alpha = 0.65f),
                    start = Offset(0f, baseline),
                    end = Offset(size.width, baseline),
                    strokeWidth = 2.2f
                )
                drawLine(
                    color = colors.inkMute.copy(alpha = 0.25f),
                    start = Offset(0f, baseline + 2f),
                    end = Offset(size.width, baseline + 2f),
                    strokeWidth = 1f
                )
            }
        }
    }
}

/**
 * Cloth colours for spines, cycled by position: the same index is the same
 * colour in every client and on every redraw.
 */
private fun tintFor(index: Int, ink: Color, accent: Color): Color {
    val palette = listOf(
        Color(0xFF7A3B32), // oxblood
        Color(0xFF2F5545), // bottle green
        Color(0xFF3A4A63), // slate blue
        Color(0xFF8A6A2F), // ochre cloth
        accent,
        ink.copy(alpha = 0.85f)
    )
    return palette[index % palette.size]
}

/**
 * The Journey plate: the title held, and the distance to the next one in real
 * terms — verified sessions and finished books, never hours logged.
 */
@Composable
fun JourneyPlate(
    verifiedSessions: Int,
    booksFinished: Int,
    modifier: Modifier = Modifier
) {
    val colors = paperInk
    val state = JourneyRules.forReader(verifiedSessions, booksFinished)
    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(Radius.plate))
            .background(colors.surfaceAlt)
            .padding(Space.md)
    ) {
        SectionLabel("Reader's Journey")
        SpacerH(4.dp)
        Text(state.level.label, style = BooklitType.heading, color = colors.ink)
        SpacerH(2.dp)
        Text(
            text = state.next?.blurb ?: "There is no title above this one. Keep the shelf tidy.",
            style = BooklitType.small,
            color = colors.inkMute
        )
        SpacerH(Space.xs)
        ProgressRule(state.progress)
        SpacerH(Space.xs)
        Text(
            text = if (state.next == null) {
                "${state.points} points · all from verified reading"
            } else {
                "${state.toNext} points to ${state.next.label} · ${verifiedSessions} verified sessions, ${booksFinished} closed"
            },
            style = BooklitType.small.copy(color = colors.inkSoft)
        )
        SpacerH(2.dp)
        Text(
            text = "Unverified logging never moves this.",
            style = BooklitType.label.copy(color = colors.inkMute)
        )
    }
}

/** Small helper so the plate and the shelf round the same way. */
internal fun rounded(value: Float): Int = (value * 100).roundToInt()
