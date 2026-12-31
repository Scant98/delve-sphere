package com.delve.pos.ui

import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.toArgb
import androidx.core.graphics.drawable.toDrawable
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.delve.pos.PosApp
import com.delve.pos.ui.print.LocalPrinting
import com.delve.pos.ui.theme.DelvePosTheme
import com.delve.pos.ui.theme.LocalThemeController
import com.delve.pos.ui.theme.ThemeController
import com.delve.pos.ui.theme.ThemeId
import com.delve.pos.ui.theme.paletteOf

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val container = (application as PosApp).container
        val repo = container.repo
        val nightMask = resources.configuration.uiMode and android.content.res.Configuration.UI_MODE_NIGHT_MASK
        applyWindow(ThemeId.parse(repo.themeId.value).resolve(nightMask != android.content.res.Configuration.UI_MODE_NIGHT_NO))
        setContent {
            val themeId by repo.themeId.collectAsStateWithLifecycle()
            val theme = ThemeId.parse(themeId)
            val resolved = theme.resolve(isSystemInDarkTheme())
            LaunchedEffect(resolved) { applyWindow(resolved) }
            CompositionLocalProvider(LocalPrinting provides container.printing, LocalThemeController provides ThemeController(theme) { repo.setThemeId(it.id) }) {
                DelvePosTheme(theme) {
                    // Surface provides the default content color (otherwise bare Text is black on the background).
                    Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) { AppRoot(repo) }
                }
            }
        }
    }

    /** Window background (no dark flash behind a light theme) and system-bar icon contrast for [theme] (already resolved). */
    private fun applyWindow(theme: ThemeId) {
        val palette = paletteOf(theme)
        window.setBackgroundDrawable(palette.background.toArgb().toDrawable())
        val bars = if (palette.dark) SystemBarStyle.dark(Color.TRANSPARENT) else SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT)
        enableEdgeToEdge(statusBarStyle = bars, navigationBarStyle = bars)
    }
}
