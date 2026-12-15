package com.booklit.reader.ui.components

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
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
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.draw.scale
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.ImageShader
import androidx.compose.ui.graphics.Paint
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.TileMode
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.res.imageResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.booklit.reader.R
import com.booklit.reader.ui.theme.BooklitSans
import com.booklit.reader.ui.theme.BooklitType
import com.booklit.reader.ui.theme.Radius
import com.booklit.reader.ui.theme.Space
import com.booklit.reader.ui.theme.paperInk
import kotlinx.coroutines.delay

/**
 * The Android surface of the Booklit design language.
 *
 * Four ideas, borrowed from a real desk:
 *  - a sheet is paper: it has tooth, a cut edge and a shadow, and it is never a
 *    flat rectangle of #FFFDF8;
 *  - a primary action is letterpress: it presses into the page and springs back;
 *  - a tab is an index card, aligned on the same optical axis as its neighbours;
 *  - an icon is engraved: one stroke weight, one corner radius, one grid.
 */

// ---------------------------------------------------------------------------
// Paper
// ---------------------------------------------------------------------------

/** Tiling textures, loaded once and reused by every sheet on screen. */
class PaperTextures(val grain: ImageBitmap, val fibre: ImageBitmap)

@Composable
fun rememberPaperTextures(): PaperTextures {
    val grain = ImageBitmap.imageResource(R.drawable.paper_grain)
    val fibre = ImageBitmap.imageResource(R.drawable.paper_fibre)
    return remember(grain, fibre) { PaperTextures(grain, fibre) }
}

/**
 * Lays the sheet: colour, fibre, grain, cut edge (top highlight + soft bottom),
 * hairline border and a small shadow. Everything here is drawn, so it costs no
 * extra nodes and scales with density.
 */
fun Modifier.paperSheet(
    textures: PaperTextures,
    color: Color,
    line: Color,
    grainAmount: Float,
    shape: Shape = RoundedCornerShape(Radius.sheet),
    elevation: Dp = 2.dp,
    border: Boolean = true
): Modifier {
    val layered = this
        .shadow(elevation, shape, clip = false, ambientColor = Color(0x1A1B1712), spotColor = Color(0x221B1712))
        .clip(shape)
        .background(color)
        .paperTexture(textures, grainAmount)
        .drawBehind {
            // Cut edge: a lit top line and a shaded bottom line, like a sheet
            // resting on a desk rather than a card floating in space.
            drawLine(
                color = Color.White.copy(alpha = 0.55f),
                start = Offset(size.width * 0.06f, 1f),
                end = Offset(size.width * 0.94f, 1f),
                strokeWidth = 1f
            )
        }
    return if (border) {
        layered.border(1.dp, line, shape)
    } else {
        layered
    }
}

/** Fibre and grain, multiplied over whatever colour sits beneath. */
fun Modifier.paperTexture(textures: PaperTextures, amount: Float): Modifier =
    this.drawWithCache {
        val fibreShader = ImageShader(textures.fibre, TileMode.Repeated, TileMode.Repeated)
        val grainShader = ImageShader(textures.grain, TileMode.Repeated, TileMode.Repeated)
        // The tiles carry their own low alpha (peak ~18/255), so the paint
        // alpha does the rest: strong enough to see the tooth, never a haze.
        val fibrePaint = Paint().apply {
            shader = fibreShader
            alpha = (amount * 10f).coerceIn(0f, 1f)
        }
        val grainPaint = Paint().apply {
            shader = grainShader
            alpha = (amount * 16f).coerceIn(0f, 1f)
        }
        onDrawBehind {
            drawIntoCanvas { canvas ->
                canvas.nativeCanvas.drawRect(
                    0f, 0f, size.width, size.height, fibrePaint.asFrameworkPaint()
                )
                canvas.nativeCanvas.drawRect(
                    0f, 0f, size.width, size.height, grainPaint.asFrameworkPaint()
                )
            }
        }
    }

