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
    @Test fun storedIdParsesAndAnythingElseFallsBackToCarbon() {
        ThemeId.entries.forEach { assertEquals(it, ThemeId.parse(it.id)) }
        assertEquals(listOf("carbon", "deep", "steel", "mist", "system"), ThemeId.entries.map { it.id })
        listOf(null, "", "MIST", "solarized").forEach { assertEquals(ThemeId.Carbon, ThemeId.parse(it)) }
    }

    @Test fun systemFollowsTheDeviceAndFixedThemesDoNot() {
        assertEquals(ThemeId.Carbon, ThemeId.System.resolve(systemDark = true))
        assertEquals(ThemeId.Mist, ThemeId.System.resolve(systemDark = false))
        assertEquals(ThemeId.Deep, ThemeId.Deep.resolve(systemDark = false))
        assertEquals(ThemeId.Mist, ThemeId.Mist.resolve(systemDark = true))
    }

    @Test fun palettesMatchTheSpecTable() {
        fun row(t: ThemeId) = paletteOf(t).run { listOf(background, surface, raised, line, text, muted, accent, accentHi, onAccent, warn, critical) }
        fun hex(vararg v: Long) = v.map { Color(0xFF000000 or it) }
        assertEquals(hex(0x00181A, 0x041F21, 0x0A2B2D, 0x12403F, 0xDCDEDD, 0x99A2A1, 0x00989B, 0x19B5B8, 0x00181A, 0xD9A441, 0xD27979), row(ThemeId.Carbon))
        assertEquals(hex(0x00383A, 0x004749, 0x00585A, 0x0B7275, 0xF1F3F2, 0xB4C4C3, 0x19B5B8, 0x5ED6D8, 0x00181A, 0xE3BC72, 0xE7B7B7), row(ThemeId.Deep))
        assertEquals(hex(0x14191A, 0x1C2223, 0x262E2F, 0x364142, 0xDCDEDD, 0x99A2A1, 0x00989B, 0x19B5B8, 0x00181A, 0xD9A441, 0xD58383), row(ThemeId.Steel))
        assertEquals(hex(0xE9EBEA, 0xFFFFFF, 0xF3F5F4, 0xC5CBCA, 0x00181A, 0x4F5B5A, 0x007A7D, 0x00585A, 0xFFFFFF, 0x795500, 0xA23535), row(ThemeId.Mist))
        assertTrue(ThemeId.entries.filter { it != ThemeId.Mist }.all { paletteOf(it).dark })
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
            val c = paletteOf(t).toColorScheme()
            val pairs = mapOf(
                "onBackground/background" to (c.onBackground to c.background), "onSurface/surface" to (c.onSurface to c.surface),
                "onSurface/surfaceContainer" to (c.onSurface to c.surfaceContainer), "onSurface/surfaceContainerHighest" to (c.onSurface to c.surfaceContainerHighest),
                "onSurfaceVariant/background" to (c.onSurfaceVariant to c.background), "onSurfaceVariant/surface" to (c.onSurfaceVariant to c.surface),
                "onSurfaceVariant/surfaceContainer" to (c.onSurfaceVariant to c.surfaceContainer),
                "onSurface/primaryContainer" to (c.onSurface to c.primaryContainer),
                "onPrimary/primary" to (c.onPrimary to c.primary), "onPrimaryContainer/primaryContainer" to (c.onPrimaryContainer to c.primaryContainer),
                "onSecondaryContainer/secondaryContainer" to (c.onSecondaryContainer to c.secondaryContainer),
                "onTertiary/tertiary" to (c.onTertiary to c.tertiary), "onTertiaryContainer/tertiaryContainer" to (c.onTertiaryContainer to c.tertiaryContainer),
                "onError/error" to (c.onError to c.error), "onErrorContainer/errorContainer" to (c.onErrorContainer to c.errorContainer),
                "onAccent/accentFill" to (c.onPrimary to paletteOf(t).accent),
                "primary/surface" to (c.primary to c.surface), "primary/background" to (c.primary to c.background), "primary/raised" to (c.primary to c.surfaceContainerHigh),
                "tertiary/surface" to (c.tertiary to c.surface), "tertiary/raised" to (c.tertiary to c.surfaceContainer), "tertiary/tertiaryContainer" to (c.tertiary to c.tertiaryContainer),
                "error/surface" to (c.error to c.surface), "error/raised" to (c.error to c.surfaceContainer), "error/errorContainer" to (c.error to c.errorContainer),
                "inverseOnSurface/inverseSurface" to (c.inverseOnSurface to c.inverseSurface), "inversePrimary/inverseSurface" to (c.inversePrimary to c.inverseSurface),
            )
            pairs.forEach { (name, p) -> if (contrast(p.first, p.second) < 4.5f) failures += "${t.id} $name = ${contrast(p.first, p.second)}" }
        }
        assertEquals(emptyList<String>(), failures)
    }
}
