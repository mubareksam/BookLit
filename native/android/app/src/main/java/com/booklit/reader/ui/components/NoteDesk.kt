package com.booklit.reader.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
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
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.zIndex
import com.booklit.reader.data.Note
import com.booklit.reader.data.NoteLayout
import com.booklit.reader.ui.theme.BooklitType
import com.booklit.reader.ui.theme.Radius
import com.booklit.reader.ui.theme.Space
import com.booklit.reader.ui.theme.paperInk
import kotlin.math.roundToInt

/**
 * The desk, on the phone.
 *
 * The website put stickies on a 3000 x 2000 sheet because a scrap of paper is a
 * thing you move, not a row in a list. This is the same sheet: pinch to zoom,
 * drag bare desk to pan, drag a sticky to move it, drop it on the bin to bin it,
 * tap the desk to start a new one. Positions are board coordinates — the same
 * numbers the browser writes — so a note dragged here is in that place there.
 *
 * Handwriting is the default voice: these are margin thoughts, not form fields.
 */
private const val BOARD_W = 3000f
private const val BOARD_H = 2000f
private const val SNAP = 8f
private const val MIN_ZOOM = 0.35f
private const val MAX_ZOOM = 1.6f

private data class DragState(
    val id: String,
    val x: Float,
    val y: Float,
    val overBin: Boolean
)

@Composable
fun NoteDesk(
    stickies: List<Note>,
    onOpen: (Note) -> Unit,
    onMove: (Note, NoteLayout) -> Unit,
    onDelete: (Note) -> Unit,
    onCreate: (NoteLayout) -> Unit,
    modifier: Modifier = Modifier
) {
    val colors = paperInk
    // Pan is in pixels; a board unit is one pixel at zoom 1.
    var pan by remember { mutableStateOf(Offset(28f, 22f)) }
    var zoom by remember { mutableStateOf(0.6f) }
    var drag by remember { mutableStateOf<DragState?>(null) }

    BoxWithConstraints(
        modifier = modifier
            .fillMaxWidth()
            .height(420.dp)
            .clip(RoundedCornerShape(Radius.sheet))
            .background(colors.surfaceAlt)
            .border(1.dp, colors.line, RoundedCornerShape(Radius.sheet))
    ) {
        val viewportW = constraints.maxWidth.toFloat()
        val viewportH = constraints.maxHeight.toFloat()
        val binCenter = Offset(viewportW / 2f, viewportH - 62f)
        val binRadius = 66f

        fun overBin(boardX: Float, boardY: Float): Boolean {
            val screen = Offset(boardX * zoom + pan.x, boardY * zoom + pan.y)
            return (screen - binCenter).getDistance() < binRadius
        }

        Box(
            modifier = Modifier
                .fillMaxSize()
                .pointerInput(Unit) {
                    detectTransformGestures { _, panChange, zoomChange, _ ->
                        if (drag == null) {
                            pan += panChange
                            zoom = (zoom * zoomChange).coerceIn(MIN_ZOOM, MAX_ZOOM)
                        }
                    }
                }
                .pointerInput(Unit) {
                    detectTapGestures { position ->
                        val boardX = (position.x - pan.x) / zoom
                        val boardY = (position.y - pan.y) / zoom
                        onCreate(
                            NoteLayout(
                                x = ((boardX / SNAP).roundToInt() * SNAP).toDouble(),
                                y = ((boardY / SNAP).roundToInt() * SNAP).toDouble(),
                                w = 248.0,
                                h = 196.0,
                                tint = NoteLayout.TINTS[stickies.size % NoteLayout.TINTS.size],
                                font = "hand",
                                tilt = if (stickies.size % 2 == 0) -1.4 else 1.2,
                                z = 10 + stickies.size
                            )
                        )
                    }
                }
        ) {
            stickies.forEachIndexed { index, note ->
                val layout = note.layoutOr(index)
                val live = drag?.takeIf { it.id == note.id }
                val boardX = live?.x ?: layout.x.toFloat()
                val boardY = live?.y ?: layout.y.toFloat()
                val screenX = boardX * zoom + pan.x
                val screenY = boardY * zoom + pan.y

                // Cull: a desk can hold hundreds of scraps, a viewport shows a few.
                if (screenX < -420f || screenY < -360f || screenX > viewportW || screenY > viewportH) {
                    return@forEachIndexed
                }

                StickyPaper(
                    note = note,
                    tint = parseTint(layout.tint),
                    hand = layout.font == "hand",
                    tilt = layout.tilt.toFloat(),
                    widthDp = (layout.w * zoom).toFloat(),
                    heightDp = (layout.h * zoom).toFloat(),
                    modifier = Modifier
                        .zIndex(if (live != null) 9999f else layout.z.toFloat())
                        .offset { IntOffset(screenX.roundToInt(), screenY.roundToInt()) }
                        .pointerInput(note.id, zoom) {
                            detectDragGestures(
                                onDragStart = {
                                    drag = DragState(note.id, layout.x.toFloat(), layout.y.toFloat(), false)
                                },
                                onDrag = { change, amount ->
                                    change.consume()
                                    val current = drag ?: return@detectDragGestures
                                    val nextX = (current.x + amount.x / zoom).coerceIn(0f, BOARD_W - 160f)
                                    val nextY = (current.y + amount.y / zoom).coerceIn(0f, BOARD_H - 120f)
                                    drag = current.copy(
                                        x = nextX,
                                        y = nextY,
                                        overBin = overBin(nextX, nextY)
                                    )
                                },
                                onDragEnd = {
                                    val finished = drag
                                    drag = null
                                    if (finished != null) {
                                        if (finished.overBin) {
                                            onDelete(note)
                                        } else {
                                            // One write per drag, on the drop — never per frame.
                                            onMove(
                                                note,
                                                layout.copy(
                                                    x = ((finished.x / SNAP).roundToInt() * SNAP).toDouble(),
                                                    y = ((finished.y / SNAP).roundToInt() * SNAP).toDouble(),
                                                    z = 10 + stickies.size
                                                )
                                            )
                                        }
                                    }
                                },
                                onDragCancel = { drag = null }
                            )
                        }
                        .pointerInput(note.id) {
                            detectTapGestures(onTap = { onOpen(note) })
                        }
                )
            }

            // The bin, but only while a scrap is in the air.
            val live = drag
            if (live != null) {
                Box(
                    modifier = Modifier
                        .align(Alignment.BottomCenter)
                        .padding(bottom = 14.dp)
                        .size(if (live.overBin) 74.dp else 60.dp)
                        .clip(CircleShape)
                        .background(
                            if (live.overBin) colors.danger.copy(alpha = 0.92f)
                            else colors.ink.copy(alpha = 0.55f)
                        ),
                    contentAlignment = Alignment.Center
                ) {
                    InkIcon(
                        glyph = InkGlyph.Close,
                        size = if (live.overBin) 26.dp else 22.dp,
                        tint = colors.paper
                    )
                }
            }

            Row(
                modifier = Modifier.align(Alignment.TopEnd).padding(Space.xs),
                verticalAlignment = Alignment.CenterVertically
            ) {
                MiniSheetButton("−") { zoom = (zoom - 0.15f).coerceIn(MIN_ZOOM, MAX_ZOOM) }
                MiniSheetButton("+") { zoom = (zoom + 0.15f).coerceIn(MIN_ZOOM, MAX_ZOOM) }
                MiniSheetButton("◎") {
                    zoom = 0.6f
                    pan = Offset(28f, 22f)
                }
            }

            if (stickies.isEmpty()) {
                Column(
                    modifier = Modifier.align(Alignment.Center).padding(Space.lg),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    Text("A bare desk", style = BooklitType.heading, color = colors.ink)
                    SpacerH(2.dp)
                    Text(
                        text = "Tap anywhere to leave the first scrap.",
                        style = BooklitType.small,
                        color = colors.inkMute
                    )
                }
            }
        }
    }
}