/**
 * A sheet of paper holding content. `eyebrow` prints the section label in the
 * top-left corner the way a printed card would.
 */
@Composable
fun PaperCard(
    modifier: Modifier = Modifier,
    padding: Dp = Space.md,
    eyebrow: String? = null,
    content: @Composable ColumnScope.() -> Unit
) {
    val colors = paperInk
    val textures = rememberPaperTextures()
    Column(
        modifier = modifier
            .fillMaxWidth()
            .paperSheet(
                textures = textures,
                color = colors.surface,
                line = colors.line,
                grainAmount = colors.grain
            )
            .padding(padding)
    ) {
        if (eyebrow != null) {
            SectionLabel(eyebrow)
            SpacerH(Space.sm)
        }
        content()
    }
}

/** The page itself: flat stock with texture and a printed top edge. */
@Composable
fun PaperPage(
    modifier: Modifier = Modifier,
    content: @Composable ColumnScope.() -> Unit
) {
    val colors = paperInk
    val textures = rememberPaperTextures()
    Column(
        modifier = modifier
            .fillMaxWidth()
            .background(colors.paper)
            .paperTexture(textures, colors.grain)
    ) {
        content()
    }
}

// ---------------------------------------------------------------------------
// Motion
// ---------------------------------------------------------------------------

/**
 * Entrance: content rises 10dp and fades in, staggered by list position. Long
 * enough to read as movement, short enough that it never blocks a tap.
 */
@Composable
fun Reveal(
    index: Int = 0,
    stepMillis: Int = 45,
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit
) {
    var shown by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) {
        if (index > 0) delay((index * stepMillis).toLong())
        shown = true
    }
    val progress by animateFloatAsState(
        targetValue = if (shown) 1f else 0f,
        animationSpec = tween(durationMillis = 260, easing = LinearEasing),
        label = "reveal"
    )
    Box(modifier = modifier.alpha(progress)) { content() }
}

/** Press feel shared by every tappable surface: 0.97 scale on a spring. */
@Composable
fun Modifier.pressScale(interaction: MutableInteractionSource, pressedScale: Float = 0.97f): Modifier {
    val pressed by interaction.collectIsPressedAsState()
    val scale by animateFloatAsState(
        targetValue = if (pressed) pressedScale else 1f,
        animationSpec = spring(dampingRatio = Spring.DampingRatioMediumBouncy, stiffness = Spring.StiffnessMediumLow),
        label = "pressScale"
    )
    return this.scale(scale)
}

// ---------------------------------------------------------------------------
// Buttons
// ---------------------------------------------------------------------------

/**
 * Letterpress: a spruce plate pressed into the paper. The plate lifts 2dp when
 * idle and sits flat when pressed, so the button feels like it moves under the
 * thumb. Text is never allowed to touch the plate's edge.
 */
@Composable
fun LetterpressButton(
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    loading: Boolean = false,
    tone: Color? = null,
    glyph: InkGlyph? = null,
    trailing: (@Composable () -> Unit)? = null
) {
    val colors = paperInk
    val background = tone ?: colors.accent
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val lift by animateDpAsState(
        targetValue = if (pressed || loading) 1.dp else 3.dp,
        animationSpec = spring(dampingRatio = Spring.DampingRatioMediumBouncy),
        label = "lift"
    )
    val dim by animateFloatAsState(if (enabled && !loading) 1f else 0.5f, label = "dim")

    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(52.dp)
            .drawBehind {
                // The plate's ink edge: the sheet it sits on shows through.
                drawRoundRect(
                    color = background.copy(alpha = 0.42f * dim),
                    topLeft = Offset(0f, lift.toPx()),
                    size = Size(size.width, size.height - lift.toPx()),
                    cornerRadius = CornerRadius(Radius.plate.toPx())
                )
            }
            .padding(bottom = lift)
            .clip(RoundedCornerShape(Radius.plate))
            .background(background.copy(alpha = dim))
            .pressScale(interaction, 0.985f)
            .clickable(
                interactionSource = interaction,
                indication = null,
                enabled = enabled && !loading,
                onClick = onClick
            )
            .padding(horizontal = Space.lg),
        contentAlignment = Alignment.Center
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (glyph != null) {
                InkIcon(glyph, size = 18.dp, tint = colors.onAccent)
                SpacerW(Space.xs)
            }
            Text(
                text = label,
                style = BooklitType.button,
                color = colors.onAccent,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            if (trailing != null) {
                SpacerW(Space.xs)
                trailing()
            }
        }
    }
}

