package com.delve.pos.data.sync

import android.util.Log
import com.delve.pos.domain.Business
import com.delve.pos.domain.Category
import com.delve.pos.domain.ChangeEvent
import com.delve.pos.domain.Op
import com.delve.pos.domain.Optimistic
import com.delve.pos.domain.Order
import com.delve.pos.domain.PosJson
import com.delve.pos.domain.Product
import com.delve.pos.domain.ShiftAsk
import com.delve.pos.domain.Snapshot
import com.delve.pos.domain.Staff
import com.delve.pos.domain.Table
import kotlinx.serialization.SerializationException
import kotlinx.serialization.KSerializer

object EntityKind {
    const val Business = "business"
    const val Staff = "staff"
    const val Category = "category"
    const val Product = "product"
    const val Table = "table"
    /** A waiter's closing that waits for the cashier. */
    const val Shift = "shift"
}

/**
 * Applies server state (snapshot / change events / command responses) to the [LocalStore].
 * Server wins, but every order is "rebased": the still-pending outbox ops for that order are re-applied on top,
 * so unsynced work stays visible. Events are idempotent: an event with seq <= stored seq is ignored.
 */
class ChangeApplier(private val store: LocalStore) {

    suspend fun applySnapshot(s: Snapshot) = store.tx {
        store.clearData()
        store.putEntity(EntityKind.Business, s.business.id, PosJson.encodeToString(Business.serializer(), s.business))
        s.staff.forEach { store.putEntity(EntityKind.Staff, it.id, PosJson.encodeToString(Staff.serializer(), it)) }
        s.categories.forEach { store.putEntity(EntityKind.Category, it.id, PosJson.encodeToString(Category.serializer(), it)) }
        s.products.forEach { store.putEntity(EntityKind.Product, it.id, PosJson.encodeToString(Product.serializer(), it)) }
        s.tables.forEach { store.putEntity(EntityKind.Table, it.id, PosJson.encodeToString(Table.serializer(), it)) }
        s.waiting.forEach { store.putEntity(EntityKind.Shift, it.id, PosJson.encodeToString(ShiftAsk.serializer(), it)) }
        s.orders.forEach { store.putOrder(it, it.updatedAt) }

        // Re-apply unsynced local work (including orders that only exist locally).
        store.pendingEntries().groupBy { it.orderId }.forEach { (orderId, entries) ->
            if (orderId == null) return@forEach
            val base = s.orders.firstOrNull { it.id == orderId }
            rebase(base, entries, s.business.vatRatePercent)?.let { store.putOrder(it, base?.updatedAt ?: 0) }
        }
        store.setSeq(s.seq)
    }

    /** @return true if applied, false if it was already applied (seq <= stored seq). */
    suspend fun applyEvent(e: ChangeEvent): Boolean = store.tx {
        if (e.seq <= store.seq()) return@tx false
        try {
            when (e.entity) {
                "order" -> if (e.isDeleted || e.data == null) store.deleteOrder(e.id)
                else putServerOrder(PosJson.decodeFromJsonElement(Order.serializer(), e.data))
                EntityKind.Business -> putTyped(e, EntityKind.Business, Business.serializer())
                EntityKind.Staff -> putTyped(e, EntityKind.Staff, Staff.serializer())
                EntityKind.Category -> putTyped(e, EntityKind.Category, Category.serializer())
                EntityKind.Product -> putTyped(e, EntityKind.Product, Product.serializer())
                EntityKind.Table -> putTyped(e, EntityKind.Table, Table.serializer())
                EntityKind.Shift -> putTyped(e, EntityKind.Shift, ShiftAsk.serializer())
                else -> Unit // unknown entity from a newer server: ignore, but still advance seq
            }
        } catch (ex: SerializationException) {
            Log.w(TAG, "skipping undecodable event seq=${e.seq} entity=${e.entity}", ex)
        }
        store.setSeq(e.seq)
        true
    }

    /** Applies the order returned by a successful command (matters when the SSE stream is not delivering). */
    suspend fun applyOrderResponse(o: Order) = store.tx { putServerOrder(o) }

    /** Validates the payload against the model, then stores it (or removes the entity on `.deleted`). */
    private suspend fun <T> putTyped(e: ChangeEvent, kind: String, serializer: KSerializer<T>) {
        if (e.isDeleted || e.data == null) store.deleteEntity(kind, e.id)
        else store.putEntity(kind, e.id, PosJson.encodeToString(serializer, PosJson.decodeFromJsonElement(serializer, e.data)))
    }

    private suspend fun putServerOrder(o: Order) {
        val current = store.getOrder(o.id)
        if (current != null && current.serverUpdatedAt > o.updatedAt) return // we already hold a newer server version
        val pending = store.pendingEntries(o.id)
        val rebased = if (pending.isEmpty()) o else rebase(o, pending, store.vatRate()) ?: o
        store.putOrder(rebased, o.updatedAt)
    }

    companion object {
        private const val TAG = "ChangeApplier"

        /** Folds pending ops over [base]. Entries whose op cannot be decoded are skipped. */
        fun rebase(base: Order?, entries: List<OutboxEntry>, vatRatePercent: Int): Order? =
            entries.fold(base) { acc, entry ->
                val op = runCatching { PosJson.decodeFromString(Op.serializer(), entry.op) }.getOrNull()
                if (op == null) acc else Optimistic.apply(acc, op, vatRatePercent) ?: acc
            }
    }
}
