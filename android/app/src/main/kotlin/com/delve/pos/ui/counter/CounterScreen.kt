package com.delve.pos.ui.counter

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Share
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalResources
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.createSavedStateHandle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.delve.pos.R
import com.delve.pos.data.PosRepository
import com.delve.pos.domain.Business
import com.delve.pos.domain.Money
import com.delve.pos.domain.Order
import com.delve.pos.domain.OrderStatus
import com.delve.pos.domain.OrderType
import com.delve.pos.domain.Vertical
import com.delve.pos.domain.balance
import com.delve.pos.ui.common.BigAmount
import com.delve.pos.ui.common.BusyButton
import com.delve.pos.ui.common.Cart
import com.delve.pos.ui.common.ChoiceChip
import com.delve.pos.ui.common.CollectMessages
import com.delve.pos.ui.common.ComposerActions
import com.delve.pos.ui.common.EmptyState
import com.delve.pos.ui.common.PosCard
import com.delve.pos.ui.common.SaleComposer
import com.delve.pos.ui.common.SecondaryButton
import com.delve.pos.ui.common.StatusDot
import com.delve.pos.ui.common.elapsedText
import com.delve.pos.ui.common.rememberNowMs
import com.delve.pos.ui.shift.CashierShiftScreen
import com.delve.pos.ui.shift.ReportScreen
import com.delve.pos.ui.theme.LocalPalette
import com.delve.pos.ui.theme.accentFill

private enum class CounterTab { ToPay, NewSale, Today, Report, Shift }

/**
 * Counter: orders waiting for payment, quick sale (restaurant) / the whole sale screen (retail), today's sales with receipts, the day
 * report and closing the shift. The sections stand along the side on a tablet and under the thumb on a phone.
 * Phone: list OR detail. 720 dp+: list and detail side by side.
 */
