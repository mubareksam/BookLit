package com.booklit.reader.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.LineHeightStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.booklit.reader.R

/**
 * Folio, Android edition.
 *
 * Three colours — chalk paper, blue-black ink, petrol — in both themes, plus
 * brass, which means one thing only: this was verified. Dark mode is the same
 * three inks printed on dark stock, never a second palette.
 *
 * The three faces are the real thing, built by scripts/build-fonts.py from the
 * same variable fonts the website loads, so the phone does not fall back to the
 * system serif:
 *   Fraunces        display and prose      (Booklit Fraunces)
 *   Instrument Sans interface, labels      (Booklit Instrument Sans)
 *   Caveat          margin notes           (Booklit Caveat Hand)
 */
data class PaperInk(
    val paper: Color,
    val surface: Color,
    val surfaceAlt: Color,
    val line: Color,
    val lineStrong: Color,
    val ink: Color,
    val inkSoft: Color,
    val inkMute: Color,
    val accent: Color,
    val accentDeep: Color,
    val accentSoft: Color,
    val onAccent: Color,
    /** Verification, and nothing else. The web calls this `--brass`. */
    val brass: Color,
    val brassSoft: Color,
    val warn: Color,
    val danger: Color,
    /** Texture strength; dark stock needs far less grain than white paper. */
    val grain: Float,
    /** Used for system bars and Material scheme selection. */
    val isDark: Boolean = false
)

val LightPaper = PaperInk(
    paper = Color(0xFFF3EFE6),
    surface = Color(0xFFFEFCF7),
    surfaceAlt = Color(0xFFE9E3D6),
    line = Color(0xFFDBD3C3),
    lineStrong = Color(0xFFC2B7A2),
    ink = Color(0xFF15181D),
    inkSoft = Color(0xFF4C525B),
    inkMute = Color(0xFF7C828C),
    accent = Color(0xFF1E4E63),
    accentDeep = Color(0xFF143845),
    accentSoft = Color(0xFFDCE9EE),
    onAccent = Color(0xFFF6F2E9),
    brass = Color(0xFFA97C26),
    brassSoft = Color(0xFFF0E3C6),
    warn = Color(0xFFA8741E),
    danger = Color(0xFF9A3B2E),
    grain = 0.055f
)

val DarkPaper = PaperInk(
    paper = Color(0xFF0F1216),
    surface = Color(0xFF161B21),
    surfaceAlt = Color(0xFF1E242C),
    line = Color(0xFF2A323C),
    lineStrong = Color(0xFF3A4552),
    ink = Color(0xFFEDE7DA),
    inkSoft = Color(0xFFBFC5CD),
    inkMute = Color(0xFF8E95A0),
    accent = Color(0xFF7FB2C6),
    accentDeep = Color(0xFFA3CCDB),
    accentSoft = Color(0xFF1B333D),
    onAccent = Color(0xFF0B1418),
    brass = Color(0xFFD7B166),
    brassSoft = Color(0xFF33280F),
    warn = Color(0xFFDDA95C),
    danger = Color(0xFFE08D7C),
    grain = 0.035f,
    isDark = true
)

/**
 * Eye-Care: the same paper, aged. Lower contrast on purpose — a long session on
 * a lit screen should not feel like staring at white.
 */
val SepiaPaper = PaperInk(
    paper = Color(0xFFF1E3C8),
    surface = Color(0xFFF8EEDC),
    surfaceAlt = Color(0xFFE9D9BB),
    line = Color(0xFFDCC8A5),
    lineStrong = Color(0xFFC6B088),
    ink = Color(0xFF2F2A20),
    inkSoft = Color(0xFF63563F),
    inkMute = Color(0xFF8B7C60),
    accent = Color(0xFF7A5320),
    accentDeep = Color(0xFF5A3C14),
    accentSoft = Color(0xFFE8D3A9),
    onAccent = Color(0xFFF8EEDC),
    brass = Color(0xFF8C6A24),
    brassSoft = Color(0xFFE4D2A8),
    warn = Color(0xFF8A5F1C),
    danger = Color(0xFF8C3A2A),
    grain = 0.05f
)

