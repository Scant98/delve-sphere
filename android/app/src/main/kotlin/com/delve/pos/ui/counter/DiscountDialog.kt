package com.delve.pos.ui.counter

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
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
import com.delve.pos.data.OrderCommands
import com.delve.pos.domain.Money
import com.delve.pos.ui.common.TouchTarget

/**
 * Order-level discount (SPEC section 3): percent presets (the amount is computed here and sent as TZS), a typed amount,
 * an optional reason and the live total. [onApply] with 0 removes the discount. Only offered before the first payment.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun DiscountDialog(subtotal: Long, currentDiscount: Long, currentReason: String?, onApply: (Long, String?) -> Unit, onDismiss: () -> Unit) {
    val c = MaterialTheme.colorScheme
    var amountText by rememberSaveable { mutableStateOf(if (currentDiscount > 0) currentDiscount.toString() else "") }
    var reason by rememberSaveable { mutableStateOf(currentReason.orEmpty()) }
    val amount = PayMath.parse(amountText)
    val valid = PayMath.discountValid(amount, subtotal)

    AlertDialog(
        onDismissRequest = onDismiss, title = { Text(stringResource(R.string.discount_title)) },
        text = {
            Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text(stringResource(R.string.subtotal), color = c.onSurfaceVariant)
                    Text(Money.format(subtotal), color = c.onSurfaceVariant)
                }
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    PayMath.DISCOUNT_PERCENTS.forEach { pct ->
                        val preset = PayMath.percentOf(subtotal, pct)
                        FilterChip(
                            selected = amount > 0 && amount == preset, onClick = { amountText = preset.toString() },
                            label = { Text(stringResource(R.string.discount_percent, pct), style = MaterialTheme.typography.titleSmall) },
                            modifier = Modifier.heightIn(min = TouchTarget),
                            colors = FilterChipDefaults.filterChipColors(selectedContainerColor = c.primaryContainer, selectedLabelColor = c.onPrimaryContainer),
                        )
                    }
                }
                OutlinedTextField(
                    value = amountText, onValueChange = { amountText = PayMath.digits(it) }, singleLine = true,
                    label = { Text(stringResource(R.string.discount_amount)) }, modifier = Modifier.fillMaxWidth(),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), isError = !valid,
                    supportingText = { if (!valid) Text(stringResource(R.string.discount_err_too_big)) },
                )
                OutlinedTextField(
                    value = reason, onValueChange = { reason = it.take(OrderCommands.MAX_DISCOUNT_REASON) }, singleLine = true,
                    label = { Text(stringResource(R.string.discount_reason)) }, modifier = Modifier.fillMaxWidth(),
                )
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text(stringResource(R.string.discount_total_after), style = MaterialTheme.typography.titleMedium)
                    Text(Money.format(PayMath.totalAfter(subtotal, amount)), style = MaterialTheme.typography.titleMedium, color = c.primary)
                }
                if (currentDiscount > 0) TextButton(
                    onClick = { onApply(0, null) }, modifier = Modifier.fillMaxWidth().heightIn(min = TouchTarget),
                    colors = ButtonDefaults.textButtonColors(contentColor = c.error),
                ) { Text(stringResource(R.string.action_remove_discount)) }
            }
        },
        confirmButton = {
            TextButton(
                onClick = { onApply(amount, reason.trim().ifBlank { null }) },
                enabled = valid && (amount > 0 || currentDiscount > 0), modifier = Modifier.heightIn(min = TouchTarget),
            ) { Text(stringResource(R.string.action_apply_discount)) }
        },
        dismissButton = { TextButton(onClick = onDismiss, modifier = Modifier.heightIn(min = TouchTarget)) { Text(stringResource(R.string.action_cancel)) } },
    )
}
