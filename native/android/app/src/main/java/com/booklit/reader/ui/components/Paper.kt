package com.booklit.reader.ui.components

import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.booklit.reader.ui.theme.paperInk

/**
 * The Android surface of the Booklit design language.
 *
 * Three ideas, borrowed from a real desk: a card is a sheet of paper, a primary
 * action is letterpress (it presses into the page), and a tab is an index card
 * rising out of the sheet.
 */

@Composable
fun PaperCard(
    modifier: Modifier = Modifier,
    padding: Dp = 16.dp,
    content: @Composable ColumnScope.() -> Unit
) {
    val colors = paperInk
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(16.dp))
            .background(colors.surface)
            .border(1.dp, colors.line, RoundedCornerShape(16.dp))
            .padding(padding),
        content = content
    )
}

@Composable
fun LetterpressButton(
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    tone: Color? = null,
    trailing: (@Composable () -> Unit)? = null
) {
    val colors = paperInk
    val background = tone ?: colors.accent
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val lift by animateDpAsState(if (pressed && enabled) 1.dp else 3.dp, label = "press")
    val alpha by animateFloatAsState(if (enabled) 1f else 0.45f, label = "enabled")

    Box(
        modifier = modifier
            .height(48.dp)
            .fillMaxWidth()
            .drawBehind {
                // The ink edge under the plate: the button sits on the page.
                drawRoundRect(
                    color = background.copy(alpha = 0.55f * alpha),
                    topLeft = Offset(0f, lift.toPx()),
                    size = size.copy(height = size.height - lift.toPx()),
                    cornerRadius = androidx.compose.ui.geometry.CornerRadius(14.dp.toPx())
                )
            }
            .padding(bottom = lift)
            .clip(RoundedCornerShape(14.dp))
            .background(background.copy(alpha = alpha))
            .clickable(
                interactionSource = interaction,
                indication = null,
                enabled = enabled,
                onClick = onClick
            ),
        contentAlignment = Alignment.Center
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.Center
        ) {
            if (trailing != null) {
                trailing()
                Spacer(Modifier.width(8.dp))
            }
            Text(
                text = label,
                color = colors.onAccent,
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                letterSpacing = 0.2.sp
            )
        }
    }
}

@Composable
fun GhostButton(
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true
) {
    val colors = paperInk
    Box(
        modifier = modifier
            .height(44.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(colors.surface)
            .border(1.dp, colors.lineStrong, RoundedCornerShape(12.dp))
            .clickable(enabled = enabled, onClick = onClick),
        contentAlignment = Alignment.Center
    ) {
        Text(
            text = label,
            color = if (enabled) colors.ink else colors.inkMute,
            fontSize = 12.sp,
            fontWeight = FontWeight.SemiBold
        )
    }
}

@Composable
fun InkField(
    value: String,
    onValueChange: (String) -> Unit,
    label: String,
    modifier: Modifier = Modifier,
    placeholder: String = "",
    isPassword: Boolean = false,
    keyboardOptions: KeyboardOptions = KeyboardOptions.Default
) {
    val colors = paperInk
    Column(modifier = modifier) {
        Text(
            text = label.uppercase(),
            color = colors.inkMute,
            fontSize = 10.sp,
            fontWeight = FontWeight.SemiBold,
            letterSpacing = 1.2.sp
        )
        Spacer(Modifier.height(6.dp))
        BasicTextField(
            value = value,
            onValueChange = onValueChange,
            singleLine = true,
            keyboardOptions = keyboardOptions,
            visualTransformation = if (isPassword) {
                VisualTransformation { text ->
                    androidx.compose.ui.text.input.TransformedText(
                        androidx.compose.ui.text.AnnotatedString("•".repeat(text.text.length)),
                        androidx.compose.ui.text.input.OffsetMapping.Identity
                    )
                }
            } else {
                VisualTransformation.None
            },
            textStyle = TextStyle(
                color = colors.ink,
                fontSize = 15.sp,
                fontFamily = com.booklit.reader.ui.theme.BooklitSans
            ),
            cursorBrush = SolidColor(colors.accent),
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(12.dp))
                .background(colors.surface)
                .border(1.dp, colors.lineStrong, RoundedCornerShape(12.dp))
                .padding(horizontal = 14.dp, vertical = 14.dp),
            decorationBox = { inner ->
                Box {
                    if (value.isEmpty() && placeholder.isNotEmpty()) {
                        Text(text = placeholder, color = colors.inkMute, fontSize = 15.sp)
                    }
                    inner()
                }
            }
        )
    }
}

