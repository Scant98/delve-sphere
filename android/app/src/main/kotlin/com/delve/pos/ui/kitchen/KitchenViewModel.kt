package com.delve.pos.ui.kitchen

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.delve.pos.data.CommandRejected
import com.delve.pos.data.PosRepository
import com.delve.pos.domain.ItemStatus
import com.delve.pos.ui.common.CommandRunner
import kotlinx.coroutines.flow.first

/** Kitchen actions. Taps are serialized (never dropped) and idempotent: an item already at/after the target status is skipped silently. */
class KitchenViewModel(private val repo: PosRepository) : ViewModel() {
    val runner = CommandRunner(viewModelScope)

    fun advance(orderId: String, itemId: String, target: ItemStatus) = runner.queue { move(orderId, listOf(itemId), target) }

    fun advanceTicket(t: Ticket, target: ItemStatus) = runner.queue { move(t.orderId, t.items.map { it.item.id }, target) }

    private suspend fun move(orderId: String, itemIds: List<String>, target: ItemStatus) {
        val order = repo.order(orderId).first() ?: throw CommandRejected("not_found")
        var rejected: CommandRejected? = null
        for (id in itemIds) {
            val item = order.items.firstOrNull { it.id == id } ?: continue
            if (item.voided || !target.isForwardOf(item.status)) continue // already there (double tap, other device) or cancelled
            try { repo.setItemStatus(orderId, id, target) } catch (e: CommandRejected) { rejected = rejected ?: e }
        }
        rejected?.let { throw it }
    }
}
