package com.delve.pos.ui.counter

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Share
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Tab
import androidx.compose.material3.PrimaryTabRow
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalResources
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.createSavedStateHandle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.delve.pos.R
import com.delve.pos.data.PosRepository
import com.delve.pos.domain.Business
import com.delve.pos.domain.Order
import com.delve.pos.domain.OrderStatus
import com.delve.pos.domain.OrderType
import com.delve.pos.domain.Vertical
import com.delve.pos.domain.balance
import com.delve.pos.ui.common.BusyButton
import com.delve.pos.ui.common.Cart
import com.delve.pos.ui.common.CollectMessages
import com.delve.pos.ui.common.ComposerActions
import com.delve.pos.ui.common.EmptyState
import com.delve.pos.ui.common.Pill
import com.delve.pos.ui.common.SaleComposer
import com.delve.pos.ui.common.TouchTarget
import com.delve.pos.ui.common.elapsedText
import com.delve.pos.ui.common.rememberNowMs
import com.delve.pos.domain.Money

private enum class CounterTab { ToPay, NewSale, Today }

/**
 * Counter: orders waiting for payment, quick sale (restaurant) / the whole sale screen (retail), and today's sales with receipts.
 * Phone: list OR detail. 720 dp+: list and detail side by side.
 */
@Composable
fun CounterScreen(repo: PosRepository) {
    val vm = viewModel { CounterViewModel(repo, createSavedStateHandle()) }
    val business by repo.business.collectAsStateWithLifecycle(initialValue = null)
    val session by repo.session.collectAsStateWithLifecycle()
    val billing by repo.ordersBilling.collectAsStateWithLifecycle(initialValue = emptyList())
    val open by repo.ordersOpen.collectAsStateWithLifecycle(initialValue = emptyList())
    val today by repo.ordersToday.collectAsStateWithLifecycle(initialValue = emptyList())
    val tables by repo.tables.collectAsStateWithLifecycle(initialValue = emptyList())
    val staff by repo.staff.collectAsStateWithLifecycle(initialValue = emptyList())
    val categories by repo.categories.collectAsStateWithLifecycle(initialValue = emptyList())
    val products by repo.products.collectAsStateWithLifecycle(initialValue = emptyList())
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
    val tabs = if (retail) listOf(CounterTab.NewSale, CounterTab.ToPay, CounterTab.Today) else listOf(CounterTab.ToPay, CounterTab.NewSale, CounterTab.Today)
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

    BackHandler(enabled = detailId != null && tab != CounterTab.NewSale) { vm.closeDetail() }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background, contentWindowInsets = WindowInsets(0),
        snackbarHost = { SnackbarHost(snackbar) },
    ) { inner ->
        Column(Modifier.padding(inner).fillMaxSize()) {
            SummaryStrip(summary)
            PrimaryTabRow(selectedTabIndex = tabs.indexOf(tab), containerColor = MaterialTheme.colorScheme.surface) {
                tabs.forEachIndexed { i, t ->
                    val count = when (t) { CounterTab.ToPay -> toPay.size; CounterTab.Today -> today.size; CounterTab.NewSale -> 0 }
                    Tab(
                        selected = tab == t, onClick = { tabIndex = i }, modifier = Modifier.heightIn(min = 52.dp),
                        text = { Text(stringResource(t.labelRes()) + if (count > 0) " ($count)" else "", style = MaterialTheme.typography.titleSmall) },
                    )
                }
            }
            BoxWithConstraints(Modifier.weight(1f).fillMaxWidth()) {
                val wide = maxWidth >= 720.dp
                when (tab) {
                    CounterTab.NewSale -> {
                        val productMap = remember(products) { products.associateBy { it.id } }
                        val lines = Cart.toUi(cart, productMap)
                        SaleComposer(
                            categories = categories, products = products, lines = lines, totals = Cart.totals(lines, biz.vatRatePercent),
                            vatRatePercent = biz.vatRatePercent, showPrepHint = !retail, canVoidSent = false, startOnCart = false,
                            actions = ComposerActions(vm::add, vm::setQty, vm::remove, vm::setNote),
                            header = {
                                if (!retail) Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(bottom = 6.dp)) {
                                    FilterChip(selected = saleType == OrderType.Counter, onClick = { vm.setSaleType(OrderType.Counter) }, label = { Text(stringResource(R.string.counter_sale)) }, modifier = Modifier.heightIn(min = 48.dp))
                                    FilterChip(selected = saleType == OrderType.Takeaway, onClick = { vm.setSaleType(OrderType.Takeaway) }, label = { Text(stringResource(R.string.takeaway)) }, modifier = Modifier.heightIn(min = 48.dp))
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
                                if (tab == CounterTab.Today) ShareSummaryButton(biz, today, Modifier.padding(start = 12.dp, end = 12.dp, top = 8.dp))
                                OrderList(biz, list, tableNames, staffNames, now, selectedId = if (wide) detailId else null, emptyText = emptyText, onClick = { vm.openDetail(it.id) }, modifier = Modifier.weight(1f).fillMaxWidth())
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
        onAdd = { vm.addAndSend(addOrder.id, it.id) }, onDone = vm::closeAdd,
    )
}

/** Today tab: shares the plain-text day summary (SPEC section 9) through the same share sheet as a receipt. Built on tap, from local data. */
@Composable
private fun ShareSummaryButton(business: Business, today: List<Order>, modifier: Modifier = Modifier) {
    val ctx = LocalContext.current
    val res = LocalResources.current
    OutlinedButton(
        onClick = {
            val s = SummaryStrings(
                heading = res.getString(R.string.summary_heading), date = res.getString(R.string.summary_date), paidOrders = res.getString(R.string.summary_paid_orders),
                gross = res.getString(R.string.summary_gross), vat = { rate -> res.getString(R.string.vat_incl, rate) }, discounts = res.getString(R.string.summary_discounts),
                byMethod = res.getString(R.string.summary_by_method), generated = res.getString(R.string.summary_generated), method = { m -> business.methodLabel(m) { res.getString(it) } },
            )
            shareText(ctx, DaySummaryText.build(business, today, System.currentTimeMillis(), s), res.getString(R.string.summary_share_subject, business.name))
        },
        modifier = modifier.fillMaxWidth().heightIn(min = TouchTarget), shape = MaterialTheme.shapes.medium,
    ) {
        Icon(Icons.Filled.Share, null, Modifier.size(18.dp))
        Text(stringResource(R.string.action_share_summary), Modifier.padding(start = 8.dp), style = MaterialTheme.typography.titleSmall)
    }
}

private fun CounterTab.labelRes() = when (this) {
    CounterTab.ToPay -> R.string.tab_to_pay; CounterTab.NewSale -> R.string.tab_new_sale; CounterTab.Today -> R.string.tab_today
}

@Composable
private fun SummaryStrip(s: DaySummary) {
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp), horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(pluralStringResource(R.plurals.summary_today, s.count, s.count), style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(Money.format(s.total), style = MaterialTheme.typography.titleLarge, color = MaterialTheme.colorScheme.primary)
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
    business: Business, list: List<Order>, tableNames: Map<String, String>, staffNames: Map<String, String>, now: Long, selectedId: String?,
    emptyText: Int, onClick: (Order) -> Unit, modifier: Modifier,
) {
    if (list.isEmpty()) { Box(modifier) { EmptyState(stringResource(emptyText)) }; return }
    LazyColumn(modifier, contentPadding = androidx.compose.foundation.layout.PaddingValues(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        items(list, key = { it.id }) { o -> OrderRow(business, o, tableNames, staffNames[o.staffId] ?: o.staffName, now, o.id == selectedId) { onClick(o) } }
    }
}

@Composable
private fun OrderRow(business: Business, o: Order, tableNames: Map<String, String>, waiter: String?, now: Long, selected: Boolean, onClick: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Card(
        onClick = onClick, modifier = Modifier.fillMaxWidth().heightIn(min = 76.dp), shape = MaterialTheme.shapes.medium,
        colors = CardDefaults.cardColors(containerColor = if (selected) c.primaryContainer else c.surfaceContainer),
    ) {
        Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(orderTitle(o, o.tableId?.let(tableNames::get)), style = MaterialTheme.typography.titleLarge)
                    StatusChip(o)
                }
                val meta = listOfNotNull(
                    if (o.number > 0) stringResource(R.string.order_short, o.number.toString()) else null,
                    o.customerName, waiter,
                    if (o.status == OrderStatus.Paid || o.status == OrderStatus.Void) null else elapsedText(now, o.createdAt),
                ).joinToString(" · ")
                if (meta.isNotEmpty()) Text(meta, style = MaterialTheme.typography.bodyMedium, color = c.onSurfaceVariant, maxLines = 1)
                MethodChips(business, o, Modifier.padding(top = 2.dp), showLabel = false)
            }
            Column(horizontalAlignment = Alignment.End) {
                Text(Money.format(o.total), style = MaterialTheme.typography.titleLarge)
                if (o.status == OrderStatus.Open || o.status == OrderStatus.Billing) {
                    if (o.paid > 0) Text(stringResource(R.string.balance_short, Money.format(o.balance)), style = MaterialTheme.typography.bodySmall, color = c.tertiary)
                }
            }
        }
    }
}

@Composable
fun StatusChip(o: Order) {
    val c = MaterialTheme.colorScheme
    when (o.status) {
        OrderStatus.Billing -> Pill(stringResource(R.string.table_billing), c.tertiary, c.onTertiary)
        OrderStatus.Open -> Pill(stringResource(R.string.status_open), c.secondaryContainer, c.onSecondaryContainer)
        OrderStatus.Paid -> Pill(stringResource(R.string.status_paid), c.primaryContainer, c.onPrimaryContainer)
        OrderStatus.Void -> Pill(stringResource(R.string.status_void), c.errorContainer, c.onErrorContainer)
    }
}