@Composable
fun Chip(text: String, accent: Boolean = false, modifier: Modifier = Modifier) {
    val colors = paperInk
    Box(
        modifier = modifier
            .clip(RoundedCornerShape(999.dp))
            .background(if (accent) colors.accentSoft else colors.surfaceAlt)
            .border(
                1.dp,
                if (accent) Color.Transparent else colors.line,
                RoundedCornerShape(999.dp)
            )
            .padding(horizontal = 8.dp, vertical = 3.dp)
    ) {
        Text(
            text = text,
            color = if (accent) colors.accent else colors.inkSoft,
            fontSize = 10.sp,
            fontWeight = FontWeight.SemiBold
        )
    }
}

/** A progress rule: a pencil-thin line filled with spruce, never a fat pill. */
@Composable
fun ProgressRule(progress: Float, modifier: Modifier = Modifier, height: Dp = 6.dp) {
    val colors = paperInk
    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(height)
            .clip(RoundedCornerShape(999.dp))
            .background(colors.surfaceAlt)
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth(progress.coerceIn(0f, 1f))
                .height(height)
                .clip(RoundedCornerShape(999.dp))
                .background(colors.accent)
        )
    }
}

/** The ink stamp used for the Honest Rate — rotated a degree and a half. */
@Composable
fun HonestyStamp(score: Int, modifier: Modifier = Modifier) {
    val colors = paperInk
    Box(
        modifier = modifier
            .clip(RoundedCornerShape(8.dp))
            .border(1.dp, colors.accent.copy(alpha = 0.45f), RoundedCornerShape(8.dp))
            .padding(horizontal = 10.dp, vertical = 4.dp)
    ) {
        Text(
            text = "$score/1000 HONEST",
            color = colors.accent,
            fontSize = 9.sp,
            fontWeight = FontWeight.Bold,
            letterSpacing = 1.2.sp
        )
    }
}

/** Section label in the index-card language: small, spaced, quiet. */
@Composable
fun SectionLabel(text: String, modifier: Modifier = Modifier) {
    Text(
        text = text.uppercase(),
        color = paperInk.inkMute,
        fontSize = 10.sp,
        fontWeight = FontWeight.SemiBold,
        letterSpacing = 1.6.sp,
        modifier = modifier
    )
}

/** A drawn open book used as the empty-shelf mark — no asset, no icon pack. */
@Composable
fun OpenBookMark(modifier: Modifier = Modifier, tint: Color? = null) {
    val colors = paperInk
    val color = tint ?: colors.ink
    Canvas(modifier = modifier.size(44.dp)) {
        val w = size.width
        val h = size.height
        val left = Path().apply {
            moveTo(w * 0.47f, h * 0.34f)
            lineTo(w * 0.08f, h * 0.42f)
            lineTo(w * 0.08f, h * 0.78f)
            lineTo(w * 0.47f, h * 0.70f)
            close()
        }
        val right = Path().apply {
            moveTo(w * 0.53f, h * 0.34f)
            lineTo(w * 0.92f, h * 0.42f)
            lineTo(w * 0.92f, h * 0.78f)
            lineTo(w * 0.53f, h * 0.70f)
            close()
        }
        drawPath(left, color)
        drawPath(right, color)
        val flame = Path().apply {
            moveTo(w * 0.50f, h * 0.05f)
            lineTo(w * 0.58f, h * 0.22f)
            lineTo(w * 0.50f, h * 0.33f)
            lineTo(w * 0.42f, h * 0.22f)
            close()
        }
        drawPath(flame, colors.accent)
    }
}

/** Thin ruled divider, like the line between two entries in a notebook. */
@Composable
fun InkDivider(modifier: Modifier = Modifier) {
    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(1.dp)
            .background(paperInk.line)
    )
}

