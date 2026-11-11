package com.delve.pos

import com.delve.pos.data.sync.LocalStore
import com.delve.pos.data.sync.NO_SEQ
import com.delve.pos.data.sync.OutboxEntry
import com.delve.pos.data.sync.OutboxState
import com.delve.pos.data.sync.StoredOrder
import com.delve.pos.domain.Business
import com.delve.pos.domain.ItemStatus
import com.delve.pos.domain.Module
import com.delve.pos.domain.Order
import com.delve.pos.domain.OrderItem
import com.delve.pos.domain.OrderType
import com.delve.pos.domain.PosJson
import com.delve.pos.domain.Product
import com.delve.pos.domain.Vertical
import com.delve.pos.domain.withTotals
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/** In-memory [LocalStore] (same contract as the Room one, no Android). */
class FakeStore : LocalStore {
    var seq = NO_SEQ
    val orders = linkedMapOf<String, StoredOrder>()
    val entities = linkedMapOf<Pair<String, String>, String>()
    val outbox = linkedMapOf<Long, OutboxEntry>()
    private var nextId = 1L
    private val mutex = Mutex()

    override suspend fun <T> tx(block: suspend () -> T): T = block()
    override suspend fun seq() = seq
    override suspend fun setSeq(seq: Long) { this.seq = seq }
    override suspend fun getOrder(id: String) = orders[id]
    override suspend fun putOrder(order: Order, serverUpdatedAt: Long) { orders[order.id] = StoredOrder(order, serverUpdatedAt) }
    override suspend fun deleteOrder(id: String) { orders.remove(id) }
    override suspend fun putEntity(kind: String, id: String, json: String) { entities[kind to id] = json }
    override suspend fun getEntity(kind: String, id: String) = entities[kind to id]
    override suspend fun deleteEntity(kind: String, id: String) { entities.remove(kind to id) }
    override suspend fun entities(kind: String) = entities.filterKeys { it.first == kind }.values.toList()
    override suspend fun clearData() { orders.clear(); entities.clear() }

    override suspend fun enqueue(entry: OutboxEntry): Long = mutex.withLock {
        val id = nextId++
        outbox[id] = entry.copy(id = id)
        id
    }
    override suspend fun pendingEntries(orderId: String?) =
        outbox.values.filter { it.state == OutboxState.Pending && (orderId == null || it.orderId == orderId) }.sortedBy { it.id }
    override suspend fun nextPending() = pendingEntries().firstOrNull()
    override suspend fun remove(id: Long) { outbox.remove(id) }
    override suspend fun markFailed(id: Long, error: String) { outbox[id] = outbox.getValue(id).copy(state = OutboxState.Failed, lastError = error) }
    override suspend fun beginAttempt(id: Long) { outbox[id] = outbox.getValue(id).let { it.copy(attempts = it.attempts + 1) } }
    override suspend fun recordError(id: Long, error: String) { outbox[id] = outbox.getValue(id).copy(lastError = error) }
}

object Fixtures {
    val business = Business(id = "b1", code = "DEMO", name = "Demo", vertical = Vertical.Restaurant, vatRatePercent = 18,
        modules = listOf(Module.Waiter, Module.Counter, Module.Kitchen))
    val chips = Product("p-chips", "c1", "Chips Kuku", 8_000, needsPrep = true)
    val soda = Product("p-soda", "c2", "Soda", 1_500, needsPrep = false)

    fun item(id: String, product: Product = chips, qty: Int = 1, status: ItemStatus = ItemStatus.Draft) =
        OrderItem(id, product.id, product.name, product.price, qty, status = status)

    fun order(id: String = "o1", updatedAt: Long = 100, vararg items: OrderItem) =
        Order(id = id, number = 7, type = OrderType.DineIn, tableId = "t1", staffId = "s1", items = items.toList(),
            createdAt = 50, updatedAt = updatedAt).withTotals(18)

    fun json(o: Order) = PosJson.encodeToString(Order.serializer(), o)
}
