package com.delve.pos.ui.shift

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.delve.pos.R
import com.delve.pos.data.OutboxStatus
import com.delve.pos.data.PosRepository
import com.delve.pos.data.api.ApiResult
import com.delve.pos.domain.Business
import com.delve.pos.domain.CloseShift
import com.delve.pos.domain.CountSheet
import com.delve.pos.domain.Eat
import com.delve.pos.domain.Money
import com.delve.pos.domain.OrderStatus
import com.delve.pos.domain.OrderType
import com.delve.pos.domain.PaymentMethod
import com.delve.pos.domain.ShiftBill
import com.delve.pos.domain.ShiftClose
import com.delve.pos.domain.ShiftStatus
import com.delve.pos.domain.ShiftView
import com.delve.pos.ui.common.AmountRow
import com.delve.pos.ui.common.BigAmount
import com.delve.pos.ui.common.BusyButton
import com.delve.pos.ui.common.ConfirmDialog
import com.delve.pos.ui.common.Field
import com.delve.pos.ui.common.PosCard
import com.delve.pos.ui.common.SecondaryButton
import com.delve.pos.ui.common.StatusDot
import com.delve.pos.ui.common.TextPromptDialog
import com.delve.pos.ui.counter.CounterViewModel
import com.delve.pos.ui.counter.DaySummaryText
import com.delve.pos.ui.counter.methodLabel
import com.delve.pos.ui.theme.accentFill
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.util.UUID

// Closing a shift (SPEC section 15). The waiter finishes every table and sends the sales to the cashier; the cashier confirms the waiters,
// counts the money beside what the system says, and closes. Online only: the server adds up what every device took. Same as the web till (pos/shift.tsx).

/** What the server said last, and what went wrong since. */
internal class Fresh<T>(val data: T?, val error: Int?, val reload: () -> Unit)

internal fun shiftErrorRes(r: ApiResult<*>): Int = when (r) {
    is ApiResult.NetworkError -> R.string.needs_internet
    is ApiResult.Failure -> when (r.code) {
        "suspended" -> R.string.access_paused
        "changed" -> R.string.shift_err_changed
        "bills_open" -> R.string.shift_err_bills_open
        "waiters_waiting" -> R.string.shift_err_waiters_waiting
        "already_answered" -> R.string.shift_err_already_answered
        else -> R.string.shift_err_generic
    }
    is ApiResult.Ok -> R.string.shift_err_generic
}

/** Figures from the server for [key], asked again whenever something changes at the till. */
@Composable
internal fun <T> rememberFresh(repo: PosRepository, key: String, ask: suspend () -> ApiResult<T>): Fresh<T> {
    val connection by repo.connection.collectAsStateWithLifecycle()
    val outbox by repo.outbox.collectAsStateWithLifecycle(initialValue = OutboxStatus(0, 0, null))
    val waiting by repo.shiftsWaiting.collectAsStateWithLifecycle(initialValue = emptyList())
    val open by repo.ordersOpen.collectAsStateWithLifecycle(initialValue = emptyList())
    val billing by repo.ordersBilling.collectAsStateWithLifecycle(initialValue = emptyList())
    val today by repo.ordersToday.collectAsStateWithLifecycle(initialValue = emptyList())
    var turn by remember { mutableIntStateOf(0) }
    var data by remember(key) { mutableStateOf<T?>(null) }
    var error by remember(key) { mutableStateOf<Int?>(null) }
    LaunchedEffect(key, turn, connection, outbox, waiting, open, billing, today) {
        delay(150) // several changes at once are one question
        when (val r = ask()) { is ApiResult.Ok -> { data = r.value; error = null }; else -> error = shiftErrorRes(r) }
    }
    return Fresh(data, error) { turn++ }
}

@Composable
internal fun Page(width: Int, content: @Composable ColumnScope.() -> Unit) = Box(Modifier.fillMaxSize().imePadding(), contentAlignment = Alignment.TopCenter) {
    Column(Modifier.verticalScroll(rememberScrollState()).widthIn(max = width.dp).fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(14.dp), content = content)
}