@Composable
fun HairlineFrame(modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    val colors = paperInk
    Box(
        modifier = modifier.border(BorderStroke(1.dp, colors.line), RoundedCornerShape(16.dp))
    ) { content() }
}

/** Book spine drawn with two rules: cloth boards, not a gradient. */
@Composable
fun BookSpine(
    title: String,
    width: Dp = 56.dp,
    height: Dp = 78.dp,
    modifier: Modifier = Modifier,
    index: Int = 0
) {
    val colors = paperInk
    val cloth = if (index % 3 == 1) colors.ink else colors.accentDeep
    val label = if (index % 3 == 1) colors.paper else colors.onAccent
    Box(
        modifier = modifier
            .size(width = width, height = height)
            .clip(RoundedCornerShape(topStart = 2.dp, bottomStart = 2.dp, topEnd = 5.dp, bottomEnd = 5.dp))
            .background(cloth)
    ) {
        Canvas(Modifier.matchParentSize()) {
            drawRect(Color.Black.copy(alpha = 0.22f), size = androidx.compose.ui.geometry.Size(5f, size.height))
            drawLine(
                color = Color.White.copy(alpha = 0.14f),
                start = Offset(6f, 0f),
                end = Offset(6f, size.height),
                strokeWidth = 1f
            )
            drawLine(
                color = label.copy(alpha = 0.5f),
                start = Offset(size.width * 0.2f, size.height * 0.38f),
                end = Offset(size.width * 0.8f, size.height * 0.38f),
                strokeWidth = 1.5f
            )
            drawRect(
                color = label.copy(alpha = 0.12f),
                topLeft = Offset(0f, size.height * 0.74f),
                size = androidx.compose.ui.geometry.Size(size.width, size.height * 0.02f)
            )
        }
        Text(
            text = title,
            color = label,
            fontSize = 8.sp,
            lineHeight = 10.sp,
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier
                .align(Alignment.TopStart)
                .padding(start = 10.dp, end = 6.dp, top = 10.dp)
                .height(height * 0.6f)
        )
    }
}

/** A hairline circle used for avatars: initials on paper, no photos anywhere. */
@Composable
fun InitialSeal(initials: String, size: Dp = 40.dp, modifier: Modifier = Modifier) {
    val colors = paperInk
    Box(
        modifier = modifier
            .size(size)
            .clip(RoundedCornerShape(999.dp))
            .background(colors.accentSoft)
            .border(1.dp, colors.accent.copy(alpha = 0.25f), RoundedCornerShape(999.dp)),
        contentAlignment = Alignment.Center
    ) {
        Text(
            text = initials.take(2).uppercase(),
            color = colors.accent,
            fontSize = (size.value * 0.34f).sp,
            fontWeight = FontWeight.SemiBold
        )
    }
}

@Composable
fun SpacerH(height: Dp) = Spacer(Modifier.height(height))

@Composable
fun SpacerW(width: Dp) = Spacer(Modifier.width(width))

/** Tappable row used by lists: no ripple, because paper does not ripple. */
@Composable
fun PaperRow(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    content: @Composable androidx.compose.foundation.layout.RowScope.() -> Unit
) {
    Row(
        modifier = modifier
            .fillMaxWidth()
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                onClick = onClick
            )
            .padding(vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        content = content
    )
}

/** Underline drawn by hand under a heading (the pencil "marker" from the web). */
@Composable
fun MarkerHeading(text: String, modifier: Modifier = Modifier) {
    val colors = paperInk
    Column(modifier = modifier) {
        Text(
            text = text,
            color = colors.ink,
            fontSize = 22.sp,
            fontFamily = com.booklit.reader.ui.theme.BooklitSerif,
            fontWeight = FontWeight.SemiBold
        )
        Spacer(Modifier.height(4.dp))
        Canvas(Modifier.width(64.dp).height(4.dp)) {
            val path = Path().apply {
                moveTo(0f, size.height * 0.7f)
                cubicTo(
                    size.width * 0.3f,
                    0f,
                    size.width * 0.7f,
                    size.height,
                    size.width,
                    size.height * 0.35f
                )
            }
            drawPath(path, colors.accent, style = Stroke(width = 2.5f))
        }
    }
}
