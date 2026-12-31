package com.delve.pos.ui.counter

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.TextButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.snapshots.SnapshotStateMap
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.delve.pos.R
import com.delve.pos.data.PayPart
import com.delve.pos.domain.Business
import com.delve.pos.domain.Money
import com.delve.pos.domain.Order
import com.delve.pos.domain.OrderStatus
import com.delve.pos.domain.PaymentMethod
import com.delve.pos.domain.balance
import com.delve.pos.domain.change
import com.delve.pos.ui.common.BusyButton
import com.delve.pos.ui.common.Pill
import com.delve.pos.ui.common.TouchTarget

/**
 * Take payments on [order] until the balance is 0 (split payments: each Confirm records one payment and the sheet stays open
 * for the rest). A discount can be set until the first payment ([canDiscount]). When the order is paid the sheet turns into the receipt / share view.
 */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun PaySheet(
    business: Business, order: Order, title: String, tableName: String?, staffName: String?, busy: Boolean,
    onPay: (PaymentMethod, Long, String?) -> Unit, onDismiss: () -> Unit,
    canDiscount: Boolean = false, onDiscount: (Long, String?) -> Unit = { _, _ -> }, onAddItem: (() -> Unit)? = null,
    onPaySplit: (List<PayPart>) -> Unit = {},
) {
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true), sheetMaxWidth = 640.dp) {
        Column(Modifier.fillMaxWidth().imePadding().padding(horizontal = 16.dp).padding(bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            if (order.status == OrderStatus.Paid) PaidBody(business, order, tableName, staffName, onDone = onDismiss)
            else PayBody(business, order, title, busy, onPay, onPaySplit, onDismiss, canDiscount, onDiscount, onAddItem)
        }
    }
}

