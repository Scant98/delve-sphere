package com.delve.pos.print

import com.delve.pos.domain.Order
import com.delve.pos.domain.OrderItem
import com.delve.pos.domain.OrderType

/** Why a slip is printed. Changed and Cancelled follow a slip that was already printed. */
enum class SlipKind { New, Changed, Cancelled }

/** Fixed texts of the slips, from resources in the app and in English in the tests. */
class SlipStrings(
    val kitchen: String, val bar: String, val table: String, val takeaway: String, val counter: String, val order: String,
    val waiter: String, val customer: String, val note: String, val changed: String, val cancelled: String, val again: String,
)

object Slips {
    /** The paper a cook or barista works from: the place and the items big, no prices. [total] is added when the slip is the whole order. */
    fun build(
        role: PrintRole, kind: SlipKind, order: Order, items: List<OrderItem>, table: String?, staff: String?, time: String, columns: Int, s: SlipStrings,
        total: String? = null, heading: String? = null,
    ): List<Line> = buildList {
        val rule = Line("-".repeat(columns))
        heading?.let { add(Line("*** $it ***", bold = true, center = true)) }
        add(Line(when (role) { PrintRole.Bar -> s.bar; PrintRole.Kitchen -> s.kitchen; PrintRole.Receipt -> s.order }.uppercase(), bold = true, center = true))
        if (kind != SlipKind.New) add(Line("*** ${if (kind == SlipKind.Changed) s.changed else s.cancelled} ***".uppercase(), bold = true, big = true, center = true))
        val place = when (order.type) {
            OrderType.DineIn -> table?.let { if (it.startsWith(s.table, ignoreCase = true)) it else "${s.table} $it" } ?: s.table
            OrderType.Takeaway -> s.takeaway
            OrderType.Counter -> s.counter
        }
        add(Line(place, bold = true, big = true, center = true))
        add(Line(listOfNotNull(if (order.number > 0) "${s.order} #${order.number}" else null, time).joinToString("   "), center = true))
        staff?.takeIf { it.isNotBlank() }?.let { add(Line("${s.waiter}: $it")) }
        order.customerName?.takeIf { it.isNotBlank() }?.let { add(Line("${s.customer}: $it")) }
        add(rule)
        for (i in items) {
            add(Line("${i.qty} x ${i.name}", bold = true, big = true))
            i.note?.takeIf { it.isNotBlank() }?.let { add(Line("  ${s.note}: $it", bold = true)) }
        }
        add(rule)
        order.note?.takeIf { it.isNotBlank() }?.let { add(Line("${s.note}: $it", bold = true)) }
        total?.let { add(Line(it, bold = true)) }
    }

    /** The receipt text the app already shows, dressed for paper: the name big, the total bold. */
    fun receipt(text: String, total: String, columns: Int, heading: String? = null): List<Line> = buildList {
        val lines = text.lines()
        heading?.let { add(Line("*** $it ***", bold = true, center = true)) }
        lines.forEachIndexed { n, l ->
            add(when {
                n == 0 -> Line(l, bold = true, big = l.length <= columns / 2, center = true)
                l.startsWith("$total ") -> Line(l, bold = true)
                n > lines.indexOfLast { it.startsWith("---") } -> Line(l, center = true)
                else -> Line(l)
            })
        }
    }
}
