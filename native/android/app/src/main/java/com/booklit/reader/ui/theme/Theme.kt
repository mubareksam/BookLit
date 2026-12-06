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
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

/**
 * Paper & Ink, Android edition.
 *
 * Three colours — paper, ink, spruce — for both themes. Dark mode is the same
 * three colours printed on dark paper, never a second palette. Type is the
 * platform's own serif for display (Android ships Noto Serif) and the system
 * sans for UI, so the app looks native to the device while staying Booklit.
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
    val warn: Color,
    val danger: Color
)

val LightPaper = PaperInk(
    paper = Color(0xFFFBF7EF),
    surface = Color(0xFFFFFDF8),
    surfaceAlt = Color(0xFFF5EFE3),
    line = Color(0xFFE7DECE),
    lineStrong = Color(0xFFD6CAB6),
    ink = Color(0xFF1B1712),
    inkSoft = Color(0xFF5B5347),
    inkMute = Color(0xFF8A7F6E),
    accent = Color(0xFF2F6B57),
    accentDeep = Color(0xFF204738),
    accentSoft = Color(0xFFD7E8E0),
    onAccent = Color(0xFFFBF7EF),
    warn = Color(0xFFB4761F),
    danger = Color(0xFFA33A2A)
)

val DarkPaper = PaperInk(
    paper = Color(0xFF12100C),
    surface = Color(0xFF1A1611),
    surfaceAlt = Color(0xFF221D16),
    line = Color(0xFF2E2820),
    lineStrong = Color(0xFF3D352A),
    ink = Color(0xFFF3EDE3),
    inkSoft = Color(0xFFC6BBA9),
    inkMute = Color(0xFF9C9080),
    accent = Color(0xFF6FB79C),
    accentDeep = Color(0xFF83C9AD),
    accentSoft = Color(0xFF1F3A30),
    onAccent = Color(0xFF12100C),
    warn = Color(0xFFD9A24A),
    danger = Color(0xFFE08472)
)

val LocalPaperInk = staticCompositionLocalOf { LightPaper }

val BooklitSerif = FontFamily.Serif
val BooklitSans = FontFamily.SansSerif

private fun typography(): Typography {
    val base = Typography()
    return base.copy(
        displaySmall = TextStyle(
            fontFamily = BooklitSerif,
            fontWeight = FontWeight.SemiBold,
            fontSize = 30.sp,
            lineHeight = 34.sp,
            letterSpacing = (-0.4).sp
        ),
        headlineSmall = TextStyle(
            fontFamily = BooklitSerif,
            fontWeight = FontWeight.SemiBold,
            fontSize = 22.sp,
            lineHeight = 27.sp,
            letterSpacing = (-0.2).sp
        ),
        titleMedium = TextStyle(
            fontFamily = BooklitSans,
            fontWeight = FontWeight.SemiBold,
            fontSize = 15.sp,
            lineHeight = 20.sp
        ),
        bodyMedium = TextStyle(
            fontFamily = BooklitSans,
            fontWeight = FontWeight.Normal,
            fontSize = 14.sp,
            lineHeight = 20.sp
        ),
        bodySmall = TextStyle(
            fontFamily = BooklitSans,
            fontWeight = FontWeight.Normal,
            fontSize = 12.sp,
            lineHeight = 17.sp
        ),
        labelSmall = TextStyle(
            fontFamily = BooklitSans,
            fontWeight = FontWeight.SemiBold,
            fontSize = 10.sp,
            lineHeight = 13.sp,
            letterSpacing = 1.4.sp
        )
    )
}

@Composable
fun BooklitTheme(dark: Boolean = isSystemInDarkTheme(), content: @Composable () -> Unit) {
    val paper = if (dark) DarkPaper else LightPaper
    val scheme = if (dark) {
        darkColorScheme(
            primary = paper.accent,
            onPrimary = paper.onAccent,
            background = paper.paper,
            onBackground = paper.ink,
            surface = paper.surface,
            onSurface = paper.ink,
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