/** Subtotal and Discount (reason) above the total, only when the order carries a discount (SPEC section 3). */
@Composable
private fun DiscountRows(order: Order) {
    if (order.discount <= 0) return
    val c = MaterialTheme.colorScheme
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(stringResource(R.string.subtotal), style = MaterialTheme.typography.bodyMedium, color = c.onSurfaceVariant)
        Text(Money.format(order.subtotal), style = MaterialTheme.typography.bodyMedium, color = c.onSurfaceVariant)
    }
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(
            order.discountReason?.let { stringResource(R.string.discount_with_reason, it) } ?: stringResource(R.string.discount),
            Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium, color = c.tertiary, maxLines = 2,
        )
        Text(Money.format(-order.discount), style = MaterialTheme.typography.bodyMedium, color = c.tertiary)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ColumnScope.PayBody(
    business: Business, order: Order, title: String, busy: Boolean, onPay: (PaymentMethod, Long, String?) -> Unit, onPaySplit: (List<PayPart>) -> Unit, onDismiss: () -> Unit,
    canDiscount: Boolean, onDiscount: (Long, String?) -> Unit, onAddItem: (() -> Unit)?,
) {
    val c = MaterialTheme.colorScheme
    val balance = order.balance
    val methods = business.enabledMethods
    var methodId by rememberSaveable { mutableStateOf(methods.first().id) }
    // After a part payment the form starts empty: a second tap on the button must never take the rest.
    var amountText by rememberSaveable(order.id, order.payments.size) { mutableStateOf(if (order.payments.isEmpty()) PayMath.defaultAmount(balance) else "") }
    var reference by rememberSaveable(order.id, order.payments.size) { mutableStateOf("") }
    var discountDialog by rememberSaveable { mutableStateOf(false) }
    // Only the business's enabled methods, in its order. One switched off while the sheet is open must be chosen again: never take another in its place.
    val method = methods.firstOrNull { it.id == methodId }
    // A discount changed the balance before any payment: follow it unless the cashier already typed a different amount.
    var seenBalance by rememberSaveable(order.id) { mutableLongStateOf(balance) }
    LaunchedEffect(balance) {
        if (balance != seenBalance) {
            if (amountText == PayMath.defaultAmount(seenBalance)) amountText = PayMath.defaultAmount(balance)
            seenBalance = balance
        }
    }

    // Split: an amount for each method, all taken in one step. It starts again after every payment.
    var splitting by rememberSaveable(order.id, order.payments.size) { mutableStateOf(false) }
    val splitAmounts = rememberSaveable(order.id, order.payments.size, saver = TextsSaver) { mutableStateMapOf<String, String>() }
    val splitRefs = rememberSaveable(order.id, order.payments.size, saver = TextsSaver) { mutableStateMapOf<String, String>() }
    // One switched off after an amount was typed stays in sight: that part must never just drop out.
    val rows = (methods + splitAmounts.keys.map(::PaymentMethod).filter { it !in methods && PayMath.parse(splitAmounts[it.id].orEmpty()) > 0 })
        .map { SplitRow(it, PayMath.parse(splitAmounts[it.id].orEmpty()), splitRefs[it.id].orEmpty(), business.asksReference(it), on = it in methods) }
    val split = PayMath.split(rows, balance)

    val amount = PayMath.parse(amountText)
    val needsRef = method != null && business.asksReference(method)
    val check = PayMath.check(method, amount, reference, balance, needsRef)

    Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(10.dp)) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(title, Modifier.weight(1f), style = MaterialTheme.typography.titleLarge)
        // Discount only until the first payment is taken (SPEC section 5).
        if (canDiscount && order.payments.isEmpty() && order.subtotal > 0) TextButton(onClick = { discountDialog = true }, enabled = !busy, modifier = Modifier.heightIn(min = TouchTarget)) {
            Text(stringResource(R.string.action_discount))
        }
        if (onAddItem != null && order.status != OrderStatus.Paid) TextButton(onClick = onAddItem, enabled = !busy, modifier = Modifier.heightIn(min = TouchTarget)) {
            Text(stringResource(R.string.action_add_item))
        }
        if (order.number > 0) Pill(stringResource(R.string.order_short, order.number.toString()), c.secondaryContainer, c.onSecondaryContainer)
    }
    DiscountRows(order)
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.Bottom) {
        Column {
            Text(stringResource(R.string.pay_balance_due), style = MaterialTheme.typography.labelLarge, color = c.onSurfaceVariant)
            Text(Money.format(balance), style = MaterialTheme.typography.headlineMedium, color = c.primary)
        }
        if (order.paid > 0) Column(horizontalAlignment = Alignment.End) {
            Text(stringResource(R.string.pay_already_paid), style = MaterialTheme.typography.labelLarge, color = c.onSurfaceVariant)
            Text(Money.format(order.paid), style = MaterialTheme.typography.titleMedium)
        }
    }
    order.payments.forEach {
        Text(
            "✓ ${business.methodLabel(it.method) { id -> stringResource(id) }}${it.reference?.let { r -> " ($r)" } ?: ""} · ${Money.format(it.amount)}",
            style = MaterialTheme.typography.bodyMedium, color = c.onSurfaceVariant,
        )
    }

    if (methods.size > 1) Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        listOf(false to R.string.pay_one, true to R.string.pay_split).forEach { (on, text) ->
            FilterChip(selected = splitting == on, onClick = { splitting = on }, label = { Text(stringResource(text), style = MaterialTheme.typography.titleSmall) }, modifier = Modifier.heightIn(min = 52.dp))
        }
    }
    if (splitting) SplitRows(business, rows, balance, onAmount = { m, v -> splitAmounts[m.id] = v }, onReference = { m, v -> splitRefs[m.id] = v })
    else {
    Text(stringResource(R.string.pay_method), style = MaterialTheme.typography.titleSmall)
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        methods.forEach { m ->
            FilterChip(
                selected = m == method, onClick = { methodId = m.id; if (!m.isCash && amount > balance) amountText = PayMath.defaultAmount(balance) },
                label = { Text(business.methodLabel(m) { stringResource(it) }, style = MaterialTheme.typography.titleSmall) }, modifier = Modifier.heightIn(min = 52.dp),
                colors = FilterChipDefaults.filterChipColors(selectedContainerColor = c.primaryContainer, selectedLabelColor = c.onPrimaryContainer),
            )
        }
    }

    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(stringResource(if (method?.isCash == true) R.string.pay_cash_received else R.string.pay_amount), style = MaterialTheme.typography.labelLarge, color = c.onSurfaceVariant)
        Text(Money.format(amount), style = MaterialTheme.typography.displaySmall, color = if (check is PayCheck.Valid) c.onSurface else c.onSurfaceVariant)
    }

    if (method?.isCash == true) FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        FilledTonalButton(onClick = { amountText = PayMath.defaultAmount(balance) }, modifier = Modifier.heightIn(min = TouchTarget)) { Text(stringResource(R.string.pay_exact)) }
        PayMath.QUICK_CASH.forEach { q ->
            FilledTonalButton(onClick = { amountText = q.toString() }, modifier = Modifier.heightIn(min = TouchTarget)) { Text(Money.format(q).removePrefix("TZS ")) }
        }
    }

    Keypad(onDigits = { amountText = PayMath.append(amountText, it) }, onBackspace = { amountText = PayMath.backspace(amountText) })

    if (needsRef) OutlinedTextField(
        value = reference, onValueChange = { reference = it.take(60) }, singleLine = true,
        label = { Text(stringResource(R.string.pay_reference)) }, modifier = Modifier.fillMaxWidth(),
        isError = reference.isBlank() && amount > 0,
        supportingText = { if (reference.isBlank()) Text(stringResource(R.string.pay_reference_required)) },
    )
    }

    }
    // Pinned footer: live result of this payment (change for cash, what remains otherwise) and Confirm stay visible while the keypad scrolls.
    if (splitting) Text(
        when {
            split.over -> stringResource(R.string.pay_err_split_over)
            split.parts.isEmpty() -> stringResource(R.string.pay_split_hint)
            split.change > 0 -> stringResource(R.string.pay_change, Money.format(split.change))
            split.remaining > 0 -> stringResource(R.string.pay_remaining_after, Money.format(split.remaining))
            else -> stringResource(R.string.pay_settles)
        },
        style = MaterialTheme.typography.titleMedium,
        color = if (split.over) c.error else if (split.parts.isEmpty()) c.onSurfaceVariant else if (split.remaining > 0) c.tertiary else c.primary,
    ) else when (check) {
        is PayCheck.Valid -> when {
            check.change > 0 -> Text(stringResource(R.string.pay_change, Money.format(check.change)), style = MaterialTheme.typography.headlineSmall, color = c.primary)
            check.remaining > 0 -> Text(stringResource(R.string.pay_remaining_after, Money.format(check.remaining)), style = MaterialTheme.typography.titleMedium, color = c.tertiary)
            else -> Text(stringResource(R.string.pay_settles), style = MaterialTheme.typography.titleMedium, color = c.primary)
        }
        is PayCheck.Invalid -> if (check.error != PayError.ReferenceRequired && (check.error == PayError.MethodRequired || amount > 0 || amountText.isNotEmpty())) Text(
            stringResource(when (check.error) { PayError.MethodRequired -> R.string.pay_err_method; PayError.Overpay -> R.string.pay_err_overpay; PayError.ReferenceRequired -> R.string.pay_err_reference; PayError.AmountRequired -> R.string.pay_err_amount }),
            style = MaterialTheme.typography.bodyMedium, color = c.error,
        )
    }

    if (splitting) BusyButton(
        text = stringResource(R.string.pay_confirm) + if (split.ready) " " + Money.format(split.given) else "",
        onClick = { if (split.ready) onPaySplit(split.parts.map { PayPart(it.method, it.amount, if (it.needsRef) it.reference.trim() else null) }) },
        enabled = split.ready, busy = busy, modifier = Modifier.fillMaxWidth(),
    ) else BusyButton(
        text = stringResource(R.string.pay_confirm) + if (check is PayCheck.Valid) " " + Money.format(check.amount) else "",
        onClick = { if (check is PayCheck.Valid && method != null) onPay(method, check.amount, if (needsRef) reference.ifBlank { null } else null) },
        enabled = check is PayCheck.Valid, busy = busy, modifier = Modifier.fillMaxWidth(),
    )
    TextButton(onClick = onDismiss, modifier = Modifier.fillMaxWidth().heightIn(min = TouchTarget)) { Text(stringResource(R.string.action_close)) }

    if (discountDialog) DiscountDialog(
        subtotal = order.subtotal, currentDiscount = order.discount, currentReason = order.discountReason,
        onApply = { amount, reason -> discountDialog = false; onDiscount(amount, reason) }, onDismiss = { discountDialog = false },
    )
}