/** A quiet action: paper with an ink border, for the second choice on a screen. */
@Composable
fun GhostButton(
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    glyph: InkGlyph? = null
) {
    val colors = paperInk
    val interaction = remember { MutableInteractionSource() }
    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(50.dp)
            .clip(RoundedCornerShape(Radius.control))
            .background(colors.surface.copy(alpha = if (enabled) 1f else 0.6f))
            .border(1.dp, colors.lineStrong, RoundedCornerShape(Radius.control))
            .pressScale(interaction, 0.985f)
            .clickable(
                interactionSource = interaction,
                indication = null,
                enabled = enabled,
                onClick = onClick
            )
            .padding(horizontal = Space.lg),
        contentAlignment = Alignment.Center
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (glyph != null) {
                InkIcon(glyph, size = 18.dp, tint = colors.inkSoft)
                SpacerW(Space.xs)
            }
            Text(
                text = label,
                style = BooklitType.button,
                color = if (enabled) colors.ink else colors.inkMute,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}

/** Text + optional glyph, for actions that sit inside a sentence. */
@Composable
fun TextAction(
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    glyph: InkGlyph? = null,
    tone: Color? = null
) {
    val colors = paperInk
    val tint = tone ?: colors.accentDeep
    val interaction = remember { MutableInteractionSource() }
    Row(
        modifier = modifier
            .clip(RoundedCornerShape(Radius.control))
            .clickable(
                interactionSource = interaction,
                indication = null,
                onClick = onClick
            )
            .padding(horizontal = Space.xs, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        if (glyph != null) {
            InkIcon(glyph, size = 16.dp, tint = tint)
            SpacerW(6.dp)
        }
        Text(text = label, style = BooklitType.button, color = tint)
    }
}

/** Icon-only action. 44dp of paper, a 20dp glyph, and a label for screen readers. */
@Composable
fun InkIconButton(
    glyph: InkGlyph,
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    tint: Color? = null,
    filled: Boolean = false
) {
    val colors = paperInk
    val interaction = remember { MutableInteractionSource() }
    Box(
        modifier = modifier
            .size(44.dp)
            .clip(RoundedCornerShape(Radius.control))
            .background(if (filled) colors.surfaceAlt else Color.Transparent)
            .pressScale(interaction, 0.92f)
            .clickable(
                interactionSource = interaction,
                indication = null,
                onClick = onClick
            ),
        contentAlignment = Alignment.Center
    ) {
        InkIcon(glyph, size = 20.dp, tint = tint ?: colors.inkSoft, label = label)
    }
}

// ---------------------------------------------------------------------------
// Fields
// ---------------------------------------------------------------------------

/** A ruled line you write on. The rule darkens to spruce while focused. */
@Composable
fun InkField(
    value: String,
    onValueChange: (String) -> Unit,
    label: String,
    modifier: Modifier = Modifier,
    placeholder: String = "",
    isPassword: Boolean = false,
    keyboardOptions: KeyboardOptions = KeyboardOptions.Default,
    error: String? = null
) {
    val colors = paperInk
    val interaction = remember { MutableInteractionSource() }
    val focused by interaction.collectIsFocusedAsState()
    val ruleColor by animateFloatAsState(if (focused) 1f else 0f, label = "focus")
    val activeRule = if (error != null) colors.danger else colors.accent
    val borderColor = lerpColor(colors.lineStrong, activeRule, ruleColor)

    Column(modifier = modifier.fillMaxWidth()) {
        Text(text = label.uppercase(), style = BooklitType.label, color = colors.inkMute)
        SpacerH(6.dp)
        BasicTextField(
            value = value,
            onValueChange = onValueChange,
            singleLine = true,
            interactionSource = interaction,
            keyboardOptions = keyboardOptions,
            textStyle = BooklitType.body.copy(color = colors.ink, fontSize = 15.sp),
            cursorBrush = SolidColor(colors.accent),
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
            modifier = Modifier
                .fillMaxWidth()
                .defaultMinSize(minHeight = 50.dp)
                .clip(RoundedCornerShape(Radius.control))
                .background(colors.surface)
                .border(1.dp, borderColor, RoundedCornerShape(Radius.control))
                .padding(horizontal = Space.md, vertical = 15.dp),
            decorationBox = { inner ->
                Box {
                    if (value.isEmpty() && placeholder.isNotEmpty()) {
                        Text(
                            text = placeholder,
                            style = BooklitType.body.copy(fontSize = 15.sp),
                            color = colors.inkMute.copy(alpha = 0.75f)
                        )
                    }
                    inner()
                }
            }
        )
        if (error != null) {
            SpacerH(5.dp)
            Text(text = error, style = BooklitType.small, color = colors.danger)
        }
    }
}

// ---------------------------------------------------------------------------
// Small pieces
// ---------------------------------------------------------------------------

@Composable
fun Chip(text: String, accent: Boolean = false, modifier: Modifier = Modifier) {
    val colors = paperInk
    Box(
        modifier = modifier
            .clip(RoundedCornerShape(Radius.chip))
            .background(if (accent) colors.accentSoft else colors.surfaceAlt)
            .padding(horizontal = 9.dp, vertical = 4.dp)
    ) {
        Text(
            text = text,
            style = BooklitType.small.copy(fontWeight = FontWeight.SemiBold, fontSize = 11.sp, lineHeight = 14.sp),
            color = if (accent) colors.accentDeep else colors.inkSoft,
            maxLines = 1
        )
    }
}

/** A pencil-thin rule filled with spruce, animated to its value. */
@Composable
fun ProgressRule(progress: Float, modifier: Modifier = Modifier, height: Dp = 5.dp) {
    val colors = paperInk
    val textures = rememberPaperTextures()
    val value by animateFloatAsState(
        targetValue = progress.coerceIn(0f, 1f),
        animationSpec = tween(durationMillis = 520),
        label = "progress"
    )
    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(height)
            .clip(RoundedCornerShape(Radius.chip))
            .background(colors.surfaceAlt)
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth(value)
                .height(height)
                .clip(RoundedCornerShape(Radius.chip))
                .background(colors.accent)
                .paperTexture(textures, 0.02f)
        )
    }
}

