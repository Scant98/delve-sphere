package com.delve.pos.ui.theme

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.delve.pos.R

fun ThemeId.labelRes() = when (this) {
    ThemeId.Carbon -> R.string.theme_carbon; ThemeId.Deep -> R.string.theme_deep; ThemeId.Steel -> R.string.theme_steel
    ThemeId.Mist -> R.string.theme_mist; ThemeId.System -> R.string.theme_system
}

private fun ThemeId.descRes() = when (this) {
    ThemeId.Carbon -> R.string.theme_carbon_desc; ThemeId.Deep -> R.string.theme_deep_desc; ThemeId.Steel -> R.string.theme_steel_desc
    ThemeId.Mist -> R.string.theme_mist_desc; ThemeId.System -> R.string.theme_system_desc
}

/** Theme choice for this device. Picking applies at once (the dialog itself re-themes), so the user sees the result before closing. */
@Composable
fun ThemePickerDialog(onDismiss: () -> Unit) {
    val controller = LocalThemeController.current
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.theme_title)) },
        text = {
            Column(Modifier.selectableGroup().verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                ThemeId.entries.forEach { t ->
                    val selected = t == controller.current
                    Surface(
                        shape = MaterialTheme.shapes.small,
                        color = if (selected) MaterialTheme.colorScheme.secondaryContainer else Color.Transparent,
                        border = if (selected) BorderStroke(1.dp, MaterialTheme.colorScheme.primary) else null,
                        modifier = Modifier.fillMaxWidth().heightIn(min = 64.dp)
                            .clip(MaterialTheme.shapes.small)
                            .selectable(selected = selected, role = Role.RadioButton, onClick = { controller.set(t) }),
                    ) {
                        Row(Modifier.padding(horizontal = 10.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            Swatch(t)
                            Column(Modifier.weight(1f)) {
                                Text(stringResource(t.labelRes()), style = MaterialTheme.typography.titleMedium)
                                Text(stringResource(t.descRes()), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            RadioButton(selected = selected, onClick = null)
                        }
                    }
                }
            }
        },
        confirmButton = { TextButton(onClick = onDismiss, modifier = Modifier.heightIn(min = 48.dp)) { Text(stringResource(R.string.action_done)) } },
    )
}

/** A miniature of the theme in its real colours: background, a surface card with text, and the accent. System shows Carbon | Mist. */
@Composable
private fun Swatch(theme: ThemeId) {
    val shape = RoundedCornerShape(10.dp)
    Row(Modifier.size(width = 72.dp, height = 48.dp).clip(shape).border(1.dp, MaterialTheme.colorScheme.outline, shape)) {
        val halves = if (theme == ThemeId.System) listOf(ThemeId.Carbon, ThemeId.Mist) else listOf(theme)
        halves.forEach { t ->
            val p = paletteOf(t)
            Box(Modifier.weight(1f).fillMaxHeight().background(p.background), contentAlignment = Alignment.Center) {
                if (halves.size > 1) Text("Aa", color = p.text, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                else Row(
                    Modifier.padding(5.dp).fillMaxWidth().background(p.surface, RoundedCornerShape(6.dp)).border(1.dp, p.line, RoundedCornerShape(6.dp)).padding(horizontal = 5.dp, vertical = 4.dp),
                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text("Aa", color = p.text, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    Box(Modifier.size(8.dp).background(p.muted, CircleShape))
                    Box(Modifier.size(12.dp).background(p.accent, CircleShape))
                }
            }
        }
    }
}