private val TextsSaver = listSaver<SnapshotStateMap<String, String>, String>(
    save = { m -> m.flatMap { listOf(it.key, it.value) } }, restore = { l -> mutableStateMapOf<String, String>().apply { l.chunked(2).forEach { put(it[0], it[1]) } } },
)

/** An amount for each way of paying. "Rest" fills in what the others leave open. */
@Composable
private fun SplitRows(business: Business, rows: List<SplitRow>, balance: Long, onAmount: (PaymentMethod, String) -> Unit, onReference: (PaymentMethod, String) -> Unit) {
    rows.forEach { r ->
        val name = business.methodLabel(r.method) { stringResource(it) }
        val rest = balance - rows.filter { it !== r }.sumOf { it.amount }
        Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = if (r.amount > 0) r.amount.toString() else "", onValueChange = { onAmount(r.method, PayMath.digits(it)) }, singleLine = true,
                    label = { Text(name) }, placeholder = { Text("0") }, modifier = Modifier.weight(1f), isError = !r.on,
                    supportingText = if (r.on) null else { { Text(stringResource(R.string.pay_err_split_off)) } },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number, imeAction = ImeAction.Next),
                )
                FilledTonalButton(onClick = { onAmount(r.method, rest.toString()) }, enabled = r.on && rest > 0 && rest != r.amount, modifier = Modifier.heightIn(min = TouchTarget)) { Text(stringResource(R.string.pay_rest)) }
            }
            if (r.needsRef && r.amount > 0) OutlinedTextField(
                value = r.reference, onValueChange = { onReference(r.method, it.take(60)) }, singleLine = true, isError = r.reference.isBlank(),
                label = { Text("$name: " + stringResource(R.string.pay_reference)) }, modifier = Modifier.fillMaxWidth(),
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Characters, imeAction = ImeAction.Next),
            )
        }
    }
}

