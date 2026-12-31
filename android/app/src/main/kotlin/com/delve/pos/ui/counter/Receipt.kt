package com.delve.pos.ui.counter

import com.delve.pos.domain.Business
import com.delve.pos.domain.Money
import com.delve.pos.domain.Order
import com.delve.pos.domain.OrderType
import com.delve.pos.domain.PaymentMethod
import com.delve.pos.domain.change
import com.delve.pos.domain.lineTotal
import java.time.Instant
import java.time.ZoneOffset

/** Localised fixed texts of the receipt (filled from resources in the UI; tests pass English). */
class ReceiptStrings(
    val receipt: String, val pending: String, val order: String, val table: String, val takeaway: String, val counterSale: String,
    val customer: String, val servedBy: String, val tin: String, val vrn: String, val tel: String,
    val total: String, val vat: (Int) -> String, val paid: String, val change: String, val balance: String,
    val noteLabel: String, val notFiscal: String, val method: (PaymentMethod) -> String,
    val subtotal: String, val discount: String,
)

/** Plain-text receipt for sharing (WhatsApp/SMS/print). Built from the local order, so it works offline. NOT a TRA fiscal receipt. */
object ReceiptText {
    const val WIDTH = 32

    fun receiptNumber(receiptNo: Int?): String? = receiptNo?.let { "R-" + it.toString().padStart(6, '0') }

    /** "2026-11-07 14:32 EAT" - East Africa Time, UTC+3, no DST (SPEC section 1). */
    fun eat(epochMs: Long): String {
        val t = Instant.ofEpochMilli(epochMs).atOffset(ZoneOffset.ofHours(3))
        fun p(n: Int) = n.toString().padStart(2, '0')
        return "${t.year}-${p(t.monthValue)}-${p(t.dayOfMonth)} ${p(t.hour)}:${p(t.minute)} EAT"
    }

    fun build(business: Business, order: Order, tableName: String?, staffName: String?, s: ReceiptStrings, width: Int = WIDTH): String {
        val sb = StringBuilder()
        fun line(text: String = "") { sb.append(text).append('\n') }
        val rule = "-".repeat(width)

        line(business.name.uppercase())
        business.tin?.takeIf { it.isNotBlank() }?.let { line("${s.tin}: $it") }
        business.vrn?.takeIf { it.isNotBlank() }?.let { line("${s.vrn}: $it") }
        business.address?.takeIf { it.isNotBlank() }?.let { line(it) }
        business.phone?.takeIf { it.isNotBlank() }?.let { line("${s.tel}: $it") }
        line(rule)
        line("${s.receipt}: ${receiptNumber(order.receiptNo) ?: s.pending}")
        val numberText = if (order.number > 0) "#${order.number}" else s.pending
        val where = when (order.type) {
            OrderType.DineIn -> tableName?.let { "${s.table} $it" } ?: s.table
            OrderType.Takeaway -> s.takeaway
            OrderType.Counter -> s.counterSale
        }
        line("${s.order} $numberText - $where")
        order.customerName?.takeIf { it.isNotBlank() }?.let { line("${s.customer}: $it") }
        line(eat(order.closedAt ?: order.updatedAt))
        staffName?.takeIf { it.isNotBlank() }?.let { line("${s.servedBy}: $it") }
        line(rule)

        order.items.filter { !it.voided }.forEach {
            line(twoCols("${it.qty} x ${it.name}", Money.format(it.lineTotal), width))
            if (it.qty > 1) line("  @ ${Money.format(it.unitPrice)}")
            it.note?.takeIf { n -> n.isNotBlank() }?.let { n -> line("  ${s.noteLabel}: $n") }
        }
        line(rule)
        if (order.discount > 0) { // SPEC section 3: Subtotal / Discount / Total only when discounted
            line(twoCols(s.subtotal, Money.format(order.subtotal), width))
            val reason = order.discountReason?.takeIf { it.isNotBlank() }?.let { " ($it)" } ?: ""
            line(twoCols("${s.discount}$reason", Money.format(-order.discount), width))
        }
        line(twoCols(s.total, Money.format(order.total), width))
        if (business.vatRatePercent > 0) line(twoCols(s.vat(business.vatRatePercent), Money.format(order.vat), width))
        line(rule)
        order.payments.forEach { p ->
            val ref = p.reference?.takeIf { it.isNotBlank() }?.let { " ($it)" } ?: ""
            line(twoCols("${s.method(p.method)}$ref", Money.format(p.amount), width))
        }
        if (order.paid > 0) line(twoCols(s.paid, Money.format(order.paid), width))
        if (order.change > 0) line(twoCols(s.change, Money.format(order.change), width))
        if (order.paid < order.total) line(twoCols(s.balance, Money.format(order.total - order.paid), width))
        line(rule)
        business.receiptFooter?.takeIf { it.isNotBlank() }?.let { line(it) }
        line("** ${s.notFiscal} **")
        return sb.toString().trimEnd()
    }

    /** `left` ... `right` on one [WIDTH]-char line; when they do not fit, the amount goes right-aligned on the next line. */
    fun twoCols(left: String, right: String, width: Int = WIDTH): String {
        val gap = width - left.length - right.length
        return if (gap >= 1) left + " ".repeat(gap) + right else left + "\n" + right.padStart(width)
    }
}
