package com.delve.pos.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.delve.pos.R

/** Theme ids (SPEC section 9). Chosen per device; a device that never chose, or has an unknown id, gets [Mist], shown as "Light". */
enum class ThemeId(val id: String) {
    Mist("mist"), Carbon("carbon"), Deep("deep"), Steel("steel"), System("system");

    /** `system` = Mist when the OS is light, else Carbon. */
    fun resolve(systemDark: Boolean): ThemeId = if (this == System) (if (systemDark) Carbon else Mist) else this

    companion object {
        fun parse(id: String?): ThemeId = entries.firstOrNull { it.id == id } ?: Mist
    }
}

/** One column of the SPEC section 9 token table. [accentTop] and [accentEnd] are the two ends of the accent fill. */
data class Palette(
    val dark: Boolean,
    val background: Color, val surface: Color, val raised: Color, val tint: Color, val line: Color,
    val text: Color, val muted: Color, val accent: Color, val accentHi: Color, val onAccent: Color,
    val warn: Color, val critical: Color, val nav: Color,
    val accentTop: Color, val accentEnd: Color = accent,
) {
    /** The fill of primary buttons and of the bar with the amount. */
    val accentBrush: Brush get() = Brush.verticalGradient(0f to accentTop, 0.45f to accent, 1f to accentEnd)
}

private val Abyss = Color(0xFF00181A)

/** Palette of a concrete theme ([ThemeId.System] must be resolved first; it maps to Mist here). */
fun paletteOf(theme: ThemeId): Palette = when (theme) {
    ThemeId.Mist, ThemeId.System -> Palette(
        false, Color(0xFFF7F9F8), Color(0xFFFFFFFF), Color(0xFFEAF2F0), Color(0xFFD3E5E1), Color(0xFFDDE5E3),
        Color(0xFF0A0F14), Color(0xFF4A5855), Color(0xFF0C5A4C), Color(0xFF0A4A3F), Color(0xFFFFFFFF),
        Color(0xFF7A5200), Color(0xFFA23535), Color(0xFF003B33), accentTop = Color(0xFF126A5A), accentEnd = Color(0xFF084A3F),
    )
    ThemeId.Carbon -> Palette(
        true, Abyss, Color(0xFF041F21), Color(0xFF0A2B2D), Color(0xFF0E3A3B), Color(0xFF12403F),
        Color(0xFFDCDEDD), Color(0xFF99A2A1), Color(0xFF19A598), Color(0xFF3CC2B5), Abyss,
        Color(0xFFD9A441), Color(0xFFDC9090), Color(0xFF002423), accentTop = Color(0xFF22B3A6),
    )
    ThemeId.Deep -> Palette(
        true, Color(0xFF00383A), Color(0xFF004749), Color(0xFF00585A), Color(0xFF002C2E), Color(0xFF0B7275),
        Color(0xFFF1F3F2), Color(0xFFB4C4C3), Color(0xFF3CC7BC), Color(0xFF7FE0D8), Abyss,
        Color(0xFFE3BC72), Color(0xFFE7B7B7), Color(0xFF002B2C), accentTop = Color(0xFF4FD3C8),
    )
    ThemeId.Steel -> Palette(
        true, Color(0xFF14191A), Color(0xFF1C2223), Color(0xFF262E2F), Color(0xFF2F3C3A), Color(0xFF364142),
        Color(0xFFDCDEDD), Color(0xFFA3ACAB), Color(0xFF19A598), Color(0xFF3CC2B5), Abyss,
        Color(0xFFD9A441), Color(0xFFDF9999), Color(0xFF0E1314), accentTop = Color(0xFF22B3A6),
    )
}

/**
 * Material roles from the tokens. Material draws `primary` / `tertiary` / `error` as TEXT (amounts, notes, text buttons), so those
 * are accent-hi, warn and critical. Accent FILLS use [Palette.accentBrush] or [accentFill]; what is chosen sits on `primaryContainer` (tint).
 */
