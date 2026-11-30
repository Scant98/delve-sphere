package com.delve.pos.ui.kitchen

import com.delve.pos.data.KitchenItem
import com.delve.pos.domain.ItemStatus
import com.delve.pos.domain.OrderType

enum class Age { Normal, Warn, Critical }

const val WARN_AFTER_MS = 10 * 60_000L
const val CRITICAL_AFTER_MS = 20 * 60_000L

/** Normal up to 10 minutes, warn beyond 10, critical beyond 20 (negative ages from clock skew are normal). */
fun ageBucket(ageMs: Long): Age = when {
    ageMs > CRITICAL_AFTER_MS -> Age.Critical
    ageMs > WARN_AFTER_MS -> Age.Warn
    else -> Age.Normal
}

/** The items of one order that are in the same kitchen [status]: one card on the board. */
data class Ticket(
    val orderId: String, val orderNumber: Int, val orderType: OrderType, val tableName: String?,
    val customerName: String?, val orderNote: String?, val status: ItemStatus, val items: List<KitchenItem>,
) {
    val key get() = "$orderId/${status.wire}"
    /** Oldest send time on the card: the ticket's age. Null while no item has a server/local send time. */
    val sentAt: Long? get() = items.mapNotNull { it.item.sentAt }.minOrNull()
}

/** New / Preparing / Ready columns; tickets oldest first so the one that waits longest is on top. */
fun buildTickets(items: List<KitchenItem>): Map<ItemStatus, List<Ticket>> {
    val columns = listOf(ItemStatus.New, ItemStatus.Preparing, ItemStatus.Ready)
    return columns.associateWith { status ->
        items.filter { it.item.status == status }
            .groupBy { it.orderId }
            .map { (_, group) ->
                val first = group.first()
                Ticket(first.orderId, first.orderNumber, first.orderType, first.tableName, first.customerName, first.orderNote, status, group)
            }
            .sortedWith(compareBy({ it.sentAt ?: Long.MAX_VALUE }, { it.orderNumber }))
    }
}

/** Next step for the kitchen: new -> preparing -> ready; ready belongs to the waiter (served). */
fun nextStatus(status: ItemStatus): ItemStatus? = when (status) {
    ItemStatus.New -> ItemStatus.Preparing
    ItemStatus.Preparing -> ItemStatus.Ready
    else -> null
}

/** Ids of the items currently in status `new` (the alert watches only this column). */
fun newItemIds(items: List<KitchenItem>): Set<String> = items.filter { it.item.status == ItemStatus.New }.map { it.item.id }.toSet()

/**
 * Items that entered `new` since the previous board state: in [currentNewIds] but not in [previousNewIds].
 * A null [previousNewIds] is the first list after opening the board (the initial snapshot never alerts).
 */
fun newlyNew(previousNewIds: Set<String>?, currentNewIds: Set<String>): Set<String> =
    if (previousNewIds == null) emptySet() else currentNewIds - previousNewIds

/**
 * Remembers which keys (item ids) were already on screen so an item that appears later can be highlighted for [highlightMs].
 * The first update is the baseline (opening the screen must not flash everything).
 */
class FreshTracker(private val highlightMs: Long = 10_000) {
    private var baselineDone = false
    private val seen = HashSet<String>()
    private val freshSince = HashMap<String, Long>()

    fun update(keys: Set<String>, now: Long): Set<String> {
        if (!baselineDone) { seen += keys; baselineDone = true }
        else keys.forEach { if (seen.add(it)) freshSince[it] = now }
        freshSince.entries.removeAll { now - it.value > highlightMs || it.key !in keys }
        return freshSince.keys.toSet()
    }
}
