package com.delve.pos.ui.counter

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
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
import com.delve.pos.data.OrderCommands
import com.delve.pos.ui.common.AmountRow
import com.delve.pos.ui.common.BusyButton
import com.delve.pos.ui.common.ChoiceChip
import com.delve.pos.ui.common.Field
import com.delve.pos.ui.common.SecondaryButton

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
                AmountRow(stringResource(R.string.subtotal), subtotal)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    PayMath.DISCOUNT_PERCENTS.forEach { pct ->
                        val preset = PayMath.percentOf(subtotal, pct)
                        ChoiceChip(stringResource(R.string.discount_percent, pct), amount > 0 && amount == preset, { amountText = preset.toString() })
                    }
                }
                Field(
                    amountText, { amountText = PayMath.digits(it) }, stringResource(R.string.discount_amount), Modifier.fillMaxWidth(),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), isError = !valid, note = if (valid) null else stringResource(R.string.discount_err_too_big),
                )
                Field(reason, { reason = it.take(OrderCommands.MAX_DISCOUNT_REASON) }, stringResource(R.string.discount_reason), Modifier.fillMaxWidth())
                AmountRow(stringResource(R.string.discount_total_after), PayMath.totalAfter(subtotal, amount), MaterialTheme.typography.titleMedium, c.onSurface)
                if (currentDiscount > 0) SecondaryButton(stringResource(R.string.action_remove_discount), { onApply(0, null) }, Modifier.fillMaxWidth(), danger = true)
            }
        },
        confirmButton = {
            BusyButton(stringResource(R.string.action_apply_discount), { onApply(amount, reason.trim().ifBlank { null }) }, enabled = valid && (amount > 0 || currentDiscount > 0))
        },
        dismissButton = { SecondaryButton(stringResource(R.string.action_cancel), onDismiss, Modifier.heightIn(min = 54.dp)) },
    )
}
