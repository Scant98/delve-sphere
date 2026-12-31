package com.delve.pos.ui.counter

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.ButtonDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.delve.pos.R
import com.delve.pos.domain.Business
import com.delve.pos.domain.ItemStatus
import com.delve.pos.domain.Money
import com.delve.pos.domain.Order
import com.delve.pos.domain.OrderStatus
import com.delve.pos.domain.Vertical
import com.delve.pos.domain.balance
import com.delve.pos.ui.common.BusyButton
import com.delve.pos.ui.common.ConfirmDialog
import com.delve.pos.ui.common.ItemStatusPill
import com.delve.pos.ui.common.TextPromptDialog
import com.delve.pos.ui.common.TotalsBlock
import com.delve.pos.ui.common.TouchTarget
import com.delve.pos.ui.common.toLines
import com.delve.pos.ui.common.totals
import com.delve.pos.ui.print.PrintOrderButton

/**
 * One order for the cashier: lines, VAT, payments, and the actions. Open/billing: Pay (+ Discount before the first payment;
 * + Void for manager/owner, only without payments). Paid: receipt + share. Void: the reason.
 */
@Composable
fun OrderDetail(
    business: Business, order: Order, tableName: String?, staffName: String?, canVoid: Boolean, canPay: Boolean, busy: Boolean,
    onBack: (() -> Unit)?, onPay: () -> Unit, onVoidOrder: (String) -> Unit, onVoidItem: (String) -> Unit, modifier: Modifier = Modifier,
    canDiscount: Boolean = false, onDiscount: (Long, String?) -> Unit = { _, _ -> }, onAddItem: (() -> Unit)? = null,
) {
    val c = MaterialTheme.colorScheme
    var voidReason by rememberSaveable { mutableStateOf(false) }
    var voidItemId by rememberSaveable { mutableStateOf<String?>(null) }
    var discountDialog by rememberSaveable { mutableStateOf(false) }
    val active = order.status == OrderStatus.Open || order.status == OrderStatus.Billing
    val title = orderTitle(order, tableName)

    Column(modifier.verticalScroll(rememberScrollState()).padding(horizontal = 12.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (onBack != null) IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, stringResource(R.string.back_to_orders)) }
            Column(Modifier.weight(1f)) {
                Text(title, style = MaterialTheme.typography.headlineSmall)
                val meta = listOfNotNull(
                    if (order.number > 0) stringResource(R.string.order_short, order.number.toString()) else stringResource(R.string.pending_sync),
                    order.customerName, staffName,
                ).joinToString(" · ")
                Text(meta, style = MaterialTheme.typography.bodyMedium, color = c.onSurfaceVariant)
            }
            StatusChip(order)
        }
        HorizontalDivider(color = c.outlineVariant)

        order.toLines().forEach { l ->
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text("${l.qty} × ${l.name}", style = MaterialTheme.typography.titleMedium)
                    l.note?.let { Text(stringResource(R.string.note_prefix, it), style = MaterialTheme.typography.bodyMedium, color = c.tertiary) }
                    if (active && l.status != ItemStatus.Draft) ItemStatusPill(l.status, Modifier.padding(top = 2.dp))
                }
                Text(Money.format(l.lineTotal), style = MaterialTheme.typography.titleMedium)
                if (canVoid && active && l.status != ItemStatus.Served && order.payments.isEmpty()) {
                    IconButton(onClick = { voidItemId = l.key }, modifier = Modifier.size(TouchTarget)) { Icon(Icons.Filled.Delete, stringResource(R.string.action_void)) }
                }
            }
        }
        HorizontalDivider(color = c.outlineVariant)
        TotalsBlock(order.totals, business.vatRatePercent)

        if (order.payments.isNotEmpty()) {
            if (order.status != OrderStatus.Paid) MethodChips(business, order)
            order.payments.forEach {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text("${business.methodLabel(it.method) { id -> stringResource(id) }}${it.reference?.let { r -> " ($r)" } ?: ""}", color = c.onSurfaceVariant)
                    Text(Money.format(it.amount), color = c.onSurfaceVariant)
                }
            }
        }

        when {
            active -> {
                if (order.paid > 0) Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text(stringResource(R.string.pay_balance_due), style = MaterialTheme.typography.titleMedium, color = c.tertiary)
                    Text(Money.format(order.balance), style = MaterialTheme.typography.titleMedium, color = c.tertiary)
                }
                if (canPay) BusyButton(
                    stringResource(R.string.action_pay, Money.format(order.balance)), onClick = onPay,
                    enabled = order.total > 0, busy = busy, modifier = Modifier.fillMaxWidth(),
                )
                if (onAddItem != null && !order.status.isClosed) OutlinedButton(
                    onClick = onAddItem, enabled = !busy, modifier = Modifier.fillMaxWidth().heightIn(min = TouchTarget), shape = MaterialTheme.shapes.medium,
                ) { Text(stringResource(R.string.action_add_item)) }
                if (business.vertical == Vertical.Restaurant) PrintOrderButton(order)
                // Discount and Void both need an order without payments (SPEC section 5).
                val showDiscount = canDiscount && order.payments.isEmpty() && order.subtotal > 0
                val showVoid = canVoid && order.payments.isEmpty()
                if (showDiscount || showVoid) Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (showDiscount) OutlinedButton(
                        onClick = { discountDialog = true }, enabled = !busy, modifier = Modifier.weight(1f).heightIn(min = 52.dp),
                        shape = MaterialTheme.shapes.medium,
                    ) { Text(stringResource(R.string.action_discount)) }
                    if (showVoid) OutlinedButton(
                        onClick = { voidReason = true }, enabled = !busy, modifier = Modifier.weight(1f).heightIn(min = 52.dp),
                        colors = ButtonDefaults.outlinedButtonColors(contentColor = c.error), shape = MaterialTheme.shapes.medium,
                    ) { Text(stringResource(R.string.action_void_order)) }
                }
            }
            order.status == OrderStatus.Paid -> ReceiptCard(business, order, tableName, staffName)
            else -> Text(stringResource(R.string.void_reason_shown, order.voidReason ?: "-"), color = c.onSurfaceVariant)
        }
    }

    if (discountDialog) DiscountDialog(
        subtotal = order.subtotal, currentDiscount = order.discount, currentReason = order.discountReason,
        onApply = { amount, reason -> discountDialog = false; onDiscount(amount, reason) }, onDismiss = { discountDialog = false },
    )
    if (voidReason) TextPromptDialog(
        title = stringResource(R.string.void_order_title), label = stringResource(R.string.void_reason_label), initial = "",
        confirmLabel = stringResource(R.string.action_void_order), required = true, maxLength = 200,
        onConfirm = { voidReason = false; onVoidOrder(it) }, onDismiss = { voidReason = false },
    )
    voidItemId?.let { id ->
        val line = order.items.firstOrNull { it.id == id }
        if (line == null) voidItemId = null else ConfirmDialog(
            title = stringResource(R.string.void_item_title, line.name), text = stringResource(R.string.void_item_text),
            confirmLabel = stringResource(R.string.action_void), onDismiss = { voidItemId = null },
            onConfirm = { voidItemId = null; onVoidItem(id) },
        )
    }
}