/**
 * The brass stamp: the Honest Rate, set on the sheet the way a librarian would
 * stamp a date. Brass is the only warm colour in the app and it always means
 * "this was verified" — so the number under it can be trusted to mean the same
 * thing the website's number means.
 */
@Composable
fun HonestyStamp(score: Int, modifier: Modifier = Modifier) {
    val colors = paperInk
    Box(
        modifier = modifier
            .clip(RoundedCornerShape(5.dp))
            .background(colors.brassSoft)
            .border(1.dp, colors.brass.copy(alpha = 0.55f), RoundedCornerShape(5.dp))
            .padding(horizontal = 9.dp, vertical = 4.dp)
    ) {
        Text(
            text = "$score/1000 HONEST",
            style = BooklitType.label.copy(fontSize = 9.sp, letterSpacing = 1.1.sp),
            color = colors.brass
        )
    }
}

/** Section label: small, spaced, quiet — printed, not shouted. */
@Composable
fun SectionLabel(text: String, modifier: Modifier = Modifier) {
    Text(text = text.uppercase(), style = BooklitType.label, color = paperInk.inkMute, modifier = modifier)
}

/** A margin note in the hand-written face. */
@Composable
fun HandNote(text: String, modifier: Modifier = Modifier, tone: Color? = null) {
    Text(text = text, style = BooklitType.hand, color = tone ?: paperInk.inkSoft, modifier = modifier)
}

