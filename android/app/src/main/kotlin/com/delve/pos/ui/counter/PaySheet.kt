package com.delve.pos.ui.counter

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshots.SnapshotStateMap
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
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
import com.delve.pos.ui.common.AmountRow
import com.delve.pos.ui.common.BigAmount
import com.delve.pos.ui.common.BusyButton
import com.delve.pos.ui.common.ChoiceChip
import com.delve.pos.ui.common.DiscountRows
import com.delve.pos.ui.common.Field
import com.delve.pos.ui.common.Keypad
import com.delve.pos.ui.common.SecondaryButton
import com.delve.pos.ui.common.Tabs
import com.delve.pos.ui.common.TouchTarget
import com.delve.pos.ui.common.totals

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
        Column(Modifier.fillMaxWidth().imePadding().padding(horizontal = 16.dp).padding(bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (order.status == OrderStatus.Paid) PaidBody(business, order, tableName, staffName, onDone = onDismiss)
            else PayBody(business, order, title, busy, onPay, onPaySplit, onDismiss, canDiscount, onDiscount, onAddItem)
        }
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

    Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        // The actions go below a title that leaves them no room.
        FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, itemVerticalAlignment = Alignment.CenterVertically) {
            Column {
                Text(title, style = MaterialTheme.typography.headlineSmall)
                if (order.number > 0) Text(stringResource(R.string.order_short, order.number.toString()), style = MaterialTheme.typography.bodyMedium, color = c.onSurfaceVariant)
            }
            Row {
                // Discount only until the first payment is taken (SPEC section 5).
                if (canDiscount && order.payments.isEmpty() && order.subtotal > 0) TextButton(onClick = { discountDialog = true }, enabled = !busy, modifier = Modifier.heightIn(min = TouchTarget)) {
                    Text(stringResource(R.string.action_discount))
                }
                if (onAddItem != null && order.status != OrderStatus.Paid) TextButton(onClick = onAddItem, enabled = !busy, modifier = Modifier.heightIn(min = TouchTarget)) {
                    Text(stringResource(R.string.action_add_item))
                }
            }
        }
        DiscountRows(order.totals)
        Column {
            Text(stringResource(R.string.pay_balance_due), style = MaterialTheme.typography.bodyLarge, color = c.onSurfaceVariant)
            BigAmount(balance, MaterialTheme.typography.displayMedium)
        }
        if (order.paid > 0) Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            AmountRow(stringResource(R.string.pay_already_paid), order.paid, MaterialTheme.typography.titleSmall, c.onSurface)
            order.payments.forEach { AmountRow(business.methodLabel(it.method) { id -> stringResource(id) } + (it.reference?.let { r -> " ($r)" } ?: ""), it.amount) }
        }

        if (methods.size > 1) Tabs(listOf(stringResource(R.string.pay_one), stringResource(R.string.pay_split)), if (splitting) 1 else 0, { splitting = it == 1 })
        if (splitting) SplitRows(business, rows, balance, onAmount = { m, v -> splitAmounts[m.id] = v }, onReference = { m, v -> splitRefs[m.id] = v })
        else {
            Text(stringResource(R.string.pay_method), style = MaterialTheme.typography.titleSmall)
            MethodGrid(business, methods, method) { m -> methodId = m.id; if (!m.isCash && amount > balance) amountText = PayMath.defaultAmount(balance) }

            Column(Modifier.fillMaxWidth().background(c.surfaceContainerHighest, MaterialTheme.shapes.small).padding(horizontal = 16.dp, vertical = 8.dp)) {
                Text(stringResource(if (method?.isCash == true) R.string.pay_cash_received else R.string.pay_amount), style = MaterialTheme.typography.labelMedium, color = c.onSurfaceVariant)
                BigAmount(amount, MaterialTheme.typography.headlineMedium, color = if (check is PayCheck.Valid) c.onSurface else c.onSurfaceVariant)
            }
            if (needsRef) Field(
                reference, { reference = it.take(60) }, stringResource(R.string.pay_reference), Modifier.fillMaxWidth(),
                isError = reference.isBlank() && amount > 0, note = if (reference.isBlank()) stringResource(R.string.pay_reference_required) else null,
            )
            if (method?.isCash == true) FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                SecondaryButton(stringResource(R.string.pay_exact), { amountText = PayMath.defaultAmount(balance) })
                PayMath.QUICK_CASH.forEach { q -> SecondaryButton(Money.format(q).removePrefix("TZS "), { amountText = q.toString() }) }
            }
            Keypad(onKey = { amountText = PayMath.append(amountText, it) }, onBackspace = { amountText = PayMath.backspace(amountText) }, left = "00")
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

    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        SecondaryButton(stringResource(R.string.action_close), onDismiss, Modifier.heightIn(min = 54.dp))
        if (splitting) BusyButton(
            text = stringResource(R.string.pay_confirm) + if (split.ready) " " + Money.format(split.given) else "",
            onClick = { if (split.ready) onPaySplit(split.parts.map { PayPart(it.method, it.amount, if (it.needsRef) it.reference.trim() else null) }) },
            enabled = split.ready, busy = busy, modifier = Modifier.weight(1f),
        ) else BusyButton(
            text = stringResource(R.string.pay_confirm) + if (check is PayCheck.Valid) " " + Money.format(check.amount) else "",
            onClick = { if (check is PayCheck.Valid && method != null) onPay(method, check.amount, if (needsRef) reference.ifBlank { null } else null) },
            enabled = check is PayCheck.Valid, busy = busy, modifier = Modifier.weight(1f),
        )
    }

    if (discountDialog) DiscountDialog(
        subtotal = order.subtotal, currentDiscount = order.discount, currentReason = order.discountReason,
        onApply = { amount, reason -> discountDialog = false; onDiscount(amount, reason) }, onDismiss = { discountDialog = false },
    )
}