@Composable
fun CounterScreen(repo: PosRepository) {
    // One per person, like the waiter's: the next cashier starts with an empty sale.
    val vm = viewModel(key = remember { "counter-${repo.session.value?.staff?.id}" }) { CounterViewModel(repo, createSavedStateHandle()) }
    val business by repo.business.collectAsStateWithLifecycle(initialValue = null)
    val session by repo.session.collectAsStateWithLifecycle()
    val billing by repo.ordersBilling.collectAsStateWithLifecycle(initialValue = emptyList())
    val open by repo.ordersOpen.collectAsStateWithLifecycle(initialValue = emptyList())
    val today by repo.ordersToday.collectAsStateWithLifecycle(initialValue = emptyList())
    val tables by repo.tables.collectAsStateWithLifecycle(initialValue = emptyList())
    val staff by repo.staff.collectAsStateWithLifecycle(initialValue = emptyList())
    val categories by repo.categories.collectAsStateWithLifecycle(initialValue = emptyList())
    val products by repo.products.collectAsStateWithLifecycle(initialValue = emptyList())
    val waiting by repo.shiftsWaiting.collectAsStateWithLifecycle(initialValue = emptyList())
    val detailId by vm.detailId.collectAsStateWithLifecycle()
    val payId by vm.payId.collectAsStateWithLifecycle()
    val cart by vm.cart.collectAsStateWithLifecycle()
    val saleType by vm.saleType.collectAsStateWithLifecycle()
    val busy by vm.runner.busy.collectAsStateWithLifecycle()
    val now by rememberNowMs()
    val snackbar = remember { SnackbarHostState() }
    CollectMessages(vm.runner, snackbar)

    val biz = business ?: run { Box(Modifier.fillMaxSize()) {}; return }
    val retail = biz.vertical == Vertical.Retail
    val tabs = (if (retail) listOf(CounterTab.NewSale, CounterTab.ToPay) else listOf(CounterTab.ToPay, CounterTab.NewSale)) + listOf(CounterTab.Today, CounterTab.Report, CounterTab.Shift)
    var tabIndex by rememberSaveable { mutableIntStateOf(0) }
    val tab = tabs[tabIndex.coerceIn(0, tabs.lastIndex)]

    val tableNames = remember(tables) { tables.associate { it.id to it.name } }
    val staffNames = remember(staff, session) { staff.associate { it.id to it.name } + listOfNotNull(session?.staff).associate { it.id to it.name } }
    val toPay = remember(billing, open) { ordersToPay(billing, open) }
    val orderLookup = remember(billing, open, today) { (billing + open + today).associateBy { it.id } }
    val role = session?.staff?.role
    // Pay and Discount share the same roles (cashier/manager/owner, SPEC section 5); the waiter module never gets here.
    val canPay = role?.canPay == true
    val summary = daySummary(today)

    BackHandler(enabled = detailId != null && (tab == CounterTab.ToPay || tab == CounterTab.Today)) { vm.closeDetail() }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background, contentWindowInsets = WindowInsets(0),
        snackbarHost = { SnackbarHost(snackbar) },
    ) { inner ->
        Sections(
            tabs, tab, badge = { when (it) { CounterTab.ToPay -> toPay.size; CounterTab.Shift -> waiting.size; else -> 0 } },
            onPick = { vm.closeDetail(); tabIndex = tabs.indexOf(it) }, modifier = Modifier.padding(inner),
        ) {
            BoxWithConstraints(Modifier.fillMaxSize()) {
                val wide = maxWidth >= 720.dp
                when (tab) {
                    CounterTab.Report -> ReportScreen(repo, biz)
                    CounterTab.Shift -> CashierShiftScreen(repo, biz, vm)
                    CounterTab.NewSale -> {
                        val productMap = remember(products) { products.associateBy { it.id } }
                        val lines = Cart.toUi(cart, productMap)
                        SaleComposer(
                            categories = categories, products = products, lines = lines, totals = Cart.totals(lines, biz.vatRatePercent),
                            vatRatePercent = biz.vatRatePercent, showPrepHint = !retail, canVoidSent = false, startOnCart = false,
                            actions = ComposerActions(vm::add, vm::setQty, vm::remove, vm::setNote, onCustom = vm::addCustom),
                            header = {
                                if (!retail) Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(bottom = 6.dp)) {
                                    ChoiceChip(stringResource(R.string.counter_sale), saleType == OrderType.Counter, { vm.setSaleType(OrderType.Counter) })
                                    ChoiceChip(stringResource(R.string.takeaway), saleType == OrderType.Takeaway, { vm.setSaleType(OrderType.Takeaway) })
                                }
                            },
                            footer = {
                                BusyButton(
                                    text = stringResource(R.string.action_charge, Money.format(Cart.totals(lines, biz.vatRatePercent).total)),
                                    onClick = { vm.charge(retail) }, enabled = lines.isNotEmpty(), busy = busy, modifier = Modifier.fillMaxWidth(),
                                )
                            },
                        )
                    }
                    CounterTab.ToPay, CounterTab.Today -> {
                        val list = if (tab == CounterTab.ToPay) toPay else today
                        val detail = detailId?.let { orderLookup[it] }
                        val emptyText = if (tab == CounterTab.ToPay) R.string.counter_nothing_to_pay else R.string.counter_nothing_today
                        val listPane: @Composable (Modifier) -> Unit = { m ->
                            Column(m) {
                                if (tab == CounterTab.ToPay) ListHeader(stringResource(R.string.tab_to_pay), toPay.sumOf { it.balance })
                                else ListHeader(pluralStringResource(R.plurals.summary_today, summary.count, summary.count), summary.total)
                                if (tab == CounterTab.Today) ShareSummaryButton(biz, today, Modifier.padding(horizontal = 16.dp))
                                OrderList(biz, list, grouped = tab == CounterTab.ToPay, tableNames, staffNames, now, selectedId = if (wide) detailId else null, emptyText = emptyText, onClick = { vm.openDetail(it.id) }, modifier = Modifier.weight(1f).fillMaxWidth())
                            }
                        }
                        val detailPane: @Composable (Modifier) -> Unit = { m ->
                            if (detail == null) Box(m, contentAlignment = Alignment.Center) { Text(stringResource(R.string.counter_select_order), color = MaterialTheme.colorScheme.onSurfaceVariant) }
                            else OrderDetail(
                                business = biz, order = detail, tableName = detail.tableId?.let(tableNames::get), staffName = staffNames[detail.staffId] ?: detail.staffName,
                                canVoid = role?.isManagerOrOwner == true, canPay = canPay, busy = busy,
                                onBack = if (wide) null else vm::closeDetail, onPay = { vm.openPay(detail.id) }, onAddItem = { vm.openAdd(detail.id, backToPay = false) },
                                onVoidOrder = { reason -> vm.voidOrder(detail.id, reason) }, onVoidItem = { itemId -> vm.voidItem(detail.id, itemId) },
                                modifier = m,
                                canDiscount = canPay, onDiscount = { amount, reason -> vm.setDiscount(detail.id, amount, reason) },
                            )
                        }
                        if (wide) Row(Modifier.fillMaxSize()) { listPane(Modifier.weight(0.8f).fillMaxSize()); detailPane(Modifier.weight(1.2f).fillMaxSize()) }
                        else if (detail != null) detailPane(Modifier.fillMaxSize()) else listPane(Modifier.fillMaxSize())
                    }
                }
            }
        }
    }

    // Pay sheet: also the receipt view right after the order becomes paid.
    val payOrder = payId?.let { orderLookup[it] }
    if (payId != null && payOrder != null) {
        PaySheet(
            business = biz, order = payOrder, title = orderTitle(payOrder, payOrder.tableId?.let(tableNames::get)), tableName = payOrder.tableId?.let(tableNames::get),
            staffName = staffNames[payOrder.staffId] ?: payOrder.staffName, busy = busy,
            onPay = { m, amount, ref -> vm.pay(payOrder.id, m, amount, ref) },
            onPaySplit = { parts -> vm.paySplit(payOrder.id, parts) },
            onDismiss = { vm.closePay(); if (payOrder.status == OrderStatus.Paid) vm.closeDetail() },
            canDiscount = canPay, onDiscount = { amount, reason -> vm.setDiscount(payOrder.id, amount, reason) },
            onAddItem = { vm.openAdd(payOrder.id, backToPay = true) },
        )
    }

    // Add item: its own sheet; from the pay sheet the pay sheet comes back when it closes.
    val addId by vm.addId.collectAsStateWithLifecycle()
    val addOrder = addId?.let { orderLookup[it] }
    // Another device may settle the order while the picker is open: then the picker closes instead of refusing every tap.
    LaunchedEffect(addOrder?.status) { if (addOrder?.status?.isClosed == true) vm.closeAdd() }
    if (addId != null && addOrder != null && !addOrder.status.isClosed) AddItemSheet(
        categories = categories, products = products,
        onAdd = { vm.addAndSend(addOrder.id, it.id) }, onCustom = { n, p -> vm.addCustomAndSend(addOrder.id, n, p) }, onDone = vm::closeAdd,
    )
}

