package com.delve.pos.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ButtonColors
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.unit.dp

/** Theme ids (SPEC section 9). Chosen per device; unknown / missing ids fall back to [Carbon]. */
enum class ThemeId(val id: String) {
    Carbon("carbon"), Deep("deep"), Steel("steel"), Mist("mist"), System("system");

    /** `system` = Mist when the OS is light, else Carbon. */
    fun resolve(systemDark: Boolean): ThemeId = if (this == System) (if (systemDark) Carbon else Mist) else this

    companion object {
        fun parse(id: String?): ThemeId = entries.firstOrNull { it.id == id } ?: Carbon
    }
}

/** One column of the SPEC section 9 token table. */
data class Palette(
    val dark: Boolean,
    val background: Color, val surface: Color, val raised: Color, val line: Color,
    val text: Color, val muted: Color, val accent: Color, val accentHi: Color, val onAccent: Color,
    val warn: Color, val critical: Color,
)

private val Abyss = Color(0xFF00181A)

/** Palette of a concrete theme ([ThemeId.System] must be resolved first; it maps to Carbon here). */
fun paletteOf(theme: ThemeId): Palette = when (theme) {
    ThemeId.Carbon, ThemeId.System -> Palette(
        true, Abyss, Color(0xFF041F21), Color(0xFF0A2B2D), Color(0xFF12403F),
        Color(0xFFDCDEDD), Color(0xFF99A2A1), Color(0xFF00989B), Color(0xFF19B5B8), Abyss, Color(0xFFD9A441), Color(0xFFD27979),
    )
    ThemeId.Deep -> Palette(
        true, Color(0xFF00383A), Color(0xFF004749), Color(0xFF00585A), Color(0xFF0B7275),
        Color(0xFFF1F3F2), Color(0xFFB4C4C3), Color(0xFF19B5B8), Color(0xFF5ED6D8), Abyss, Color(0xFFE3BC72), Color(0xFFE7B7B7),
    )
    ThemeId.Steel -> Palette(
        true, Color(0xFF14191A), Color(0xFF1C2223), Color(0xFF262E2F), Color(0xFF364142),
        Color(0xFFDCDEDD), Color(0xFF99A2A1), Color(0xFF00989B), Color(0xFF19B5B8), Abyss, Color(0xFFD9A441), Color(0xFFD58383),
    )
    ThemeId.Mist -> Palette(
        false, Color(0xFFE9EBEA), Color(0xFFFFFFFF), Color(0xFFF3F5F4), Color(0xFFC5CBCA),
        Abyss, Color(0xFF4F5B5A), Color(0xFF007A7D), Color(0xFF00585A), Color(0xFFFFFFFF), Color(0xFF795500), Color(0xFFA23535),
    )
}

private fun contrast(a: Color, b: Color): Float {
    val la = a.luminance(); val lb = b.luminance()
    return (maxOf(la, lb) + 0.05f) / (minOf(la, lb) + 0.05f)
}

/** This colour, moved towards [toward] in 5% steps only as far as needed to read at WCAG AA (4.5:1) on every one of [on]. */
private fun Color.readable(toward: Color, on: List<Color>): Color {
    var c = this; var f = 0f
    while (f < 1f && on.any { contrast(c, it) < 4.5f }) { f += 0.05f; c = lerp(this, toward, f) }
    return c
}

/**
 * Material roles from the tokens. Material draws `primary` / `tertiary` / `error` as TEXT on surfaces (buttons in dialogs, tabs,
 * amounts, notes), so those roles are the text-safe colours (accent-hi; warn / critical nudged to AA where a theme needs it).
 * Accent FILLS use the `accent` token through [accentFill] / [accentButtonColors].
 */
fun Palette.toColorScheme(): ColorScheme {
    val tonal = lerp(raised, text, 0.08f)
    val stronger = if (dark) Color.White else text
    val warnTint = lerp(surface, warn, 0.2f); val critTint = lerp(surface, critical, 0.25f)
    val surfaces = listOf(background, surface, raised)
    val base = if (dark) darkColorScheme() else lightColorScheme()
    return base.copy(
        primary = accentHi.readable(stronger, surfaces), onPrimary = onAccent,
        primaryContainer = lerp(surface, accent, 0.35f), onPrimaryContainer = text,
        inversePrimary = if (dark) Color(0xFF00585A) else Color(0xFF19B5B8),
        secondary = muted, onSecondary = background,
        secondaryContainer = tonal, onSecondaryContainer = text,
        tertiary = warn.readable(stronger, surfaces + warnTint), onTertiary = onAccent,
        tertiaryContainer = warnTint, onTertiaryContainer = text,
        error = critical.readable(stronger, surfaces + critTint), onError = onAccent,
        errorContainer = critTint, onErrorContainer = text,
        background = background, onBackground = text,
        surface = surface, onSurface = text,
        surfaceVariant = raised, onSurfaceVariant = muted,
        surfaceTint = accent,
        inverseSurface = text, inverseOnSurface = background,
        surfaceDim = background, surfaceBright = raised,
        // Sheets sit on `surface`; cards, dialogs and menus on `raised` (the token text colours are specified against these).
        surfaceContainerLowest = background, surfaceContainerLow = surface,
        surfaceContainer = raised, surfaceContainerHigh = raised, surfaceContainerHighest = tonal,
        outline = lerp(line, text, 0.35f), outlineVariant = line,
    )
}

private val DelveShapes = Shapes(
    extraSmall = RoundedCornerShape(8.dp),
    small = RoundedCornerShape(12.dp),
    medium = RoundedCornerShape(16.dp),
    large = RoundedCornerShape(20.dp),
    extraLarge = RoundedCornerShape(28.dp),
)

/** The device's theme choice and how to change it (provided by MainActivity; the default is for previews and tests). */
class ThemeController(val current: ThemeId, val set: (ThemeId) -> Unit)
val LocalThemeController = staticCompositionLocalOf { ThemeController(ThemeId.Carbon) {} }

/** The token palette of the theme in effect (for the `accent` fill, which Material has no role for). */
val LocalPalette = staticCompositionLocalOf { paletteOf(ThemeId.Carbon) }

/** SPEC `accent`: the fill of primary buttons, badges and banners. Content on it is `onPrimary` (the `on-accent` token). */
val ColorScheme.accentFill: Color @Composable @ReadOnlyComposable get() = LocalPalette.current.accent

@Composable
fun accentButtonColors(): ButtonColors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.accentFill, contentColor = MaterialTheme.colorScheme.onPrimary)

@Composable
fun DelvePosTheme(theme: ThemeId = ThemeId.Carbon, content: @Composable () -> Unit) {
    val palette = paletteOf(theme.resolve(isSystemInDarkTheme()))
    CompositionLocalProvider(LocalPalette provides palette) {
        MaterialTheme(colorScheme = remember(palette) { palette.toColorScheme() }, shapes = DelveShapes, content = content)
    }
}