/** Thin ruled divider, like the line between two entries in a notebook. */
@Composable
fun InkDivider(modifier: Modifier = Modifier, color: Color? = null) {
    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(1.dp)
            .background(color ?: paperInk.line)
    )
}

/** A hand-drawn underline, used under the one heading that needs emphasis. */
@Composable
fun MarkerHeading(text: String, modifier: Modifier = Modifier, hand: String? = null) {
    val colors = paperInk
    Column(modifier = modifier) {
        Text(text = text, style = BooklitType.heading, color = colors.ink)
        if (hand != null) {
            Text(text = hand, style = BooklitType.hand, color = colors.inkMute)
        }
        SpacerH(3.dp)
        Canvas(Modifier.width(72.dp).height(5.dp)) {
            val path = Path().apply {
                moveTo(0f, size.height * 0.72f)
                cubicTo(
                    size.width * 0.28f, size.height * 0.05f,
                    size.width * 0.66f, size.height * 0.95f,
                    size.width, size.height * 0.32f
                )
            }
            drawPath(path, colors.accent, style = Stroke(width = 2.4f, cap = StrokeCap.Round))
        }
    }
}

/**
 * A book on the shelf: cloth boards, a printed label, a paper edge. The label
 * wraps to as many lines as the spine allows, then ellipsises — never clipped.
 */
@Composable
fun BookSpine(
    title: String,
    width: Dp = 52.dp,
    height: Dp = 76.dp,
    modifier: Modifier = Modifier,
    index: Int = 0
) {
    val colors = paperInk
    val cloth = when (index % 4) {
        1 -> colors.ink
        3 -> colors.inkSoft
        else -> colors.accentDeep
    }
    val label = if (index % 4 == 1) colors.paper else colors.onAccent
    Box(
        modifier = modifier
            .size(width = width, height = height)
            .clip(RoundedCornerShape(topStart = 2.dp, bottomStart = 2.dp, topEnd = 4.dp, bottomEnd = 4.dp))
            .background(cloth)
            .drawBehind {
                drawRect(Color.Black.copy(alpha = 0.18f), size = Size(4.dp.toPx(), size.height))
                drawLine(
                    color = Color.White.copy(alpha = 0.12f),
                    start = Offset(5.dp.toPx(), 0f),
                    end = Offset(5.dp.toPx(), size.height),
                    strokeWidth = 1f
                )
                // The paper block peeking out at the fore-edge.
                drawRect(
                    color = colors.paper.copy(alpha = 0.16f),
                    topLeft = Offset(size.width - 3.dp.toPx(), 0f),
                    size = Size(2.dp.toPx(), size.height)
                )
            },
        contentAlignment = Alignment.TopStart
    ) {
        Text(
            text = title,
            style = TextStyle(
                fontFamily = BooklitSans,
                fontSize = 8.sp,
                lineHeight = 10.sp,
                fontWeight = FontWeight.SemiBold,
                letterSpacing = 0.2.sp
            ),
            color = label,
            maxLines = 4,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(start = 9.dp, end = 5.dp, top = 12.dp)
        )
    }
}