/** Today tab: shares the plain-text day summary (SPEC section 9) through the same share sheet as a receipt. Built on tap, from local data. */
@Composable
private fun ShareSummaryButton(business: Business, today: List<Order>, modifier: Modifier = Modifier) {
    val ctx = LocalContext.current
    val res = LocalResources.current
    SecondaryButton(
        stringResource(R.string.action_share_summary), modifier = modifier.fillMaxWidth(), icon = Icons.Filled.Share,
        onClick = {
            val s = SummaryStrings(
                heading = res.getString(R.string.summary_heading), date = res.getString(R.string.summary_date), paidOrders = res.getString(R.string.summary_paid_orders),
                gross = res.getString(R.string.summary_gross), vat = { rate -> res.getString(R.string.vat_incl, rate) }, discounts = res.getString(R.string.summary_discounts),
                byMethod = res.getString(R.string.summary_by_method), generated = res.getString(R.string.summary_generated), method = { m -> business.methodLabel(m) { res.getString(it) } },
            )
            shareText(ctx, DaySummaryText.build(business, today, System.currentTimeMillis(), s), res.getString(R.string.summary_share_subject, business.name))
        },
    )
}

private fun CounterTab.labelRes() = when (this) {
    CounterTab.ToPay -> R.string.tab_to_pay; CounterTab.NewSale -> R.string.tab_new_sale; CounterTab.Today -> R.string.tab_today
    CounterTab.Report -> R.string.tab_report; CounterTab.Shift -> R.string.tab_shift
}
private fun CounterTab.iconRes() = when (this) {
    CounterTab.ToPay -> R.drawable.ic_pay; CounterTab.NewSale -> R.drawable.ic_cart; CounterTab.Today -> R.drawable.ic_today
    CounterTab.Report -> R.drawable.ic_report; CounterTab.Shift -> R.drawable.ic_lock
}

/** The cashier's sections in the dark teal of the side menu, beside or below [content]. */
@Composable
private fun Sections(tabs: List<CounterTab>, selected: CounterTab, badge: (CounterTab) -> Int, onPick: (CounterTab) -> Unit, modifier: Modifier, content: @Composable () -> Unit) {
    val nav = LocalPalette.current.nav
    BoxWithConstraints(modifier.fillMaxSize()) {
        if (maxWidth >= 600.dp) Row(Modifier.fillMaxSize()) {
            Column(Modifier.width(104.dp).fillMaxHeight().background(nav).verticalScroll(rememberScrollState()).selectableGroup().padding(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                tabs.forEach { t -> Section(t, t == selected, badge(t), Modifier.fillMaxWidth().heightIn(min = 72.dp)) { onPick(t) } }
            }
            Box(Modifier.weight(1f)) { content() }
        } else Column(Modifier.fillMaxSize()) {
            Box(Modifier.weight(1f)) { content() }
            Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min).background(nav).selectableGroup().padding(6.dp), horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                tabs.forEach { t -> Section(t, t == selected, badge(t), Modifier.weight(1f).fillMaxHeight().heightIn(min = 56.dp)) { onPick(t) } }
            }
        }
    }
}

