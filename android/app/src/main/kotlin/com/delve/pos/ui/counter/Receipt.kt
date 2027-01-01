package com.delve.pos.ui.counter

import com.delve.pos.domain.Business
import com.delve.pos.domain.Money
import com.delve.pos.domain.Order
import com.delve.pos.domain.OrderStatus
import com.delve.pos.domain.OrderType
import com.delve.pos.domain.PaymentMethod
import com.delve.pos.domain.activeItems
import com.delve.pos.domain.balance
import com.delve.pos.domain.change
import com.delve.pos.domain.lineTotal
import com.delve.pos.print.EscPos
import com.delve.pos.print.Line
import com.delve.pos.print.Printer
import java.time.Instant
import java.time.ZoneOffset

/** Localised fixed texts of the receipt (filled from resources in the UI; tests pass their own). [months]: twelve short names with a space between. */
class ReceiptStrings(
    val receipt: String, val bill: String, val pending: String, val order: String, val table: String, val takeaway: String, val counterSale: String,
    val customer: String, val servedBy: String, val tin: String, val vrn: String, val tel: String, val months: String,
    val qty: String, val item: String, val amount: String, val noteLabel: String,
    val subtotal: String, val discount: String, val total: String, val vat: (Int) -> String,
    val method: (PaymentMethod) -> String, val reference: (String) -> String, val change: String, val balance: String, val paid: String, val notFiscal: String,
)

/** A line with an amount. [detail] is what stands behind the label in brackets: the reason of a discount, the reference of a payment. */
data class ReceiptRow(val label: String, val amount: String, val detail: String? = null)
data class ReceiptItem(val qty: String, val name: String, val amount: String, val unit: String? = null, val note: String? = null)

/** What a receipt says, in the order it says it. Drawn on paper and as text by [ReceiptText.lines], and on the screen by ReceiptPaper. */
data class ReceiptModel(
    val name: String, val about: List<String>, val ids: List<String>,
    val title: String, val order: String?, val place: String?, val date: String, val people: List<String>,
    val head: ReceiptItem, val items: List<ReceiptItem>,
    val sums: List<ReceiptRow>, val total: ReceiptRow, val vat: ReceiptRow?, val payments: List<ReceiptRow>, val due: ReceiptRow?,
    val paid: String?, val footer: List<String>, val notice: String,
)

/** The receipt for paper and for sharing (WhatsApp/SMS). Built from the local order, so it works offline. NOT a TRA fiscal receipt. */
object ReceiptText {
    const val WIDTH = 32

    fun receiptNumber(receiptNo: Int?): String? = receiptNo?.let { "R-" + it.toString().padStart(6, '0') }

    private fun local(epochMs: Long) = Instant.ofEpochMilli(epochMs).atOffset(ZoneOffset.ofHours(3))
    private fun p(n: Int) = n.toString().padStart(2, '0')

    /** "2026-11-07 14:32 EAT" - East Africa Time, UTC+3, no DST (SPEC section 1). */
    fun eat(epochMs: Long): String = local(epochMs).let { "${it.year}-${p(it.monthValue)}-${p(it.dayOfMonth)} ${p(it.hour)}:${p(it.minute)} EAT" }

    /** The one place that decides what is on the receipt. The web builds the same in lib/pos/receipt.ts: keep them in step. */
    fun model(business: Business, order: Order, tableName: String?, staffName: String?, s: ReceiptStrings): ReceiptModel {
        fun given(text: String?) = text?.trim()?.takeIf { it.isNotEmpty() }
        fun num(n: Long) = Money.format(n).removePrefix("TZS ")
        val paid = order.status == OrderStatus.Paid
        val at = local(order.closedAt ?: order.updatedAt)
        val rate = order.vatRatePercent ?: business.vatRatePercent // the rate it was sold at
        return ReceiptModel(
            name = business.name.uppercase(),
            about = listOfNotNull(given(business.address), given(business.phone)?.let { "${s.tel} $it" }),
            ids = listOfNotNull(given(business.tin)?.let { "${s.tin} $it" }, given(business.vrn)?.let { "${s.vrn} $it" }),
            // Paid offline: the server gives the number later.
            title = if (paid) "${s.receipt.uppercase()} ${receiptNumber(order.receiptNo) ?: "(${s.pending})"}" else s.bill.uppercase(),
            order = if (order.number > 0) "${s.order} #${order.number}" else null,
            place = when (order.type) {
                OrderType.DineIn -> given(tableName)?.let { if (it.startsWith(s.table, ignoreCase = true)) it else "${s.table} $it" }
                OrderType.Takeaway -> s.takeaway
                OrderType.Counter -> s.counterSale
            },
            date = "${at.dayOfMonth} ${s.months.split(' ')[at.monthValue - 1]} ${at.year} ${p(at.hour)}:${p(at.minute)}",
            people = listOfNotNull(given(order.customerName)?.let { "${s.customer}: $it" }, given(staffName)?.let { "${s.servedBy} $it" }),
            head = ReceiptItem(s.qty.uppercase(), s.item.uppercase(), s.amount.uppercase()),
            items = order.activeItems.map { i ->
                ReceiptItem(i.qty.toString(), i.name, num(i.lineTotal), if (i.qty > 1) "@ ${num(i.unitPrice)}" else null, given(i.note)?.let { "${s.noteLabel}: $it" })
            },
            sums = if (order.discount > 0) listOf(ReceiptRow(s.subtotal, num(order.subtotal)), ReceiptRow(s.discount, num(-order.discount), given(order.discountReason))) else emptyList(),
            total = ReceiptRow(s.total, Money.format(order.total)),
            vat = if (rate > 0) ReceiptRow(s.vat(rate), num(order.vat)) else null,
            payments = order.payments.map { ReceiptRow(s.method(it.method), num(it.amount), given(it.reference)?.let(s.reference)) } +
                listOfNotNull(if (order.change > 0) ReceiptRow(s.change, num(order.change)) else null),
            due = if (!paid && order.balance > 0) ReceiptRow(s.balance, Money.format(order.balance)) else null,
            paid = if (paid) s.paid.uppercase() else null,
            footer = given(business.receiptFooter)?.lines().orEmpty(), notice = s.notFiscal,
        )
    }

