package com.delve.pos.ui.counter

import com.delve.pos.domain.Business
import com.delve.pos.domain.Money
import com.delve.pos.domain.Order
import com.delve.pos.domain.OrderStatus
import com.delve.pos.domain.PaymentMethod
import com.delve.pos.domain.change
import java.time.Instant
import java.time.ZoneOffset

/** Localised fixed texts of the day summary (filled from resources in the UI; tests pass English). */
class SummaryStrings(
    val heading: String, val date: String, val paidOrders: String, val gross: String, val vat: (Int) -> String,
    val discounts: String, val byMethod: String, val generated: String, val method: (PaymentMethod) -> String,
)

/**
 * Plain-text day summary for the Today tab's "Share summary" (SPEC section 9): business name, EAT date, paid orders, gross, VAT,
 * discounts and takings per method. Built from the local orders closed today, so it works offline.
 */
object DaySummaryText {
    /** "2026-11-11" in East Africa Time (UTC+3, no DST). */
    fun eatDate(epochMs: Long): String {
        val t = Instant.ofEpochMilli(epochMs).atOffset(ZoneOffset.ofHours(3))
        fun p(n: Int) = n.toString().padStart(2, '0')
        return "${t.year}-${p(t.monthValue)}-${p(t.dayOfMonth)}"
    }

    /**
     * Takings per method over paid orders, same rule as the server reports: every payment counts for its method and the change
     * handed back (always cash) is netted off cash, so the sum equals the gross. Standard methods in their stable order, then the added ones; zero rows dropped.
     */
    fun takingsByMethod(paid: List<Order>): Map<PaymentMethod, Long> {
        val by = LinkedHashMap<PaymentMethod, Long>()
        paid.forEach { o -> o.payments.forEach { p -> by[p.method] = (by[p.method] ?: 0L) + p.amount } }
        val change = paid.sumOf { it.change }
        if (change > 0) by[PaymentMethod.Cash] = (by[PaymentMethod.Cash] ?: 0L) - change
        return (PaymentMethod.entries + by.keys).distinct().filter { (by[it] ?: 0L) != 0L }.associateWith { by.getValue(it) }
    }

    fun build(business: Business, today: List<Order>, now: Long, s: SummaryStrings): String {
        val paid = today.filter { it.status == OrderStatus.Paid }
        val sb = StringBuilder()
        fun line(text: String = "") { sb.append(text).append('\n') }
        fun cols(left: String, right: String) = line(ReceiptText.twoCols(left, right))
        val rule = "-".repeat(ReceiptText.WIDTH)

        line(business.name.uppercase())
        line(s.heading)
        line("${s.date}: ${eatDate(now)}")
        line(rule)
        cols(s.paidOrders, paid.size.toString())
        cols(s.gross, Money.format(paid.sumOf { it.total }))
        if (business.vatRatePercent > 0) cols(s.vat(business.vatRatePercent), Money.format(paid.sumOf { it.vat }))
        cols(s.discounts, Money.format(paid.sumOf { it.discount }))
        line(rule)
        line(s.byMethod)
        val takings = takingsByMethod(paid)
        if (takings.isEmpty()) cols("-", Money.format(0)) else takings.forEach { (m, amount) -> cols(s.method(m), Money.format(amount)) }
        line(rule)
        line("${s.generated}: ${ReceiptText.eat(now)}")
        return sb.toString().trimEnd()
    }
}