@Composable
private fun Section(tab: CounterTab, selected: Boolean, badge: Int, modifier: Modifier, onClick: () -> Unit) {
    val ink = if (selected) Color.White else Color(0xFFC4DAD5)
    Surface(selected = selected, onClick = onClick, modifier = modifier, shape = MaterialTheme.shapes.small, color = if (selected) Color.White.copy(alpha = 0.15f) else Color.Transparent, contentColor = ink) {
        Column(Modifier.padding(vertical = 6.dp), verticalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterVertically), horizontalAlignment = Alignment.CenterHorizontally) {
            BadgedBox(badge = { if (badge > 0) Badge(containerColor = Color.White, contentColor = Color(0xFF003B33)) { Text(badge.toString(), style = MaterialTheme.typography.labelSmall) } }) {
                Icon(painterResource(tab.iconRes()), null, Modifier.size(24.dp))
            }
            Text(stringResource(tab.labelRes()), style = MaterialTheme.typography.labelSmall, fontWeight = if (selected) FontWeight.SemiBold else null, textAlign = TextAlign.Center)
        }
    }
}

@Composable
private fun ListHeader(title: String, amount: Long) {
    Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(title, Modifier.weight(1f), style = MaterialTheme.typography.headlineSmall)
        BigAmount(amount, MaterialTheme.typography.headlineSmall)
    }
}

@Composable
fun orderTitle(o: Order, tableName: String?): String = when (o.type) {
    OrderType.DineIn -> stringResource(R.string.table_title, tableName ?: "?")
    OrderType.Takeaway -> stringResource(R.string.takeaway)
    OrderType.Counter -> stringResource(R.string.counter_sale)
}

@Composable
private fun OrderList(
    business: Business, list: List<Order>, grouped: Boolean, tableNames: Map<String, String>, staffNames: Map<String, String>, now: Long, selectedId: String?,
    emptyText: Int, onClick: (Order) -> Unit, modifier: Modifier,
) {
    if (list.isEmpty()) { Box(modifier) { EmptyState(stringResource(emptyText)) }; return }
    LazyColumn(modifier, contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        // Who asked for the bill comes first.
        val groups = if (grouped) listOf(OrderStatus.Billing to R.string.group_billing, OrderStatus.Open to R.string.group_open).map { (s, title) -> title to list.filter { it.status == s } } else listOf(null to list)
        groups.filter { it.second.isNotEmpty() }.forEach { (title, orders) ->
            if (title != null) item(key = "g-$title") { Text("${stringResource(title)}  ${orders.size}", Modifier.padding(top = 4.dp), style = MaterialTheme.typography.titleSmall) }
            items(orders, key = { it.id }) { o -> OrderRow(business, o, tableNames, staffNames[o.staffId] ?: o.staffName, now, o.id == selectedId) { onClick(o) } }
        }
    }
}

@Composable
private fun OrderRow(business: Business, o: Order, tableNames: Map<String, String>, waiter: String?, now: Long, selected: Boolean, onClick: () -> Unit) {
    val c = MaterialTheme.colorScheme
    val toPay = !o.status.isClosed
    PosCard(Modifier.fillMaxWidth(), onClick = onClick, selected = selected) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Text(orderTitle(o, o.tableId?.let(tableNames::get)), style = MaterialTheme.typography.titleMedium)
                val meta = listOfNotNull(
                    if (o.number > 0) stringResource(R.string.order_short, o.number.toString()) else null,
                    o.customerName, waiter, if (toPay) elapsedText(now, o.createdAt) else null,
                ).joinToString(" · ")
                if (meta.isNotEmpty()) Text(meta, style = MaterialTheme.typography.bodyMedium, color = c.onSurfaceVariant)
                if (o.status == OrderStatus.Void) OrderStatusDot(o)
                if (toPay && o.paid > 0) Text(stringResource(R.string.balance_short, Money.format(o.balance)), style = MaterialTheme.typography.labelMedium, color = c.tertiary)
                MethodChips(business, o, Modifier.padding(top = 2.dp), showLabel = false)
            }
            BigAmount(o.total, MaterialTheme.typography.titleLarge, color = if (o.status == OrderStatus.Void) c.onSurfaceVariant else c.onSurface)
            Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null, tint = c.onSurfaceVariant)
        }
    }
}

@Composable
fun OrderStatusDot(o: Order) {
    val c = MaterialTheme.colorScheme
    when (o.status) {
        OrderStatus.Billing -> StatusDot(stringResource(R.string.table_billing), c.tertiary, color = c.tertiary)
        OrderStatus.Open -> StatusDot(stringResource(R.string.status_open), c.outline)
        OrderStatus.Paid -> StatusDot(stringResource(R.string.status_paid), c.accentFill)
        OrderStatus.Void -> StatusDot(stringResource(R.string.status_void), c.error, color = c.error)
    }
}