/**
 * Paper / E-Ink: black on off-white, no grain, no shadows. Mono e-readers can
 * only render this honestly, and a slow e-ink panel should not be asked to
 * repaint gradients it will smear.
 */
val EinkPaper = PaperInk(
    paper = Color(0xFFF4F4F1),
    surface = Color(0xFFFAFAF8),
    surfaceAlt = Color(0xFFEEEEEA),
    line = Color(0xFFC9C9C2),
    lineStrong = Color(0xFF9A9A92),
    ink = Color(0xFF14140F),
    inkSoft = Color(0xFF43433C),
    inkMute = Color(0xFF6A6A61),
    accent = Color(0xFF14140F),
    accentDeep = Color(0xFF000000),
    accentSoft = Color(0xFFE6E6E1),
    onAccent = Color(0xFFFAFAF8),
    brass = Color(0xFF14140F),
    brassSoft = Color(0xFFE6E6E1),
    warn = Color(0xFF43433C),
    danger = Color(0xFF14140F),
    grain = 0f
)

/** The four stocks, by stored preference key. */
fun paperFor(mode: String, systemDark: Boolean): PaperInk = when (mode) {
    "light" -> LightPaper
    "dark" -> DarkPaper
    "sepia" -> SepiaPaper
    "eink" -> EinkPaper
    else -> if (systemDark) DarkPaper else LightPaper
}

val LocalPaperInk = staticCompositionLocalOf { LightPaper }

// --- Type ------------------------------------------------------------------

/** Text cut: optical size 14, for prose and anything under about 24sp. */
val BooklitFraunces = FontFamily(
    Font(R.font.fraunces_regular, FontWeight.Normal),
    Font(R.font.fraunces_semibold, FontWeight.SemiBold),
    Font(R.font.fraunces_italic, FontWeight.Normal, FontStyle.Italic)
)

/** Display cut: optical size 96, for the big line at the top of a screen. */
val BooklitFrauncesDisplay = FontFamily(
    Font(R.font.fraunces_display, FontWeight.Normal),
    Font(R.font.fraunces_semibold, FontWeight.SemiBold)
)

val BooklitSans = FontFamily(
    Font(R.font.instrument_regular, FontWeight.Normal),
    Font(R.font.instrument_medium, FontWeight.Medium),
    Font(R.font.instrument_semibold, FontWeight.SemiBold),
    Font(R.font.instrument_semibold, FontWeight.Bold)
)

val BooklitHand = FontFamily(Font(R.font.caveat_regular, FontWeight.Normal))

/** Kept so older screens keep compiling; the serif is now the real Fraunces. */
val BooklitSerif: FontFamily = BooklitFraunces

/**
 * The type scale. Display sizes are Fraunces at a high optical size; running
 * text is Fraunces at 14; anything you tap is Instrument Sans, because a
 * high-contrast serif is a poor surface for a 12sp label.
 */
object BooklitType {
    val display = TextStyle(
        fontFamily = BooklitFrauncesDisplay,
        fontWeight = FontWeight.Normal,
        fontSize = 40.sp,
        lineHeight = 42.sp,
        letterSpacing = (-0.8).sp
    )
    val title = TextStyle(
        fontFamily = BooklitFrauncesDisplay,
        fontWeight = FontWeight.Normal,
        fontSize = 30.sp,
        lineHeight = 34.sp,
        letterSpacing = (-0.5).sp
    )
    val heading = TextStyle(
        fontFamily = BooklitFraunces,
        fontWeight = FontWeight.SemiBold,
        fontSize = 21.sp,
        lineHeight = 27.sp,
        letterSpacing = (-0.2).sp
    )
    val subheading = TextStyle(
        fontFamily = BooklitFraunces,
        fontWeight = FontWeight.SemiBold,
        fontSize = 17.sp,
        lineHeight = 23.sp
    )
    val prose = TextStyle(
        fontFamily = BooklitFraunces,
        fontSize = 15.sp,
        lineHeight = 24.sp,
        letterSpacing = 0.1.sp
    )
    val body = TextStyle(
        fontFamily = BooklitSans,
        fontSize = 14.sp,
        lineHeight = 21.sp
    )
    val small = TextStyle(
        fontFamily = BooklitSans,
        fontSize = 12.5.sp,
        lineHeight = 18.sp
    )
    val label = TextStyle(
        fontFamily = BooklitSans,
        fontWeight = FontWeight.SemiBold,
        fontSize = 10.5.sp,
        lineHeight = 13.sp,
        letterSpacing = 1.5.sp
    )
    val button = TextStyle(
        fontFamily = BooklitSans,
        fontWeight = FontWeight.SemiBold,
        fontSize = 14.sp,
        lineHeight = 18.sp,
        letterSpacing = 0.1.sp
    )
    val hand = TextStyle(
        fontFamily = BooklitHand,
        fontSize = 19.sp,
        lineHeight = 24.sp
    )
    val numeral = TextStyle(
        fontFamily = BooklitFraunces,
        fontWeight = FontWeight.Normal,
        fontSize = 30.sp,
        lineHeight = 32.sp,
        letterSpacing = (-0.5).sp
    )
}