@Composable
private fun MiniSheetButton(label: String, onClick: () -> Unit) {
    val colors = paperInk
    Box(
        modifier = Modifier
            .padding(start = 4.dp)
            .size(30.dp)
            .clip(RoundedCornerShape(9.dp))
            .background(colors.surface.copy(alpha = 0.92f))
            .border(1.dp, colors.line, RoundedCornerShape(9.dp))
            .pointerInput(label) { detectTapGestures { onClick() } },
        contentAlignment = Alignment.Center
    ) {
        Text(label, style = BooklitType.small, color = colors.inkSoft)
    }
}

@Composable
private fun StickyPaper(
    note: Note,
    tint: Color,
    hand: Boolean,
    tilt: Float,
    widthDp: Float,
    heightDp: Float,
    modifier: Modifier
) {
    val colors = paperInk
    Column(
        modifier = modifier
            .rotate(tilt)
            .width(widthDp.dp)
            .height(heightDp.dp)
            .clip(RoundedCornerShape(3.dp))
            .background(tint)
            .padding(Space.sm)
    ) {
        if (note.title.isNotBlank()) {
            Text(
                text = note.title,
                style = if (hand) BooklitType.hand else BooklitType.subheading,
                color = colors.ink,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis
            )
            SpacerH(2.dp)
        }
        Text(
            text = note.body.ifBlank { note.title },
            style = if (hand) {
                BooklitType.hand.copy(fontSize = BooklitType.hand.fontSize * 0.86f)
            } else {
                BooklitType.small
            },
            color = colors.inkSoft,
            maxLines = 6,
            overflow = TextOverflow.Ellipsis
        )
    }
}

/** Any colour a sticky can be, including one picked in the browser. */
fun parseTint(value: String): Color {
    val hex = value.removePrefix("#")
    return try {
        when (hex.length) {
            6 -> Color(0xFF000000L or hex.toLong(16))
            8 -> Color(hex.toLong(16))
            else -> Color(0xFFF6E7B4)
        }
    } catch (_: NumberFormatException) {
        Color(0xFFF6E7B4)
    }
}