@Composable
internal fun <T> Loaded(f: Fresh<T>, content: @Composable (T) -> Unit) {
    f.error?.let {
        Problem(stringResource(it))
        SecondaryButton(stringResource(R.string.action_try_again), f.reload)
    }
    if (f.data != null) content(f.data) else if (f.error == null) Box(Modifier.fillMaxWidth().padding(40.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
}

@Composable
internal fun Problem(text: String) = Text(
    text, Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.errorContainer, MaterialTheme.shapes.small).padding(14.dp), color = MaterialTheme.colorScheme.onErrorContainer,
)

@Composable
private fun Warning(text: String) = Text(
    text, Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.tertiaryContainer, MaterialTheme.shapes.small).padding(14.dp), color = MaterialTheme.colorScheme.onTertiaryContainer,
)

@Composable
internal fun methodName(b: Business, id: String): String = b.methodLabel(PaymentMethod(id)) { stringResource(it) }

/** What was counted against what was expected, in words as well as colour. */
@Composable
internal fun Difference(n: Long, before: String = "") {
    val c = MaterialTheme.colorScheme
    val color = if (n < 0) c.error else if (n > 0) c.tertiary else c.accentFill
    val text = if (n == 0L) stringResource(R.string.shift_exact) else stringResource(if (n < 0) R.string.shift_short else R.string.shift_over, Money.format(Math.abs(n)))
    StatusDot(before + text, color, color = if (n == 0L) c.onSurfaceVariant else color)
}

/** A closed count: each method that did not agree, or that all did. */
@Composable
internal fun Differences(b: Business, off: Map<String, Long>) = Column {
    if (off.isEmpty()) Difference(0) else off.forEach { (m, n) -> Difference(n, "${methodName(b, m)}: ") }
}

@Composable
private fun Methods(b: Business, by: Map<String, Long>) = Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
    by.filterValues { it != 0L }.forEach { (m, n) -> AmountRow(methodName(b, m), n, MaterialTheme.typography.bodyLarge) }
}

@Composable
private fun SumRow(sales: Int, total: Long) = Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
    Text(pluralStringResource(R.plurals.bills_n, sales, sales), style = MaterialTheme.typography.bodyLarge)
    BigAmount(total, MaterialTheme.typography.headlineLarge)
}

private fun stamp(at: Long) = "${DaySummaryText.eatDate(at)} ${Eat.clock(at)}"

@Composable
private fun sinceText(since: Long?) = if (since == null) stringResource(R.string.shift_nothing) else stringResource(R.string.shift_since, stamp(since))

/** After closing: the next person needs this device. */
@Composable
private fun ClosedCard(repo: PosRepository, content: @Composable ColumnScope.() -> Unit) {
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    PosCard(Modifier.fillMaxWidth(), padding = 20.dp, arrangement = Arrangement.spacedBy(14.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Filled.Check, null, tint = MaterialTheme.colorScheme.primary)
            Column {
                Text(stringResource(R.string.shift_closed), style = MaterialTheme.typography.titleLarge)
                Text(stringResource(R.string.shift_closed_text), color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
        content()
        BusyButton(stringResource(R.string.action_logout), { busy = true; scope.launch { repo.logout() } }, Modifier.fillMaxWidth(), busy = busy)
    }
}

/** Work that is only on this device would be missing from the figures. */
@Composable
private fun unsent(repo: PosRepository): Boolean {
    val outbox by repo.outbox.collectAsStateWithLifecycle(initialValue = OutboxStatus(1, 0, null))
    return outbox.pending > 0 || outbox.failed > 0
}

// ---- waiter ----

@Composable
fun WaiterShiftScreen(repo: PosRepository, onBack: () -> Unit, onOrder: (ShiftBill, String?) -> Unit) {
    val business by repo.business.collectAsStateWithLifecycle(initialValue = null)
    val biz = business ?: return
    val f = rememberFresh(repo, "shift") { repo.shift() }
    BackHandler(onBack = onBack)
    Page(560) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, stringResource(R.string.back_to_tables)) }
            Text(stringResource(R.string.tab_shift), style = MaterialTheme.typography.headlineMedium)
        }
        Loaded(f) { WaiterForm(repo, biz, it, f.reload, onOrder) }
    }
}

