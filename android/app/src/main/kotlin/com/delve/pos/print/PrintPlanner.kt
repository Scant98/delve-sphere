package com.delve.pos.print

import com.delve.pos.domain.ItemStatus
import com.delve.pos.domain.Order
import com.delve.pos.domain.OrderItem
import com.delve.pos.domain.OrderStatus
import com.delve.pos.domain.Product

/** Something that must be printed. [marks] is written together with the job, so nothing is printed twice or forgotten. */
sealed interface Planned {
    val order: Order
    val marks: Map<String, String>

    data class Slip(override val order: Order, val role: PrintRole, val kind: SlipKind, val items: List<OrderItem>, override val marks: Map<String, String>) : Planned
    data class PaidReceipt(override val order: Order, override val marks: Map<String, String>) : Planned
    /** Known, but not for a printer here: the kitchen has it on its screen. */
    data class Skip(override val order: Order, override val marks: Map<String, String>) : Planned
}

/**
 * Decides what to print by comparing the orders on this device with what was printed before ([seen]). It looks at the state, not at
 * events, so a dropped connection or a restarted app catches up. Pure.
 */
object PrintPlanner {
    /** Older than this is not printed when the app comes back: the kitchen has long dealt with it. */
    const val MAX_AGE_MS = 2 * 3600_000L

    fun itemKey(id: String) = "item:$id"
    fun receiptKey(orderId: String) = "receipt:$orderId"
    private fun sign(i: OrderItem) = "${i.qty}|${i.note.orEmpty().trim()}"
    /** What is on paper, and where: a change or cancellation must reach the same station, even when the menu was changed since. */
    private fun mark(role: String, i: OrderItem) = "$role|${sign(i)}"
    private const val GONE = "cancelled"
    /** Sent from this device and not printed yet (see [PrintSettings.ownSlips]). */
    const val MINE = "mine"

    fun plan(
        orders: List<Order>, products: Map<String, Product>, settings: PrintSettings, bar: Set<String>, seen: Map<String, String>, now: Long, kitchenScreen: Boolean = true,
        /** When each mark was made. */ seenAt: Map<String, Long> = emptyMap(),
    ): List<Planned> = orders.flatMap { o ->
        val out = mutableListOf<Planned>()
        if (settings.autoSlips || settings.ownSlips) out += slips(o, products, settings, bar, seen, now, kitchenScreen, all = settings.autoSlips, bottles = false, seenAt)
        val key = receiptKey(o.id)
        if (settings.autoReceipts && o.status == OrderStatus.Paid && key !in seen && now - (o.closedAt ?: o.updatedAt) <= MAX_AGE_MS)
            out += if (PrintRole.Receipt in settings.printers) Planned.PaidReceipt(o, mapOf(key to "1")) else Planned.Skip(o, mapOf(key to "1"))
        out
    }

    /**
     * For the "Print order" button: whatever of this order is not on paper as it is now, at the stations that make it. Empty: the paper is
     * complete. Bottled goods are on it only where nothing prints by itself, since automatic slips never have them.
     */
    fun missing(o: Order, products: Map<String, Product>, settings: PrintSettings, bar: Set<String>, seen: Map<String, String>): List<Planned.Slip> =
        slips(o, products, settings, bar, seen, now = null, kitchenScreen = false, all = true, bottles = !settings.autoSlips && !settings.ownSlips, emptyMap()).filterIsInstance<Planned.Slip>()

    /** Everything that exists when automatic printing is switched on counts as done. */
    fun baseline(orders: List<Order>, slips: Boolean, receipts: Boolean, seen: Map<String, String> = emptyMap()): Map<String, String> = buildMap {
        for (o in orders) {
            if (slips) o.items.filter { it.status != ItemStatus.Draft }.forEach {
                put(itemKey(it.id), if (it.voided || o.status == OrderStatus.Void) GONE else mark(seen[itemKey(it.id)]?.substringBefore('|', "").orEmpty(), it))
            }
            if (receipts && o.status == OrderStatus.Paid) put(receiptKey(o.id), "1")
        }
    }

    /** [now] null: whatever its age. [all]: also lines that another device sent. */
    private fun slips(
        o: Order, products: Map<String, Product>, settings: PrintSettings, bar: Set<String>, seen: Map<String, String>, now: Long?, kitchenScreen: Boolean, all: Boolean, bottles: Boolean, seenAt: Map<String, Long>,
    ): List<Planned> {
        fun late(at: Long) = now != null && now - at > MAX_AGE_MS
        val groups = LinkedHashMap<Pair<PrintRole?, SlipKind>, MutableList<OrderItem>>()
        for (i in o.items) {
            if (i.status == ItemStatus.Draft) continue
            val product = i.productId?.let { products[it] } // null: a line typed at the till, the kitchen makes it
            val mark = seen[itemKey(i.id)]
            val paper = mark?.takeIf { it != MINE }
            // A change made offline does not move updatedAt, but a dish that was only just printed is certainly still being made.
            val touched = maxOf(o.updatedAt, o.closedAt ?: 0L, seenAt[itemKey(i.id)] ?: 0L)
            val kind = when {
                mark == GONE -> continue
                i.voided || o.status == OrderStatus.Void -> if (paper == null || late(touched)) continue else SlipKind.Cancelled
                paper == null -> when {
                    product?.needsPrep == false && !bottles -> continue // bottled and packaged goods, as on the kitchen board
                    mark == null && !all -> continue
                    late(i.sentAt ?: o.updatedAt) -> continue
                    else -> SlipKind.New
                }
                paper.substringAfter('|') != sign(i) && i.status != ItemStatus.Served && !late(touched) -> SlipKind.Changed
                else -> continue
            }
            val station = paper?.substringBefore('|')?.let { name -> settings.printers.keys.firstOrNull { it.name == name } }
            val role = station ?: settings.slipRole(drink = product != null && product.categoryId in bar, kitchenScreen)
            groups.getOrPut(role to kind) { mutableListOf() } += i
        }
        return groups.map { (g, items) ->
            val marks = items.associate { itemKey(it.id) to if (g.second == SlipKind.Cancelled) GONE else mark(g.first?.name.orEmpty(), it) }
            g.first?.let { Planned.Slip(o, it, g.second, items, marks) } ?: Planned.Skip(o, marks)
        }
    }
}
