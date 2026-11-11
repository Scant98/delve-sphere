package com.delve.pos.ui.counter

import com.delve.pos.domain.Order
import com.delve.pos.domain.OrderStatus

/** Orders waiting for the cashier: bill requested first, then still open (empty orders have nothing to pay and stay out); within a group the longest waiting first. */
fun ordersToPay(billing: List<Order>, open: List<Order>): List<Order> =
    (billing.filter { it.status == OrderStatus.Billing }.sortedBy { it.createdAt } +
        open.filter { it.status == OrderStatus.Open && it.total > 0 }.sortedBy { it.createdAt })

data class DaySummary(val count: Int, val total: Long)

/** Paid orders only (voided orders are not sales). */
fun daySummary(today: List<Order>): DaySummary {
    val paid = today.filter { it.status == OrderStatus.Paid }
    return DaySummary(paid.size, paid.sumOf { it.total })
}