@Composable
private fun WaiterForm(repo: PosRepository, biz: Business, d: ShiftView, reload: () -> Unit, onOrder: (ShiftBill, String?) -> Unit) {
    val scope = rememberCoroutineScope()
    val c = MaterialTheme.colorScheme
    val t = MaterialTheme.typography
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<Int?>(null) }
    val here by repo.tableStates.collectAsStateWithLifecycle(initialValue = emptyList())
    val last = d.last
    val waiting = last?.status == ShiftStatus.Waiting
    val unsent = unsent(repo)
    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        if (last != null && waiting) PosCard(Modifier.fillMaxWidth(), padding = 20.dp, arrangement = Arrangement.spacedBy(12.dp)) {
            StatusDot(stringResource(R.string.shift_waiting), c.tertiary, color = c.tertiary)
            SumRow(last.sales, last.total); Methods(biz, last.byMethod)
        }
        if (last?.status == ShiftStatus.Returned) Problem(listOfNotNull(stringResource(R.string.shift_returned, last.byName.orEmpty()), last.reply).joinToString(" "))
        if (last?.status == ShiftStatus.Confirmed && d.sales == 0 && d.open.isEmpty()) ClosedCard(repo) {
            Text(stringResource(R.string.shift_confirmed, last.byName.orEmpty(), Eat.clock(last.byAt ?: last.at)) + " " + pluralStringResource(R.plurals.bills_n, last.sales, last.sales) + ", " + Money.format(last.total) + ".")
        }
        if (d.open.isNotEmpty()) PosCard(Modifier.fillMaxWidth(), padding = 20.dp) {
            Text(stringResource(R.string.shift_open_title), style = t.titleLarge, color = c.tertiary)
            Text(stringResource(R.string.shift_open_hint), style = t.bodyMedium, color = c.onSurfaceVariant)
            d.open.forEach { o ->
                val title = when (o.type) { OrderType.DineIn -> stringResource(R.string.table_title, o.tableName ?: "?"); OrderType.Takeaway -> stringResource(R.string.takeaway); OrderType.Counter -> stringResource(R.string.counter_sale) }
                Row(
                    Modifier.fillMaxWidth().clickable { onOrder(o, here.firstOrNull { s -> s.orders.any { it.id == o.id } }?.table?.id) }.heightIn(min = 60.dp).padding(vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Column(Modifier.weight(1f)) {
                        Text(title, style = t.titleMedium)
                        Text(stringResource(R.string.order_short, o.number.toString()) + " · " + stringResource(if (o.status == OrderStatus.Billing) R.string.table_billing else R.string.status_open), style = t.bodyMedium, color = c.onSurfaceVariant)
                    }
                    Text(Money.format(o.total), style = t.titleMedium)
                    Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null, tint = c.onSurfaceVariant)
                }
            }
        }
        if (d.sales > 0 || d.open.isNotEmpty() || last == null) PosCard(Modifier.fillMaxWidth(), padding = 20.dp, arrangement = Arrangement.spacedBy(12.dp)) {
            Column {
                Text(stringResource(R.string.shift_my_sales), style = t.titleLarge)
                Text(sinceText(d.since), style = t.bodyMedium, color = c.onSurfaceVariant)
            }
            if (d.sales > 0) { SumRow(d.sales, d.total); Methods(biz, d.byMethod) }
            Text(stringResource(R.string.shift_waiter_hint), style = t.bodyMedium, color = c.onSurfaceVariant)
            if (unsent) Warning(stringResource(R.string.shift_unsent))
            error?.let { Problem(stringResource(it)) }
            BusyButton(
                stringResource(R.string.action_shift_send),
                onClick = {
                    busy = true; error = null
                    scope.launch {
                        val r = repo.closeShift(CloseShift(UUID.randomUUID().toString(), d.byMethod, 0, emptyMap(), 0, null))
                        if (r !is ApiResult.Ok) error = shiftErrorRes(r)
                        busy = false; reload()
                    }
                },
                modifier = Modifier.fillMaxWidth(), enabled = d.sales > 0 && d.open.isEmpty() && !unsent && !waiting, busy = busy,
            )
        }
    }
}

