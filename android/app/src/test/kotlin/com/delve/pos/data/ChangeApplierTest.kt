package com.delve.pos.data

import com.delve.pos.FakeStore
import com.delve.pos.Fixtures
import com.delve.pos.data.sync.ChangeApplier
import com.delve.pos.data.sync.EntityKind
import com.delve.pos.data.sync.OutboxEntry
import com.delve.pos.domain.ChangeEvent
import com.delve.pos.domain.ItemStatus
import com.delve.pos.domain.Op
import com.delve.pos.domain.OpItem
import com.delve.pos.domain.Order
import com.delve.pos.domain.OrderStatus
import com.delve.pos.domain.OrderType
import com.delve.pos.domain.PosJson
import com.delve.pos.domain.Snapshot
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.JsonElement
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

class ChangeApplierTest {
    private lateinit var store: FakeStore
    private lateinit var applier: ChangeApplier

    @Before fun setUp() { store = FakeStore(); applier = ChangeApplier(store) }

    private fun orderJson(o: Order): JsonElement = PosJson.encodeToJsonElement(Order.serializer(), o)
    private fun event(seq: Long, o: Order, action: String = "items_added") =
        ChangeEvent(seq, "order.upserted", "order", o.id, action, orderJson(o), 1)
    private fun snapshot(seq: Long, vararg orders: Order) = Snapshot(seq, 1, Fixtures.business, categories = emptyList(), products = listOf(Fixtures.chips, Fixtures.soda), orders = orders.toList())
    private fun apply(e: ChangeEvent) = runBlocking { applier.applyEvent(e) }

    @Test fun `snapshot replaces local state and records seq`() = runBlocking {
        store.putOrder(Fixtures.order("stale"), 1)
        applier.applySnapshot(snapshot(40, Fixtures.order("o1", 100, Fixtures.item("i1"))))
        assertEquals(setOf("o1"), store.orders.keys); assertEquals(40L, store.seq)
        assertNotNull(store.entities[EntityKind.Business to "b1"]); assertEquals(2, store.entities(EntityKind.Product).size)
    }

    @Test fun `events apply in order and advance seq`() {
        assertTrue(apply(event(5, Fixtures.order("o1", 100, Fixtures.item("i1")))))
        assertTrue(apply(event(9, Fixtures.order("o1", 200, Fixtures.item("i1"), Fixtures.item("i2")))))
        assertEquals(9L, store.seq); assertEquals(2, store.orders["o1"]!!.order.items.size)
    }

    @Test fun `applying the same or an older event again is a no-op (idempotent)`() {
        val v1 = Fixtures.order("o1", 100, Fixtures.item("i1")); val v2 = Fixtures.order("o1", 200, Fixtures.item("i1"), Fixtures.item("i2"))
        assertTrue(apply(event(5, v1))); assertTrue(apply(event(6, v2)))
        assertFalse(apply(event(6, v2)))           // duplicate delivery after reconnect
        assertFalse(apply(event(5, v1)))           // replay of an older one must not roll back
        assertEquals(6L, store.seq); assertEquals(v2, store.orders["o1"]!!.order)
    }

    @Test fun `a stale server version never overwrites a newer one even with higher seq`() {
        apply(event(5, Fixtures.order("o1", 300, Fixtures.item("i1"), Fixtures.item("i2"))))
        apply(event(6, Fixtures.order("o1", 200, Fixtures.item("i1"))))
        assertEquals(2, store.orders["o1"]!!.order.items.size); assertEquals(6L, store.seq)
    }

    @Test fun `deleted and non-order entities`() {
        store.seq = 1
        apply(ChangeEvent(2, "product.upserted", "product", "p-chips", null, PosJson.encodeToJsonElement(com.delve.pos.domain.Product.serializer(), Fixtures.chips.copy(price = 9_000)), 1))
        assertEquals(9_000L, PosJson.decodeFromString(com.delve.pos.domain.Product.serializer(), store.entities[EntityKind.Product to "p-chips"]!!).price)
        apply(ChangeEvent(3, "product.deleted", "product", "p-chips", null, null, 1))
        assertNull(store.entities[EntityKind.Product to "p-chips"])
        apply(ChangeEvent(4, "order.deleted", "order", "ghost", null, null, 1)) // unknown: no crash
        apply(ChangeEvent(5, "weird.upserted", "weird", "x", null, null, 1))    // unknown entity: ignored, seq still advances
        assertEquals(5L, store.seq)
    }

