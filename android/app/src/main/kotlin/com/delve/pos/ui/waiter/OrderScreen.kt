package com.delve.pos.ui.waiter

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.delve.pos.R
import com.delve.pos.data.PosRepository
import com.delve.pos.domain.ItemStatus
import com.delve.pos.domain.Order
import com.delve.pos.domain.OrderStatus
import com.delve.pos.domain.OrderType
import com.delve.pos.domain.Vertical
import com.delve.pos.domain.draftItems
import com.delve.pos.ui.common.BusyButton
import com.delve.pos.ui.common.Cart
import com.delve.pos.ui.common.ComposerActions
import com.delve.pos.ui.common.ConfirmDialog
import com.delve.pos.ui.common.EmptyState
import com.delve.pos.ui.common.Pill
import com.delve.pos.ui.common.SaleComposer
import com.delve.pos.ui.common.toLines
import com.delve.pos.ui.common.totals
import com.delve.pos.ui.print.PrintOrderButton

/** One order (existing, or new = local cart). Menu + lines via [SaleComposer]; actions Send to kitchen / Request bill. */
@Composable
fun OrderScreen(repo: PosRepository, vm: WaiterViewModel, dest: WaiterDest.Order, onBack: () -> Unit) {
    val order by remember(dest.orderId) { dest.orderId?.let { repo.order(it) } ?: kotlinx.coroutines.flow.flowOf(null) }.collectAsStateWithLifecycle(initialValue = null)
    val business by repo.business.collectAsStateWithLifecycle(initialValue = null)
    val categories by repo.categories.collectAsStateWithLifecycle(initialValue = emptyList())
    val products by repo.products.collectAsStateWithLifecycle(initialValue = emptyList())
    val tables by repo.tables.collectAsStateWithLifecycle(initialValue = emptyList())
    val session by repo.session.collectAsStateWithLifecycle()
    val cart by vm.cart.collectAsStateWithLifecycle()
    val customer by vm.customerName.collectAsStateWithLifecycle()
    val busy by vm.runner.busy.collectAsStateWithLifecycle()
    var confirmBill by rememberSaveable { mutableStateOf(false) }

    val biz = business
    if (biz == null) { Box(Modifier.fillMaxSize()) {}; return }
    if (dest.orderId != null && order == null) {
        // Order not (yet) in Room - e.g. removed by a snapshot. Never crash: explain and offer the way back.
        Column(Modifier.fillMaxSize().padding(16.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            EmptyState(stringResource(R.string.order_not_found))
            OutlinedButton(onClick = onBack) { Text(stringResource(R.string.back_to_tables)) }
        }
        return
    }

    val canVoidSent = session?.staff?.role?.isManagerOrOwner == true
    val productMap = remember(products) { products.associateBy { it.id } }
    val o = order
    val lines = if (o != null) o.toLines() else Cart.toUi(cart, productMap)
    val totals = if (o != null) o.totals else Cart.totals(lines, biz.vatRatePercent)
    val closed = o?.status?.isClosed == true
    val drafts = if (o != null) o.draftItems.size else cart.size
    val tableName = dest.tableId?.let { id -> tables.firstOrNull { it.id == id }?.name }

    Column(Modifier.fillMaxSize()) {
        OrderTopBar(dest, o, tableName, onBack = onBack, onAnotherCheck = { vm.newOrder(dest.tableId, OrderType.DineIn) })
        SaleComposer(
            categories = categories, products = products, lines = lines, totals = totals, vatRatePercent = biz.vatRatePercent,
            showPrepHint = biz.vertical == Vertical.Restaurant, canVoidSent = canVoidSent && !closed, startOnCart = dest.orderId != null,
            actions = ComposerActions(
                onAdd = { if (!closed) vm.add(it) }, onSetQty = vm::setQty, onRemove = vm::remove, onNote = vm::setNote,
                onServe = vm::markServed, onServeAll = vm::markAllServed, bellServe = biz.kitchenScreen == false,
                onCustom = if (!closed) vm::addCustom else null,
            ),
            header = {
                if (o == null && dest.orderType == OrderType.Takeaway) {
                    OutlinedTextField(
                        value = customer, onValueChange = { vm.setCustomer(it.take(100)) }, singleLine = true,
                        label = { Text(stringResource(R.string.customer_name_optional)) },
                        modifier = Modifier.fillMaxWidth().padding(bottom = 6.dp),
                    )
                } else o?.customerName?.let { Text(it, style = MaterialTheme.typography.titleMedium, modifier = Modifier.padding(bottom = 4.dp)) }
            },
            footer = {
                if (closed) {
                    Text(stringResource(if (order?.status == OrderStatus.Paid) R.string.order_is_paid else R.string.order_is_void), color = MaterialTheme.colorScheme.onSurfaceVariant)
                } else {
                    BusyButton(
                        text = stringResource(R.string.action_send_kitchen) + if (drafts > 0) " ($drafts)" else "",
                        onClick = vm::send, enabled = drafts > 0, busy = busy, modifier = Modifier.fillMaxWidth(),
                    )
                    if (o != null) {
                        if (o.status == OrderStatus.Billing) {
                            Text(stringResource(R.string.bill_waiting), color = MaterialTheme.colorScheme.tertiary, style = MaterialTheme.typography.titleSmall)
                        } else {
                            val hasSent = o.items.any { !it.voided && it.status != ItemStatus.Draft }
                            OutlinedButton(
                                onClick = { confirmBill = true }, enabled = hasSent && drafts == 0 && !busy,
                                modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp), shape = MaterialTheme.shapes.medium,
                                colors = ButtonDefaults.outlinedButtonColors(contentColor = MaterialTheme.colorScheme.primary),
                            ) { Text(stringResource(R.string.action_request_bill), style = MaterialTheme.typography.titleMedium) }
                            if (drafts > 0 && hasSent) Text(stringResource(R.string.send_before_bill), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        PrintOrderButton(o)
                    }
                }
            },
        )
    }

    if (confirmBill) ConfirmDialog(
        title = stringResource(R.string.confirm_bill_title), text = stringResource(R.string.confirm_bill_text, tableName ?: stringResource(R.string.takeaway)),
        confirmLabel = stringResource(R.string.action_request_bill), onDismiss = { confirmBill = false },
        onConfirm = { confirmBill = false; vm.requestBill() },
    )
}

@Composable
private fun OrderTopBar(dest: WaiterDest.Order, order: Order?, tableName: String?, onBack: () -> Unit, onAnotherCheck: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Row(Modifier.fillMaxWidth().padding(start = 4.dp, end = 12.dp), verticalAlignment = Alignment.CenterVertically) {
        IconButton(onClick = onBack, modifier = Modifier.heightIn(min = 48.dp)) { Icon(Icons.AutoMirrored.Filled.ArrowBack, stringResource(R.string.back_to_tables)) }
        Column(Modifier.weight(1f)) {
            val title = if (dest.orderType == OrderType.DineIn) stringResource(R.string.table_title, tableName ?: "?") else stringResource(R.string.takeaway)
            Text(
                title + " · " + (order?.number?.takeIf { it > 0 }?.let { stringResource(R.string.order_short, it.toString()) } ?: stringResource(R.string.order_new)),
                style = MaterialTheme.typography.titleLarge, maxLines = 1,
            )
        }
        if (order != null && order.number == 0) {
            Icon(Icons.Filled.Warning, null, Modifier.padding(end = 4.dp), tint = c.tertiary)
            Text(stringResource(R.string.pending_sync), style = MaterialTheme.typography.labelMedium, color = c.tertiary, modifier = Modifier.padding(end = 8.dp))
        }
        order?.let {
            if (it.status == OrderStatus.Billing) Pill(stringResource(R.string.table_billing), c.tertiaryContainer, c.onTertiaryContainer, Modifier.padding(end = 6.dp))
        }
        if (dest.orderType == OrderType.DineIn && order != null && !order.status.isClosed) {
            TextButton(onClick = onAnotherCheck, modifier = Modifier.heightIn(min = 48.dp)) { Text(stringResource(R.string.action_another_check)) }
        }
    }
}
