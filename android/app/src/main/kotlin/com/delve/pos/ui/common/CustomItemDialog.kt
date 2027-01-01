package com.delve.pos.ui.common

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.delve.pos.R

/** A line typed in for something not on the menu: its name and price as the waiter writes them. */
@Composable
fun CustomItemDialog(onSave: (String, Long) -> Unit, onDismiss: () -> Unit) {
    var name by rememberSaveable { mutableStateOf("") }
    var price by rememberSaveable { mutableStateOf("") }
    val n = name.trim()
    val p = price.toLongOrNull() ?: 0L
    val ok = n.isNotEmpty() && n.length <= 60 && price.matches(Regex("\\d{1,10}")) && p in 1L..1_000_000_000L
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.custom_title)) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(stringResource(R.string.custom_hint), style = MaterialTheme.typography.bodyMedium)
                Field(name, { name = it.take(60) }, stringResource(R.string.custom_name), Modifier.fillMaxWidth())
                Field(price, { price = it.take(12) }, stringResource(R.string.custom_price), Modifier.fillMaxWidth(), keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number))
            }
        },
        confirmButton = { BusyButton(stringResource(R.string.custom_add), { onSave(n, p) }, enabled = ok) },
        dismissButton = { SecondaryButton(stringResource(R.string.action_cancel), onDismiss, Modifier.heightIn(min = 54.dp)) },
    )
}