    /**
     * The receipt as lines of [width] characters, with the amounts under each other at the right edge. A long name or label goes on below itself and
     * never pushes an amount out. [clean] makes plain ASCII of every text before it is measured, for paper.
     */
    fun lines(r: ReceiptModel, width: Int, clean: (String) -> String = { it }): List<Line> = buildList {
        fun centered(text: String, bold: Boolean = false) { add(Line(clean(text), bold = bold, center = true)) }
        fun rule() { add(Line("-".repeat(width))) }
        fun pair(left: String?, right: String?, bold: Boolean = false) {
            val both = listOfNotNull(left, right).map(clean)
            if (both.size == 2 && both.sumOf { it.length } + 2 <= width) add(Line(both[0] + both[1].padStart(width - both[0].length), bold = bold))
            else both.forEach { text -> EscPos.wrap(text, width).forEach { add(Line(it, bold = bold)) } }
        }
        fun row(row: ReceiptRow, tall: Boolean = false) {
            val amount = clean(row.amount); val label = clean(row.label); val detail = row.detail?.let { "(${clean(it)})" }
            val room = width - amount.length - 1
            val whole = listOfNotNull(label, detail).joinToString(" ")
            EscPos.wrap(if (whole.length <= room) whole else label, room).forEachIndexed { n, l -> add(Line(if (n == 0) l + amount.padStart(width - l.length) else l, bold = tall, tall = tall)) }
            if (detail != null && whole.length > room) EscPos.wrap("  $detail", width).forEach { add(Line(it, bold = tall, tall = tall)) }
        }

        val name = clean(r.name); val half = width / 2
        val big = name.split(' ').all { it.length <= half } && EscPos.wrap(name, half).size <= 2
        add(Line(name, bold = true, big = big, tall = !big, center = true))
        r.about.forEach { centered(it) }
        r.ids.joinToString("  ").let { if (clean(it).length <= width) listOf(it) else r.ids }.filter { it.isNotEmpty() }.forEach { centered(it) }
        rule()
        pair(r.title, r.order, bold = true)
        pair(r.place, r.date)
        r.people.forEach { pair(it, null) }
        rule()

        val gap = if (width >= Printer.WIDE) 2 else 1
        val q = (r.items + r.head).maxOf { it.qty.length }; val a = (r.items + r.head).maxOf { it.amount.length }
        val indent = " ".repeat(q + gap)
        fun item(qty: String, name: String, amount: String) = EscPos.wrap(clean(name), width - q - a - 2 * gap).forEachIndexed { n, l ->
            add(Line(if (n == 0) qty.padEnd(q + gap) + l.padEnd(width - q - gap - a) + amount.padStart(a) else indent + l))
        }
        item(r.head.qty, r.head.name, r.head.amount)
        for (i in r.items) {
            item(i.qty.padStart((q + 1) / 2), i.name, i.amount)
            listOfNotNull(i.unit, i.note).forEach { text -> EscPos.wrap(clean(text), width - q - gap).forEach { add(Line(indent + it)) } }
        }
        rule()
        r.sums.forEach { row(it) }
        row(r.total, tall = true)
        r.vat?.let { row(it) }
        rule()
        if (r.payments.isNotEmpty() || r.due != null) {
            r.payments.forEach { row(it) }
            r.due?.let { row(it, tall = true) }
            rule()
        }
        r.paid?.let { centered(it, bold = true) }
        r.footer.forEach { centered(it) }
        centered(r.notice)
    }

    /** As plain text, to share. */
    fun text(r: ReceiptModel): String = lines(r, WIDTH).flatMap { EscPos.wrap(it.text, WIDTH) }.filter { it.isNotEmpty() }.joinToString("\n")

    /** `left` ... `right` on one [WIDTH]-char line; when they do not fit, the amount goes right-aligned on the next line. */
    fun twoCols(left: String, right: String, width: Int = WIDTH): String {
        val gap = width - left.length - right.length
        return if (gap >= 1) left + " ".repeat(gap) + right else left + "\n" + right.padStart(width)
    }
}
