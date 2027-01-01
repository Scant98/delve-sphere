package com.delve.pos.ui

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import com.delve.pos.ui.theme.ThemeId
import com.delve.pos.ui.theme.paletteOf
import com.delve.pos.ui.theme.toColorScheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ThemeTest {
    @Test fun aStoredThemeStaysAndOnlyAMissingOrUnknownOneBecomesLight() {
        ThemeId.entries.forEach { assertEquals(it, ThemeId.parse(it.id)) }
        assertEquals(listOf("mist", "carbon", "deep", "steel", "system"), ThemeId.entries.map { it.id })
        listOf(null, "", "MIST", "solarized").forEach { assertEquals(ThemeId.Mist, ThemeId.parse(it)) }
    }

    @Test fun systemFollowsTheDeviceAndFixedThemesDoNot() {
        assertEquals(ThemeId.Carbon, ThemeId.System.resolve(systemDark = true))
        assertEquals(ThemeId.Mist, ThemeId.System.resolve(systemDark = false))
        assertEquals(ThemeId.Deep, ThemeId.Deep.resolve(systemDark = false))
        assertEquals(ThemeId.Mist, ThemeId.Mist.resolve(systemDark = true))
    }

    @Test fun palettesMatchTheSpecTable() {
        fun row(t: ThemeId) = paletteOf(t).run { listOf(background, surface, raised, tint, line, text, muted, accent, accentHi, onAccent, warn, critical, nav) }
        fun hex(vararg v: Long) = v.map { Color(0xFF000000 or it) }
        assertEquals(hex(0xF7F9F8, 0xFFFFFF, 0xEAF2F0, 0xD3E5E1, 0xDDE5E3, 0x0A0F14, 0x4A5855, 0x0C5A4C, 0x0A4A3F, 0xFFFFFF, 0x7A5200, 0xA23535, 0x003B33), row(ThemeId.Mist))
        assertEquals(hex(0x00181A, 0x041F21, 0x0A2B2D, 0x0E3A3B, 0x12403F, 0xDCDEDD, 0x99A2A1, 0x19A598, 0x3CC2B5, 0x00181A, 0xD9A441, 0xDC9090, 0x002423), row(ThemeId.Carbon))
        assertEquals(hex(0x00383A, 0x004749, 0x00585A, 0x002C2E, 0x0B7275, 0xF1F3F2, 0xB4C4C3, 0x3CC7BC, 0x7FE0D8, 0x00181A, 0xE3BC72, 0xE7B7B7, 0x002B2C), row(ThemeId.Deep))
        assertEquals(hex(0x14191A, 0x1C2223, 0x262E2F, 0x2F3C3A, 0x364142, 0xDCDEDD, 0xA3ACAB, 0x19A598, 0x3CC2B5, 0x00181A, 0xD9A441, 0xDF9999, 0x0E1314), row(ThemeId.Steel))
        assertTrue(listOf(ThemeId.Carbon, ThemeId.Deep, ThemeId.Steel).all { paletteOf(it).dark })
        assertTrue(!paletteOf(ThemeId.Mist).dark)
    }

    private fun contrast(a: Color, b: Color): Float {
        val (hi, lo) = listOf(a.luminance(), b.luminance()).sortedDescending()
        return (hi + 0.05f) / (lo + 0.05f)
    }

    /** SPEC section 9: text pairs clear WCAG AA (4.5:1) - checked on the Material roles the screens actually use. */
    @Test fun everyThemeClearsAaOnTheRolePairsInUse() {
        val failures = mutableListOf<String>()
        listOf(ThemeId.Carbon, ThemeId.Deep, ThemeId.Steel, ThemeId.Mist).forEach { t ->
            val p = paletteOf(t); val c = p.toColorScheme()
            // `surface` is also what sheets, dialogs and menus are made of; `raised` is fields and secondary buttons; `tint` is what is chosen.
            val grounds = mapOf("background" to c.background, "surface" to c.surface, "dialog" to c.surfaceContainerHigh, "raised" to c.surfaceContainerHighest, "tint" to c.primaryContainer)
            val texts = mapOf("text" to c.onSurface, "muted" to c.onSurfaceVariant, "accentHi" to c.primary, "warn" to c.tertiary, "critical" to c.error)
            val pairs = texts.flatMap { (tn, tc) -> grounds.map { (gn, gc) -> "$tn/$gn" to (tc to gc) } }.toMap() + mapOf(
                // The label of a button must read on the whole gradient, not only in the middle.
                "onAccent/accentTop" to (c.onPrimary to p.accentTop), "onAccent/accent" to (c.onPrimary to p.accent), "onAccent/accentEnd" to (c.onPrimary to p.accentEnd),
                "onPrimary/primary" to (c.onPrimary to c.primary), "onPrimaryContainer/primaryContainer" to (c.onPrimaryContainer to c.primaryContainer),
                "onSecondaryContainer/secondaryContainer" to (c.onSecondaryContainer to c.secondaryContainer),
                "onTertiary/tertiary" to (c.onTertiary to c.tertiary), "onTertiaryContainer/tertiaryContainer" to (c.onTertiaryContainer to c.tertiaryContainer),
                "onError/error" to (c.onError to c.error), "onErrorContainer/errorContainer" to (c.onErrorContainer to c.errorContainer),
                "inverseOnSurface/inverseSurface" to (c.inverseOnSurface to c.inverseSurface), "inversePrimary/inverseSurface" to (c.inversePrimary to c.inverseSurface),
            )
            pairs.forEach { (name, p) -> if (contrast(p.first, p.second) < 4.5f) failures += "${t.id} $name = ${contrast(p.first, p.second)}" }
        }
        assertEquals(emptyList<String>(), failures)
    }
}