@Composable
private fun Keypad(onDigits: (String) -> Unit, onBackspace: () -> Unit) {
    val rows = listOf(listOf("1", "2", "3"), listOf("4", "5", "6"), listOf("7", "8", "9"), listOf("00", "0", "⌫"))
    Column(Modifier.widthIn(max = 420.dp).fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        rows.forEach { row ->
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                row.forEach { key ->
                    val label = if (key == "⌫") stringResource(R.string.pin_delete) else key
                    FilledTonalButton(
                        onClick = { if (key == "⌫") onBackspace() else onDigits(key) },
                        modifier = Modifier.weight(1f).heightIn(min = 56.dp).semantics { contentDescription = label },
                        shape = MaterialTheme.shapes.medium,
                    ) { Box { Text(key, style = MaterialTheme.typography.titleLarge, textAlign = TextAlign.Center) } }
                }
            }
        }
    }
}

@Composable
private fun ColumnScope.PaidBody(business: Business, order: Order, tableName: String?, staffName: String?, onDone: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(stringResource(R.string.pay_success_title), style = MaterialTheme.typography.headlineSmall, color = c.primary)
        DiscountRows(order)
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(stringResource(R.string.total), style = MaterialTheme.typography.titleMedium)
            Text(Money.format(order.total), style = MaterialTheme.typography.titleMedium)
        }
        if (order.change > 0) Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(stringResource(R.string.receipt_change), style = MaterialTheme.typography.headlineSmall, color = c.primary)
            Text(Money.format(order.change), style = MaterialTheme.typography.headlineSmall, color = c.primary)
        }
        ReceiptCard(business, order, tableName, staffName)
    }
    BusyButton(stringResource(R.string.action_done), onClick = onDone, modifier = Modifier.fillMaxWidth())
}
