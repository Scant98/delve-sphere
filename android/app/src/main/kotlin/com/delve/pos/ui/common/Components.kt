package com.delve.pos.ui.common

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilledTonalIconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.delve.pos.R
import com.delve.pos.domain.ItemStatus
import com.delve.pos.domain.Money
import com.delve.pos.ui.theme.accentFill
import com.delve.pos.ui.theme.accentButtonColors

/** Minimum touch target (SPEC section 9). */
val TouchTarget = 48.dp

@Composable
fun money(amount: Long): String = Money.format(amount)

/** A big button that shows a spinner and ignores taps while [busy] (second line of defence against double submit). */
@Composable
fun BusyButton(
    text: String, onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true, busy: Boolean = false,
    colors: androidx.compose.material3.ButtonColors = accentButtonColors(),
) {
    Button(
        onClick = { if (!busy) onClick() }, enabled = enabled && !busy, colors = colors,
        modifier = modifier.heightIn(min = 56.dp), shape = MaterialTheme.shapes.medium,
    ) {
        if (busy) CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp, color = MaterialTheme.colorScheme.onPrimary)
        else Text(text, style = MaterialTheme.typography.titleMedium, textAlign = TextAlign.Center)
    }
}

@Composable
fun Pill(text: String, container: Color, content: Color, modifier: Modifier = Modifier, outlined: Boolean = false) {
    Surface(
        modifier = modifier, shape = MaterialTheme.shapes.extraSmall, color = container, contentColor = content,
        border = if (outlined) BorderStroke(1.dp, content) else null,
    ) {
        Text(text, Modifier.padding(horizontal = 8.dp, vertical = 3.dp), style = MaterialTheme.typography.labelMedium, maxLines = 1)
    }
}

@Composable
fun ItemStatusPill(status: ItemStatus, modifier: Modifier = Modifier) {
    val c = MaterialTheme.colorScheme
    val (container, content, label) = when (status) {
        ItemStatus.Draft -> Triple(c.secondaryContainer, c.onSecondaryContainer, R.string.item_status_draft)
        ItemStatus.New -> Triple(c.surfaceContainerHighest, c.onSurface, R.string.item_status_new)
        ItemStatus.Preparing -> Triple(c.tertiaryContainer, c.onTertiaryContainer, R.string.item_status_preparing)
        ItemStatus.Ready -> Triple(c.accentFill, c.onPrimary, R.string.item_status_ready)
        ItemStatus.Served -> Triple(c.surfaceContainer, c.onSurfaceVariant, R.string.item_status_served)
    }
    Pill(stringResource(label), container, content, modifier)
}

@Composable
fun QtyStepper(qty: Int, onChange: (Int) -> Unit, modifier: Modifier = Modifier) {
    Row(modifier, verticalAlignment = Alignment.CenterVertically) {
        val less = stringResource(R.string.qty_decrease)
        FilledTonalIconButton(onClick = { onChange(qty - 1) }, modifier = Modifier.size(TouchTarget).semantics { contentDescription = less }) {
            Text("−", style = MaterialTheme.typography.titleLarge)
        }
        Text(qty.toString(), Modifier.widthIn(min = 36.dp), style = MaterialTheme.typography.titleMedium, textAlign = TextAlign.Center)
        val more = stringResource(R.string.qty_increase)
        FilledTonalIconButton(onClick = { onChange(qty + 1) }, modifier = Modifier.size(TouchTarget).semantics { contentDescription = more }) {
            Text("+", style = MaterialTheme.typography.titleLarge)
        }
    }
}

/** Total / VAT block: prices are VAT-inclusive, so VAT is informational (SPEC section 3). Subtotal and Discount rows appear only with a discount. */
@Composable
fun TotalsBlock(totals: Totals, vatRatePercent: Int, modifier: Modifier = Modifier) {
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(2.dp)) {
        if (totals.discount > 0) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text(stringResource(R.string.subtotal), color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodyMedium)
                Text(Money.format(totals.subtotal), color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodyMedium)
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text(
                    totals.discountReason?.let { stringResource(R.string.discount_with_reason, it) } ?: stringResource(R.string.discount),
                    Modifier.weight(1f), color = MaterialTheme.colorScheme.tertiary, style = MaterialTheme.typography.bodyMedium, maxLines = 2,
                )
                Text(Money.format(-totals.discount), color = MaterialTheme.colorScheme.tertiary, style = MaterialTheme.typography.bodyMedium)
            }
        }
        if (vatRatePercent > 0) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text(stringResource(R.string.vat_incl, vatRatePercent), color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodyMedium)
                Text(Money.format(totals.vat), color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodyMedium)
            }
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Text(stringResource(R.string.total), style = MaterialTheme.typography.titleLarge)
            Text(Money.format(totals.total), style = MaterialTheme.typography.headlineSmall, color = MaterialTheme.colorScheme.primary)
        }
    }
}

@Composable
fun ConfirmDialog(title: String, text: String, confirmLabel: String, onConfirm: () -> Unit, onDismiss: () -> Unit) {
    AlertDialog(
        onDismissRequest = onDismiss, title = { Text(title) }, text = { Text(text) },
        confirmButton = { TextButton(onClick = onConfirm, modifier = Modifier.heightIn(min = TouchTarget)) { Text(confirmLabel) } },
        dismissButton = { TextButton(onClick = onDismiss, modifier = Modifier.heightIn(min = TouchTarget)) { Text(stringResource(R.string.action_cancel)) } },
    )
}

/** Dialog with one text field (item note, void reason, customer name). [required]: confirm stays disabled while blank. */
@Composable
fun TextPromptDialog(
    title: String, label: String, initial: String, confirmLabel: String, required: Boolean,
    onConfirm: (String) -> Unit, onDismiss: () -> Unit, maxLength: Int = 200,
) {
    var value by rememberSaveable { mutableStateOf(initial) }
    AlertDialog(
        onDismissRequest = onDismiss, title = { Text(title) },
        text = {
            OutlinedTextField(
                value = value, onValueChange = { value = it.take(maxLength) }, label = { Text(label) },
                modifier = Modifier.fillMaxWidth(),
            )
        },
        confirmButton = {
            TextButton(onClick = { onConfirm(value.trim()) }, enabled = !required || value.isNotBlank(), modifier = Modifier.heightIn(min = TouchTarget)) { Text(confirmLabel) }
        },
        dismissButton = { TextButton(onClick = onDismiss, modifier = Modifier.heightIn(min = TouchTarget)) { Text(stringResource(R.string.action_cancel)) } },
    )
}

@Composable
fun EmptyState(text: String, modifier: Modifier = Modifier) {
    Box(modifier.fillMaxWidth().padding(32.dp), contentAlignment = Alignment.Center) {
        Text(text, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center, style = MaterialTheme.typography.bodyLarge)
    }
}