/** The ways to pay as big buttons, all the same size. */
@Composable
private fun MethodGrid(business: Business, methods: List<PaymentMethod>, chosen: PaymentMethod?, onPick: (PaymentMethod) -> Unit) {
    val columns = if (LocalConfiguration.current.screenWidthDp >= 600) 3 else 2
    Column(Modifier.selectableGroup(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        methods.chunked(columns).forEach { row ->
            Row(Modifier.height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                row.forEach { m -> ChoiceChip(business.methodLabel(m) { stringResource(it) }, m == chosen, { onPick(m) }, Modifier.weight(1f).heightIn(min = 54.dp).fillMaxHeight()) }
                repeat(columns - row.size) { Spacer(Modifier.weight(1f)) }
            }
        }
    }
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
            Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Field(
                    if (r.amount > 0) r.amount.toString() else "", { onAmount(r.method, PayMath.digits(it)) }, name, Modifier.weight(1f), placeholder = "0",
                    isError = !r.on, note = if (r.on) null else stringResource(R.string.pay_err_split_off),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number, imeAction = ImeAction.Next),
                )
                SecondaryButton(stringResource(R.string.pay_rest), { onAmount(r.method, rest.toString()) }, Modifier.heightIn(min = 56.dp), enabled = r.on && rest > 0 && rest != r.amount)
            }
            if (r.needsRef && r.amount > 0) Field(
                r.reference, { onReference(r.method, it.take(60)) }, "$name: " + stringResource(R.string.pay_reference), Modifier.fillMaxWidth(), isError = r.reference.isBlank(),
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Characters, imeAction = ImeAction.Next),
            )
        }
    }
}

@Composable
private fun ColumnScope.PaidBody(business: Business, order: Order, tableName: String?, staffName: String?, onDone: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(stringResource(R.string.pay_success_title), style = MaterialTheme.typography.headlineSmall, color = c.primary)
        DiscountRows(order.totals)
        AmountRow(stringResource(R.string.total), order.total, MaterialTheme.typography.titleMedium, c.onSurface)
        // What goes back to the customer is the one number that matters now.
        if (order.change > 0) Column {
            Text(stringResource(R.string.receipt_change), style = MaterialTheme.typography.bodyLarge, color = c.onSurfaceVariant)
            BigAmount(order.change, MaterialTheme.typography.displayMedium)
        }
        ReceiptCard(business, order, tableName, staffName)
    }
    BusyButton(stringResource(R.string.action_done), onClick = onDone, modifier = Modifier.fillMaxWidth())
}