// ---- cashier ----

@Composable
fun CashierShiftScreen(repo: PosRepository, biz: Business, vm: CounterViewModel) {
    val f = rememberFresh(repo, "shift") { repo.shift() }
    var done by remember { mutableStateOf<ShiftClose?>(null) }
    val finish = { c: ShiftClose -> done = c; vm.newCount() }
    Page(680) {
        Text(stringResource(R.string.tab_shift), style = MaterialTheme.typography.headlineMedium)
        val closed = done
        if (closed != null) ClosedCard(repo) {
            SumRow(closed.sales, closed.total)
            Differences(biz, closed.off)
            Methods(biz, closed.byMethod)
            AmountRow(stringResource(R.string.shift_take_out), (closed.counted[PaymentMethod.Cash.id] ?: 0) - closed.left, MaterialTheme.typography.titleMedium, MaterialTheme.colorScheme.onSurface)
        } else Loaded(f) { d ->
            // The answer was lost, but the closing had arrived.
            LaunchedEffect(d) { d.last?.takeIf { it.id == vm.count.value.id }?.let(finish) }
            Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
                if (d.waiting.isNotEmpty()) Waiters(repo, biz, d.waiting, f.reload)
                Count(repo, biz, d, vm, f.reload, finish)
            }
        }
    }
}

@Composable
private fun Waiters(repo: PosRepository, biz: Business, list: List<ShiftClose>, reload: () -> Unit) {
    val scope = rememberCoroutineScope()
    val t = MaterialTheme.typography
    val quiet = MaterialTheme.colorScheme.onSurfaceVariant
    var busy by remember { mutableStateOf<String?>(null) }
    var back by remember { mutableStateOf<ShiftClose?>(null) }
    var error by remember { mutableStateOf<Int?>(null) }
    fun answer(c: ShiftClose, confirm: Boolean, reason: String? = null) {
        busy = c.id; error = null
        scope.launch { val r = repo.answerShift(c.id, confirm, reason); if (r !is ApiResult.Ok) error = shiftErrorRes(r); busy = null; reload() }
    }
    PosCard(Modifier.fillMaxWidth(), padding = 20.dp, arrangement = Arrangement.spacedBy(12.dp)) {
        Column {
            Text(stringResource(R.string.shift_waiters), style = t.titleLarge)
            Text(stringResource(R.string.shift_waiters_hint), style = t.bodyMedium, color = quiet)
        }
        error?.let { Problem(stringResource(it)) }
        list.forEachIndexed { i, c ->
            if (i > 0) HorizontalDivider()
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Column(Modifier.weight(1f)) {
                    Text(c.staffName, style = t.titleLarge)
                    Text(pluralStringResource(R.plurals.bills_n, c.sales, c.sales) + " · " + listOfNotNull(c.since, c.at).joinToString(" – ") { Eat.clock(it) }, style = t.bodyMedium, color = quiet)
                }
                BigAmount(c.total, t.headlineMedium)
            }
            Methods(biz, c.byMethod)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                SecondaryButton(stringResource(R.string.action_shift_return), { back = c }, Modifier.weight(1f).heightIn(min = 54.dp), enabled = busy == null)
                BusyButton(stringResource(R.string.action_shift_confirm), { answer(c, true) }, Modifier.weight(1f), busy = busy == c.id, enabled = busy == null || busy == c.id)
            }
        }
    }
    back?.let { c ->
        TextPromptDialog(
            title = "${stringResource(R.string.action_shift_return)}: ${c.staffName}", label = stringResource(R.string.shift_return_reason), initial = "",
            confirmLabel = stringResource(R.string.action_shift_return), required = true, onConfirm = { back = null; answer(c, false, it) }, onDismiss = { back = null },
        )
    }
}