/** A hairline circle used for avatars: initials on paper, no photos anywhere. */
@Composable
fun InitialSeal(initials: String, size: Dp = 44.dp, modifier: Modifier = Modifier) {
    val colors = paperInk
    Box(
        modifier = modifier
            .size(size)
            .clip(RoundedCornerShape(Radius.chip))
            .background(colors.accentSoft)
            .border(1.dp, colors.accent.copy(alpha = 0.22f), RoundedCornerShape(Radius.chip)),
        contentAlignment = Alignment.Center
    ) {
        Text(
            text = initials.ifBlank { "R" }.take(2).uppercase(),
            style = BooklitType.subheading.copy(fontSize = (size.value * 0.32f).sp),
            color = colors.accentDeep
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
            .padding(vertical = Space.sm),
        verticalAlignment = Alignment.CenterVertically,
        content = content
    )
}

/** The book mark: open pages and a spruce flame, drawn on the same grid as the icons. */
@Composable
fun OpenBookMark(modifier: Modifier = Modifier, tint: Color? = null, flame: Color? = null) {
    val colors = paperInk
    val ink = tint ?: colors.ink
    Canvas(modifier = modifier.size(46.dp)) {
        val w = size.width
        val h = size.height
        val left = Path().apply {
            moveTo(w * 0.485f, h * 0.36f)
            lineTo(w * 0.10f, h * 0.44f)
            lineTo(w * 0.10f, h * 0.79f)
            lineTo(w * 0.485f, h * 0.71f)
            close()
        }
        val right = Path().apply {
            moveTo(w * 0.515f, h * 0.36f)
            lineTo(w * 0.90f, h * 0.44f)
            lineTo(w * 0.90f, h * 0.79f)
            lineTo(w * 0.515f, h * 0.71f)
            close()
        }
        drawPath(left, ink)
        drawPath(right, ink)
        val mark = Path().apply {
            moveTo(w * 0.50f, h * 0.06f)
            cubicTo(w * 0.60f, h * 0.18f, w * 0.58f, h * 0.26f, w * 0.50f, h * 0.34f)
            cubicTo(w * 0.42f, h * 0.26f, w * 0.40f, h * 0.18f, w * 0.50f, h * 0.06f)
            close()
        }
        drawPath(mark, flame ?: colors.accent)
    }
}

// ---------------------------------------------------------------------------
// Icons: one 24×24 grid, one stroke weight, round caps and joins
// ---------------------------------------------------------------------------

enum class InkGlyph {
    Today, Library, Feed, Profile,
    Plus, Search, Close, Refresh, Check, Chevron, Server, Lock, Clock, Book, Flame, Camera
}

@Composable
fun InkIcon(
    glyph: InkGlyph,
    size: Dp = 22.dp,
    tint: Color? = null,
    label: String? = null
) {
    val color = tint ?: paperInk.ink
    Canvas(
        modifier = Modifier
            .size(size)
            .then(
                if (label != null) {
                    Modifier.semantics { contentDescription = label }
                } else {
                    Modifier
                }
            )
    ) {
        drawGlyph(glyph, color)
    }
}

/**
 * Glyphs are drawn in a 24-unit box and scaled to the requested size, so a 16dp
 * icon and a 24dp icon share the same optical weight.
 */
private fun DrawScope.drawGlyph(glyph: InkGlyph, color: Color) {
    val u = size.minDimension / 24f
    val stroke = Stroke(width = 1.7f * u, cap = StrokeCap.Round, join = StrokeJoin.Round)
    val thin = Stroke(width = 1.5f * u, cap = StrokeCap.Round, join = StrokeJoin.Round)

    fun line(x1: Float, y1: Float, x2: Float, y2: Float) =
        drawLine(color, Offset(x1 * u, y1 * u), Offset(x2 * u, y2 * u), stroke.width, StrokeCap.Round)

    fun arc(cx: Float, cy: Float, r: Float, start: Float, sweep: Float, s: Stroke = stroke) =
        drawArc(
            color = color,
            startAngle = start,
            sweepAngle = sweep,
            useCenter = false,
            topLeft = Offset((cx - r) * u, (cy - r) * u),
            size = Size(2 * r * u, 2 * r * u),
            style = s
        )

    when (glyph) {
        // A page for the day, with its corner turned down.
        InkGlyph.Today -> {
            val page = Path().apply {
                moveTo(6f * u, 3.6f * u)
                lineTo(16.2f * u, 3.6f * u)
                lineTo(20f * u, 7.4f * u)
                lineTo(20f * u, 20.4f * u)
                lineTo(6f * u, 20.4f * u)
                close()
            }
            drawPath(page, color, style = stroke)
            line(16.2f, 3.6f, 16.2f, 7.4f)
            line(16.2f, 7.4f, 20f, 7.4f)
            line(9.2f, 12f, 16.6f, 12f)
            line(9.2f, 15.6f, 14f, 15.6f)
        }

        // Books standing on a shelf.
        InkGlyph.Library -> {
            line(4.4f, 20.2f, 19.6f, 20.2f)
            val a = Path().apply {
                moveTo(6.4f * u, 20f * u)
                lineTo(6.4f * u, 5.6f * u)
                lineTo(10f * u, 5.6f * u)
                lineTo(10f * u, 20f * u)
                close()
            }
            drawPath(a, color, style = stroke)
            val b = Path().apply {
                moveTo(11.8f * u, 20f * u)
                lineTo(11.8f * u, 8f * u)
                lineTo(15.2f * u, 8f * u)
                lineTo(15.2f * u, 20f * u)
                close()
            }
            drawPath(b, color, style = stroke)
            val leaned = Path().apply {
                moveTo(17.2f * u, 19.6f * u)
                lineTo(18.6f * u, 9.2f * u)
                lineTo(20.9f * u, 9.6f * u)
                lineTo(19.5f * u, 20f * u)
                close()
            }
            drawPath(leaned, color, style = thin)
        }

        // Two readers, one behind the other.
        InkGlyph.Feed -> {
            arc(9f, 8.4f, 3.1f, 0f, 360f)
            val shoulders = Path().apply {
                moveTo(3.4f * u, 19.4f * u)
                cubicTo(3.4f * u, 15.4f * u, 14.6f * u, 15.4f * u, 14.6f * u, 19.4f * u)
            }
            drawPath(shoulders, color, style = stroke)
            arc(17.2f, 9.2f, 2.3f, -80f, 160f, thin)
            val second = Path().apply {
                moveTo(16.6f * u, 15.8f * u)
                cubicTo(19.4f * u, 16f * u, 20.6f * u, 17.4f * u, 20.6f * u, 19.2f * u)
            }
            drawPath(second, color, style = thin)
        }

        // One reader.
        InkGlyph.Profile -> {
            arc(12f, 8.5f, 3.6f, 0f, 360f)
            val shoulders = Path().apply {
                moveTo(5f * u, 20f * u)
                cubicTo(5f * u, 15.2f * u, 19f * u, 15.2f * u, 19f * u, 20f * u)
            }
            drawPath(shoulders, color, style = stroke)
        }

        InkGlyph.Plus -> {
            line(12f, 5.4f, 12f, 18.6f)
            line(5.4f, 12f, 18.6f, 12f)
        }

        // A camera body with the lens set into it: the only way a scan begins.
        InkGlyph.Camera -> {
            val body = Path().apply {
                moveTo(3.6f * u, 8.6f * u)
                lineTo(7.6f * u, 8.6f * u)
                lineTo(9.1f * u, 6.2f * u)
                lineTo(14.9f * u, 6.2f * u)
                lineTo(16.4f * u, 8.6f * u)
                lineTo(20.4f * u, 8.6f * u)
                lineTo(20.4f * u, 19f * u)
                lineTo(3.6f * u, 19f * u)
                close()
            }
            drawPath(body, color, style = stroke)
            arc(12f, 13.6f, 3.1f, 0f, 360f, thin)
        }

        InkGlyph.Search -> {
            arc(10.6f, 10.4f, 5.4f, 0f, 360f)
            line(14.8f, 14.8f, 19.4f, 19.4f)
        }

        InkGlyph.Close -> {
            line(6.4f, 6.4f, 17.6f, 17.6f)
            line(17.6f, 6.4f, 6.4f, 17.6f)
        }

        InkGlyph.Refresh -> {
            arc(12f, 12f, 6.6f, -58f, 250f)
            val head = Path().apply {
                moveTo(17.4f * u, 4.6f * u)
                lineTo(18.4f * u, 9.4f * u)
                lineTo(13.6f * u, 8.6f * u)
            }
            drawPath(head, color, style = Stroke(width = 1.7f * u, cap = StrokeCap.Round, join = StrokeJoin.Round))
        }

        InkGlyph.Check -> {
            val tick = Path().apply {
                moveTo(5.2f * u, 12.6f * u)
                lineTo(9.8f * u, 17.2f * u)
                lineTo(18.8f * u, 7.2f * u)
            }
            drawPath(tick, color, style = stroke)
        }

        InkGlyph.Chevron -> {
            val chevron = Path().apply {
                moveTo(9f * u, 5.6f * u)
                lineTo(15.4f * u, 12f * u)
                lineTo(9f * u, 18.4f * u)
            }
            drawPath(chevron, color, style = stroke)
        }

        // A machine on a shelf: two stacked units with a status light.
        InkGlyph.Server -> {
            drawRoundRect(
                color = color,
                topLeft = Offset(4.2f * u, 4.6f * u),
                size = Size(15.6f * u, 5.8f * u),
                cornerRadius = CornerRadius(1.6f * u),
                style = stroke
            )
            drawRoundRect(
                color = color,
                topLeft = Offset(4.2f * u, 13.6f * u),
                size = Size(15.6f * u, 5.8f * u),
                cornerRadius = CornerRadius(1.6f * u),
                style = stroke
            )
            drawCircle(color, radius = 0.9f * u, center = Offset(8f * u, 7.5f * u))
            drawCircle(color, radius = 0.9f * u, center = Offset(8f * u, 16.5f * u))
        }

        InkGlyph.Lock -> {
            drawRoundRect(
                color = color,
                topLeft = Offset(5.4f * u, 10.6f * u),
                size = Size(13.2f * u, 9.4f * u),
                cornerRadius = CornerRadius(2f * u),
                style = stroke
            )
            val shackle = Path().apply {
                moveTo(8.6f * u, 10.6f * u)
                lineTo(8.6f * u, 8f * u)
                cubicTo(8.6f * u, 4.4f * u, 15.4f * u, 4.4f * u, 15.4f * u, 8f * u)
                lineTo(15.4f * u, 10.6f * u)
            }
            drawPath(shackle, color, style = stroke)
        }

        InkGlyph.Clock -> {
            arc(12f, 12f, 7.2f, 0f, 360f)
            line(12f, 7.6f, 12f, 12.2f)
            line(12f, 12.2f, 15.2f, 14f)
        }

        InkGlyph.Book -> {
            val open = Path().apply {
                moveTo(4.4f * u, 6f * u)
                lineTo(11.4f * u, 7.2f * u)
                lineTo(11.4f * u, 19f * u)
                lineTo(4.4f * u, 17.8f * u)
                close()
            }
            val right = Path().apply {
                moveTo(19.6f * u, 6f * u)
                lineTo(12.6f * u, 7.2f * u)
                lineTo(12.6f * u, 19f * u)
                lineTo(19.6f * u, 17.8f * u)
                close()
            }
            drawPath(open, color, style = stroke)
            drawPath(right, color, style = stroke)
        }

        InkGlyph.Flame -> {
            val flame = Path().apply {
                moveTo(12f * u, 2.4f * u)
                cubicTo(15.4f * u, 7.4f * u, 14.8f * u, 11f * u, 12f * u, 14.4f * u)
                cubicTo(9.2f * u, 11f * u, 8.6f * u, 7.4f * u, 12f * u, 2.4f * u)
                close()
            }
            drawPath(flame, color)
        }
    }
}

/** Blend two inks, used for focus transitions. */
private fun lerpColor(from: Color, to: Color, t: Float): Color = Color(
    red = from.red + (to.red - from.red) * t,
    green = from.green + (to.green - from.green) * t,
    blue = from.blue + (to.blue - from.blue) * t,
    alpha = from.alpha + (to.alpha - from.alpha) * t
)