private fun typography(): Typography {
    val base = Typography()
    val trim = LineHeightStyle(
        alignment = LineHeightStyle.Alignment.Center,
        trim = LineHeightStyle.Trim.None
    )
    return base.copy(
        displayLarge = BooklitType.display.copy(lineHeightStyle = trim),
        displaySmall = BooklitType.title.copy(lineHeightStyle = trim),
        headlineMedium = BooklitType.heading.copy(lineHeightStyle = trim),
        headlineSmall = BooklitType.subheading.copy(lineHeightStyle = trim),
        titleMedium = BooklitType.body.copy(fontWeight = FontWeight.SemiBold),
        bodyMedium = BooklitType.body,
        bodySmall = BooklitType.small,
        labelSmall = BooklitType.label
    )
}

/**
 * Space is a scale, not a series of guesses: every gap in the app is a multiple
 * of four, and the screen gutter never changes between screens.
 */
object Space {
    val hair = 2.dp
    val xxs = 4.dp
    val xs = 8.dp
    val sm = 12.dp
    val md = 16.dp
    val lg = 20.dp
    val xl = 24.dp
    val xxl = 32.dp
    val huge = 48.dp

    /** Horizontal margin for a screen body. */
    val gutter = 20.dp

    /** Minimum touch target, per Material and good taste. */
    val touch = 48.dp
}

/** Corner radii: paper is cut, not moulded — small radii, one big one for sheets. */
object Radius {
    val chip = 999.dp
    val control = 10.dp
    val sheet = 14.dp
    val plate = 12.dp
}

/**
 * The theme, chosen by the reader's stored preference: system, light, dark,
 * sepia (eye-care) or eink. Identical palette values to the web and Windows
 * clients, so a scrap of paper looks like the same scrap everywhere.
 */
@Composable
fun BooklitTheme(mode: String = "system", content: @Composable () -> Unit) {
    val paper = paperFor(mode, isSystemInDarkTheme())
    val dark = paper.isDark
    val scheme = if (dark) {
        darkColorScheme(
            primary = paper.accent,
            onPrimary = paper.onAccent,
            background = paper.paper,
            onBackground = paper.ink,
            surface = paper.surface,
            onSurface = paper.ink,
            surfaceVariant = paper.surfaceAlt,
            onSurfaceVariant = paper.inkSoft,
            outline = paper.lineStrong,
            error = paper.danger
        )
    } else {
        lightColorScheme(
            primary = paper.accent,
            onPrimary = paper.onAccent,
            background = paper.paper,
            onBackground = paper.ink,
            surface = paper.surface,
            onSurface = paper.ink,
            surfaceVariant = paper.surfaceAlt,
            onSurfaceVariant = paper.inkSoft,
            outline = paper.lineStrong,
            error = paper.danger
        )
    }

    CompositionLocalProvider(LocalPaperInk provides paper) {
        MaterialTheme(colorScheme = scheme, typography = typography(), content = content)
    }
}

/** Shorthand used everywhere: `paperInk.paper` reads better than `LocalPaperInk.current.paper`. */
val paperInk: PaperInk
    @Composable get() = LocalPaperInk.current