@Composable
private fun Amount(value: String, label: String, onChange: (String) -> Unit, modifier: Modifier = Modifier, isError: Boolean = false, note: String? = null) = Field(
    value, { s -> onChange(s.filter(Char::isDigit).trimStart('0').ifEmpty { if (s.any(Char::isDigit)) "0" else "" }.take(10)) }, label, modifier,
    isError = isError, note = note, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
)

@Composable
private fun Count(repo: PosRepository, biz: Business, d: ShiftView, vm: CounterViewModel, reload: () -> Unit, onDone: (ShiftClose) -> Unit) {
    val scope = rememberCoroutineScope()
    val c = MaterialTheme.colorScheme
    val t = MaterialTheme.typography
    val form by vm.count.collectAsStateWithLifecycle()
    val sheet = CountSheet(d, form)
    val unsent = unsent(repo)
    var busy by remember { mutableStateOf(false) }
    var sure by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<Int?>(null) }
    PosCard(Modifier.fillMaxWidth(), padding = 20.dp, arrangement = Arrangement.spacedBy(14.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Column(Modifier.weight(1f)) {
                Text(stringResource(R.string.shift_count_title), style = t.titleLarge)
                Text(sinceText(d.since), style = t.bodyMedium, color = c.onSurfaceVariant)
            }
            BigAmount(d.total, t.headlineMedium)
        }
        Amount(form.float ?: d.float.toString(), stringResource(R.string.shift_float), { vm.setCount(form.copy(float = it)) }, Modifier.fillMaxWidth())
        HorizontalDivider()
        Text(stringResource(R.string.shift_count_hint), style = t.bodyMedium, color = c.onSurfaceVariant)
        sheet.lines.forEach { l ->
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Column(Modifier.weight(1f)) {
                        Text(methodName(biz, l.method.id), style = t.titleMedium)
                        Text("${stringResource(R.string.shift_system)}: ${Money.format(l.expected)}", style = t.bodyLarge)
                        l.difference?.let { Difference(it) }
                    }
                    Amount(l.text, stringResource(R.string.shift_counted), { vm.setCount(form.copy(counted = form.counted + (l.method.id to it))) }, Modifier.width(172.dp))
                }
                if (l.method.isCash && sheet.float > 0) Text(stringResource(R.string.shift_with_float, Money.format(sheet.float), Money.format(l.expected - sheet.float)), style = t.bodyMedium, color = c.onSurfaceVariant)
            }
            HorizontalDivider()
        }
        if (sheet.complete && !sheet.sumHides) Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Text(stringResource(R.string.total), style = t.titleMedium); Difference(sheet.difference)
        }
        Amount(form.left, stringResource(R.string.shift_left), { vm.setCount(form.copy(left = it)) }, Modifier.fillMaxWidth(), isError = sheet.leftTooMuch, note = if (sheet.leftTooMuch) stringResource(R.string.shift_left_error) else null)
        if (sheet.complete && !sheet.leftTooMuch) AmountRow(stringResource(R.string.shift_take_out), sheet.cash - sheet.left, t.bodyLarge)
        Field(form.note, { vm.setCount(form.copy(note = it.take(300))) }, stringResource(R.string.shift_note), Modifier.fillMaxWidth(), singleLine = false)
        if (d.waiting.isNotEmpty()) Warning(stringResource(R.string.shift_err_waiters_waiting))
        if (unsent) Warning(stringResource(R.string.shift_unsent))
        error?.let { Problem(stringResource(it)) }
        BusyButton(stringResource(R.string.action_shift_close), { sure = true }, Modifier.fillMaxWidth(), enabled = sheet.complete && !sheet.leftTooMuch && !unsent && d.waiting.isEmpty(), busy = busy)
    }
    if (sure) ConfirmDialog(
        stringResource(R.string.action_shift_close), stringResource(R.string.shift_close_text), stringResource(R.string.action_shift_close), onDismiss = { sure = false },
        onConfirm = {
            sure = false; busy = true; error = null
            scope.launch {
                when (val r = repo.closeShift(sheet.request())) { is ApiResult.Ok -> onDone(r.value); else -> { error = shiftErrorRes(r); reload() } }
                busy = false
            }
        },
    )
}