fun Palette.toColorScheme(): ColorScheme {
    val warnTint = lerp(surface, warn, 0.15f); val critTint = lerp(surface, critical, 0.15f)
    val base = if (dark) darkColorScheme() else lightColorScheme()
    return base.copy(
        primary = accentHi, onPrimary = onAccent,
        primaryContainer = tint, onPrimaryContainer = accentHi,
        inversePrimary = if (dark) Color(0xFF00585A) else Color(0xFF7FE0D8),
        secondary = muted, onSecondary = background,
        secondaryContainer = raised, onSecondaryContainer = text,
        tertiary = warn, onTertiary = onAccent,
        tertiaryContainer = warnTint, onTertiaryContainer = text,
        error = critical, onError = onAccent,
        errorContainer = critTint, onErrorContainer = text,
        background = background, onBackground = text,
        surface = surface, onSurface = text,
        surfaceVariant = raised, onSurfaceVariant = muted,
        surfaceTint = accent,
        // Messages at the bottom: the dark teal of the side menu, and light in the dark themes.
        inverseSurface = if (dark) text else nav, inverseOnSurface = if (dark) background else Color.White,
        surfaceDim = background, surfaceBright = surface,
        // Cards, sheets, dialogs and menus are all `surface`; fields and secondary buttons are `raised`.
        surfaceContainerLowest = surface, surfaceContainerLow = surface,
        surfaceContainer = surface, surfaceContainerHigh = surface, surfaceContainerHighest = raised,
        outline = lerp(line, text, 0.35f), outlineVariant = line,
    )
}

/** Small: buttons, fields, chips. Medium: cards. Large: sheets and dialogs. */
private val DelveShapes = Shapes(
    extraSmall = RoundedCornerShape(10.dp), small = RoundedCornerShape(10.dp), medium = RoundedCornerShape(14.dp),
    large = RoundedCornerShape(20.dp), extraLarge = RoundedCornerShape(20.dp),
)

@OptIn(ExperimentalTextApi::class)
private val Onest = FontFamily(
    listOf(FontWeight.Normal, FontWeight.Medium, FontWeight.SemiBold).map { w ->
        Font(R.font.onest, w, variationSettings = FontVariation.Settings(FontVariation.weight(w.weight)))
    },
)

/** Every digit has the same width, so amounts line up below each other. */
private fun type(size: Int, line: Int, weight: FontWeight) =
    TextStyle(fontFamily = Onest, fontWeight = weight, fontSize = size.sp, lineHeight = line.sp, fontFeatureSettings = "tnum")

/** 600 for headings and amounts, 500 for labels and buttons, 400 for the rest. */
private val DelveTypography = Typography(
    displayLarge = type(48, 56, FontWeight.SemiBold), displayMedium = type(42, 50, FontWeight.SemiBold), displaySmall = type(36, 44, FontWeight.SemiBold),
    headlineLarge = type(30, 38, FontWeight.SemiBold), headlineMedium = type(26, 34, FontWeight.SemiBold), headlineSmall = type(22, 30, FontWeight.SemiBold),
    titleLarge = type(19, 26, FontWeight.SemiBold), titleMedium = type(16, 22, FontWeight.SemiBold), titleSmall = type(14, 20, FontWeight.SemiBold),
    bodyLarge = type(16, 24, FontWeight.Normal), bodyMedium = type(14, 20, FontWeight.Normal), bodySmall = type(13, 18, FontWeight.Normal),
    labelLarge = type(15, 20, FontWeight.Medium), labelMedium = type(13, 18, FontWeight.Medium), labelSmall = type(12, 16, FontWeight.Medium),
)

/** The device's theme choice and how to change it (provided by MainActivity; the default is for previews and tests). */
class ThemeController(val current: ThemeId, val set: (ThemeId) -> Unit)
val LocalThemeController = staticCompositionLocalOf { ThemeController(ThemeId.Mist) {} }

/** The token palette of the theme in effect, for what Material has no role for. */
val LocalPalette = staticCompositionLocalOf { paletteOf(ThemeId.Mist) }

/** SPEC `accent`: small fills such as badges and dots. Content on it is `onPrimary` (the `on-accent` token). */
val ColorScheme.accentFill: Color @Composable @ReadOnlyComposable get() = LocalPalette.current.accent

@Composable
fun DelvePosTheme(theme: ThemeId = ThemeId.Mist, content: @Composable () -> Unit) {
    val palette = paletteOf(theme.resolve(isSystemInDarkTheme()))
    CompositionLocalProvider(LocalPalette provides palette) {
        MaterialTheme(colorScheme = remember(palette) { palette.toColorScheme() }, shapes = DelveShapes, typography = DelveTypography, content = content)
    }
}
