package com.delve.pos.ui.waiter

import com.delve.pos.data.TableState
import com.delve.pos.domain.ItemStatus
import com.delve.pos.domain.Order
import com.delve.pos.domain.OrderStatus
import com.delve.pos.domain.OrderType

/** Tables grouped by zone in the repository's order (zone, then natural name); tables without a zone come last under a null key. */
fun groupByZone(states: List<TableState>): List<Pair<String?, List<TableState>>> {
    val named = states.filter { !it.table.zone.isNullOrBlank() }.groupBy { it.table.zone }.map { (z, l) -> z to l }
    val loose = states.filter { it.table.zone.isNullOrBlank() }
    return if (loose.isEmpty()) named else named + (null to loose)
}

/** What a table card shows: running total, how long the oldest check has been open, items waiting to be served. */
/** [waiter]: who opened the table's first check. */
data class TableSummary(val total: Long, val since: Long?, val ready: Int, val checks: Int, val waiter: String? = null)

fun TableState.summary() = TableSummary(
    total = orders.sumOf { it.total }, since = orders.minOfOrNull { it.createdAt }, ready = orders.sumOf { it.readyCount() }, checks = orders.size,
    waiter = orders.minByOrNull { it.createdAt }?.staffName,
)

fun Order.readyCount(): Int = items.count { !it.voided && it.status == ItemStatus.Ready }

/** Open takeaway checks (no table): they must stay reachable from the floor view. Counter sales belong to the cashier. */
fun looseOrders(open: List<Order>, billing: List<Order>): List<Order> =
    (open + billing).filter { it.tableId == null && it.type == OrderType.Takeaway && it.status in setOf(OrderStatus.Open, OrderStatus.Billing) }.sortedBy { it.createdAt }

