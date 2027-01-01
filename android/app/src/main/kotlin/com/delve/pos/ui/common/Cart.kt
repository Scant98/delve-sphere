package com.delve.pos.ui.common

import com.delve.pos.domain.ItemStatus
import com.delve.pos.domain.Money
import com.delve.pos.domain.Order
import com.delve.pos.domain.OrderItem
import com.delve.pos.domain.Product
import kotlinx.serialization.Serializable

/**
 * A not-yet-submitted line (new order / quick sale). [key] is local only; the repository assigns the real item id.
 * productId null: a line typed at the till, priced by [customName] / [customPrice].
 */
@Serializable
data class CartLine(
    val key: String, val productId: String?, val qty: Int = 1, val note: String? = null,
    val customName: String? = null, val customPrice: Long? = null,
)

/** One row as the UI shows it, whether it comes from the local cart or from an order's items. */
data class LineUi(
    val key: String, val productId: String?, val name: String, val unitPrice: Long, val qty: Int,
    val note: String?, val status: ItemStatus,
) {
    val lineTotal get() = Money.lineTotal(unitPrice, qty)
    val isDraft get() = status == ItemStatus.Draft
}

/** [subtotal]/[discount] only matter when a discount is set (SPEC section 3); a plain cart has subtotal == total. */
data class Totals(val total: Long, val vat: Long, val subtotal: Long = total, val discount: Long = 0, val discountReason: String? = null)

/** Pure cart math (SPEC section 3 via [Money]); immutable, so it is trivially testable and safe to keep in saved state. */
object Cart {
    /** Adds one unit; merges into an existing line of the same product that has no note. */
    fun add(lines: List<CartLine>, productId: String, newKey: () -> String): List<CartLine> {
        val i = lines.indexOfFirst { it.productId == productId && it.note == null }
        return if (i >= 0) lines.mapIndexed { j, l -> if (j == i) l.copy(qty = l.qty + 1) else l } else lines + CartLine(newKey(), productId)
    }

    /** A line typed at the till (not on the menu); the waiter sends it with the rest. */
    fun addCustom(lines: List<CartLine>, name: String, price: Long, newKey: () -> String): List<CartLine> =
        lines + CartLine(newKey(), null, 1, null, name, price)

    /** qty < 1 removes the line. */
    fun setQty(lines: List<CartLine>, key: String, qty: Int): List<CartLine> =
        if (qty < 1) lines.filter { it.key != key } else lines.map { if (it.key == key) it.copy(qty = qty.coerceAtMost(MAX_QTY)) else it }

    fun setNote(lines: List<CartLine>, key: String, note: String?): List<CartLine> =
        lines.map { if (it.key == key) it.copy(note = note?.trim()?.ifEmpty { null }) else it }

    fun remove(lines: List<CartLine>, key: String): List<CartLine> = lines.filter { it.key != key }

    fun itemCount(lines: List<CartLine>): Int = lines.sumOf { it.qty }

    /** Lines whose product is unknown are dropped (menu changed under us); prices come from the current catalog. */
    fun toUi(lines: List<CartLine>, products: Map<String, Product>): List<LineUi> = lines.mapNotNull { l ->
        if (l.productId == null) {
            val name = l.customName
            val price = l.customPrice
            return@mapNotNull if (name != null && price != null) LineUi(l.key, null, name, price, l.qty, l.note, ItemStatus.Draft) else null
        }
        products[l.productId]?.let { LineUi(l.key, it.id, it.name, it.price, l.qty, l.note, ItemStatus.Draft) }
    }

    /** What may be sent: the lines [toUi] shows. A product taken off the menu since would make the server refuse all of them, with nothing on the screen to remove. */
    fun sendable(lines: List<CartLine>, products: List<Product>): List<CartLine> = products.mapTo(HashSet()) { it.id }.let { known -> lines.filter { it.productId == null || it.productId in known } }

    fun totals(lines: List<LineUi>, vatRatePercent: Int): Totals {
        val total = lines.sumOf { it.lineTotal }
        return Totals(total, Money.vat(total, vatRatePercent))
    }

    const val MAX_QTY = 999
}

/** Order items as UI rows (voided items are hidden). */
fun Order.toLines(): List<LineUi> = items.filter { !it.voided }.map { it.toUi() }

fun OrderItem.toUi() = LineUi(id, productId, name, unitPrice, qty, note?.ifBlank { null }, status)

val Order.totals get() = Totals(total, vat, subtotal, discount, discountReason)