    @Test fun `an undecodable event is skipped but does not wedge the stream`() {
        assertTrue(apply(ChangeEvent(3, "order.upserted", "order", "o1", "created", kotlinx.serialization.json.JsonPrimitive("garbage"), 1)))
        assertEquals(3L, store.seq); assertTrue(store.orders.isEmpty())
    }

    // ---- rebase: unsynced local work survives server updates ----

    private fun enqueue(op: Op) = runBlocking {
        store.enqueue(OutboxEntry(method = "POST", path = "/x", body = "{}", createdAt = 1, orderId = op.orderId, op = PosJson.encodeToString(Op.serializer(), op), conflictMeansDone = false))
    }

    @Test fun `server event keeps still-pending local ops on top (no flicker for offline work)`() {
        runBlocking { applier.applySnapshot(snapshot(10, Fixtures.order("o1", 100, Fixtures.item("i1")))) }
        enqueue(Op.AddItems("o1", listOf(OpItem("local-i2", "p-soda", "Soda", 1_500, 2))))
        // someone else changes the order meanwhile
        apply(event(11, Fixtures.order("o1", 150, Fixtures.item("i1", qty = 3)), "item_updated"))
        val items = store.orders["o1"]!!.order.items
        assertEquals(listOf("i1", "local-i2"), items.map { it.id }); assertEquals(3, items[0].qty)
        assertEquals(3 * 8_000L + 2 * 1_500L, store.orders["o1"]!!.order.total)
    }

    @Test fun `once the server version contains the op it is not duplicated`() {
        enqueue(Op.AddItems("o1", listOf(OpItem("i2", "p-soda", "Soda", 1_500, 1))))
        // entry still pending (HTTP response not processed yet) but the SSE event already carries it
        apply(event(5, Fixtures.order("o1", 200, Fixtures.item("i1"), Fixtures.item("i2", Fixtures.soda))))
        assertEquals(2, store.orders["o1"]!!.order.items.size)
    }

    @Test fun `snapshot keeps orders that only exist locally (pending create) and re-applies pending ops`() {
        enqueue(Op.CreateOrder("local-1", OrderType.Counter, null, null, null, "s1", 5, listOf(OpItem("li1", "p-soda", "Soda", 1_500, 1))))
        enqueue(Op.Send("local-1", 6, setOf("p-soda")))
        runBlocking { applier.applySnapshot(snapshot(20, Fixtures.order("o1", 100, Fixtures.item("i1")))) }
        assertEquals(setOf("o1", "local-1"), store.orders.keys)
        val local = store.orders["local-1"]!!
        assertEquals(0L, local.serverUpdatedAt); assertEquals(ItemStatus.Served, local.order.items.single().status)
        assertEquals(20L, store.seq)
    }

    @Test fun `snapshot drops orders that vanished on the server when nothing is pending`() {
        runBlocking { applier.applySnapshot(snapshot(1, Fixtures.order("gone", 1))) }
        runBlocking { applier.applySnapshot(snapshot(2)) }
        assertTrue(store.orders.isEmpty())
    }

    @Test fun `command response applies only when not older than what we hold`() = runBlocking {
        applier.applySnapshot(snapshot(10, Fixtures.order("o1", 500, Fixtures.item("i1"), Fixtures.item("i2"))))
        applier.applyOrderResponse(Fixtures.order("o1", 400, Fixtures.item("i1")))
        assertEquals(2, store.orders["o1"]!!.order.items.size)
        applier.applyOrderResponse(Fixtures.order("o1", 600, Fixtures.item("i1")).copy(status = OrderStatus.Billing))
        assertEquals(OrderStatus.Billing, store.orders["o1"]!!.order.status)
    }
}
