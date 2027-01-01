package com.delve.pos.data

import com.delve.pos.FakeStore
import com.delve.pos.Fixtures
import com.delve.pos.data.sync.EntityKind
import com.delve.pos.domain.ItemStatus
import com.delve.pos.domain.NewItem
import com.delve.pos.domain.Op
import com.delve.pos.domain.OrderStatus
import com.delve.pos.domain.OrderType
import com.delve.pos.domain.PaymentMethod
import com.delve.pos.domain.PosJson
import com.delve.pos.domain.Role
import com.delve.pos.domain.Session
import com.delve.pos.domain.Staff
import com.delve.pos.domain.Product
import com.delve.pos.domain.Business
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Test
import java.util.concurrent.atomic.AtomicInteger

class OrderCommandsTest {
    private lateinit var store: FakeStore
    private var paused = false
    private var role = Role.Waiter
    private val ids = AtomicInteger()
    private val kicks = AtomicInteger()
    private val sent = mutableListOf<Set<String>>()
    private lateinit var cmd: OrderCommands

    @Before fun setUp() {
        store = FakeStore()
        runBlocking {
            store.putEntity(EntityKind.Business, "b1", PosJson.encodeToString(Business.serializer(), Fixtures.business))
            listOf(Fixtures.chips, Fixtures.soda, Fixtures.soda.copy(id = "p-off", available = false)).forEach {
                store.putEntity(EntityKind.Product, it.id, PosJson.encodeToString(Product.serializer(), it))
            }
        }
        cmd = OrderCommands(store, { Session("t", Staff("s1", "W", "w", role), "b1", "DEMO", accessPaused = paused) }, now = { 1_000L + ids.get() },
            newId = { "id-${ids.incrementAndGet()}" }, onEnqueued = { kicks.incrementAndGet() }, onSending = { business, ids -> assertEquals("b1", business); sent += ids })
    }

    private fun <T> rejected(code: String, block: suspend () -> T) {
        try { runBlocking { block() }; fail("expected CommandRejected($code)") } catch (e: CommandRejected) { assertEquals(code, e.code) }
    }

    @Test fun `paused session refuses new orders and changes to recorded sales`() = runBlocking {
        val order = cmd.createOrder(OrderType.Counter, null, null, null, listOf(NewItem("p-chips")))
        paused = true
        rejected("suspended") { cmd.createOrder(OrderType.Counter, null, null, null, emptyList()) }
        rejected("suspended") { cmd.pay(order.id, PaymentMethod.Cash, 100) }
        rejected("suspended") { cmd.addItems(order.id, listOf(NewItem("p-soda"))) }
        assertEquals(order, store.orders[order.id]!!.order)
        assertEquals(1, store.outbox.size)
    }

    @Test fun `createOrder applies locally with totals, queues one outbox row and wakes the flusher`() = runBlocking {
        val o = cmd.createOrder(OrderType.DineIn, "t1", null, null, listOf(NewItem("p-chips", 2), NewItem("p-soda", 1, "baridi")))
        assertEquals(17_500L, o.total); assertEquals(store.orders[o.id]!!.order, o)
        val e = store.outbox.values.single()
        assertEquals("/orders", e.path); assertEquals(o.id, e.orderId); assertTrue(e.body.contains("\"id\":\"${o.id}\""))
        assertTrue(e.body.contains("baridi")); assertEquals(1, kicks.get())
        // client-generated ids on the order and on each item, snapshot of name/price taken locally
        assertTrue(o.items.all { it.id.startsWith("id-") }); assertEquals("Chips Kuku", o.items[0].name)
    }

    @Test fun `each command gets a fresh payment id, replays reuse the stored one`() = runBlocking {
        role = Role.Cashier
        val o = cmd.createOrder(OrderType.Counter, null, null, null, listOf(NewItem("p-chips")))
        cmd.pay(o.id, PaymentMethod.Cash, 3_000); cmd.pay(o.id, PaymentMethod.Cash, 3_000)
        val bodies = store.outbox.values.filter { it.path.endsWith("/payments") }.map { it.body }
        assertEquals(2, bodies.toSet().size) // two distinct payments...
        assertEquals(6_000L, store.orders[o.id]!!.order.paid) // ...and the stored bodies never change on retry (they are rows)
    }

    @Test fun `full cash payment closes the order locally`() = runBlocking {
        role = Role.Cashier
        val o = cmd.createOrder(OrderType.Counter, null, null, null, listOf(NewItem("p-chips")))
        cmd.pay(o.id, PaymentMethod.Cash, 10_000)
        val local = store.orders[o.id]!!.order
        assertEquals(OrderStatus.Paid, local.status); assertEquals(2_000L, local.paid - local.total)
    }

    @Test fun `a split payment records every part in order and closes the order`() = runBlocking {
        role = Role.Cashier
        val o = cmd.createOrder(OrderType.Counter, null, null, null, listOf(NewItem("p-chips")))
        cmd.paySplit(o.id, listOf(PayPart(PaymentMethod.MPesa, 5_000, "TX1"), PayPart(PaymentMethod.Cash, 5_000)))
        val local = store.orders[o.id]!!.order
        assertEquals(OrderStatus.Paid, local.status)
        assertEquals(listOf("mpesa" to 5_000L, "cash" to 5_000L), local.payments.map { it.method.id to it.amount })
        assertEquals(2_000L, local.paid - local.total) // change, from the cash
        assertEquals(2, store.outbox.values.count { it.path.endsWith("/payments") })
    }

    @Test fun `a split payment that is refused records none of its parts`() = runBlocking {
        role = Role.Cashier
        val o = cmd.createOrder(OrderType.Counter, null, null, null, listOf(NewItem("p-chips")))
        rejected("overpay") { cmd.paySplit(o.id, listOf(PayPart(PaymentMethod.MPesa, 5_000, "TX1"), PayPart(PaymentMethod.Card, 3_001, "C1"))) }
        rejected("order_closed") { cmd.paySplit(o.id, listOf(PayPart(PaymentMethod.MPesa, 8_000, "TX1"), PayPart(PaymentMethod.Cash, 1_000))) }
        rejected("invalid") { cmd.paySplit(o.id, emptyList()) }
        assertEquals(o, store.orders[o.id]!!.order)
        assertEquals(1, store.outbox.size)
    }

    @Test fun `tells the printing which lines went to the kitchen, once`() = runBlocking {
        val o = cmd.createOrder(OrderType.DineIn, "t1", null, null, listOf(NewItem("p-chips")))
        assertEquals(emptyList<Set<String>>(), sent)
        cmd.sendToKitchen(o.id); cmd.requestBill(o.id)
        assertEquals(listOf(o.items.map { it.id }.toSet()), sent)
        cmd.addItemAndSend(o.id, NewItem("p-soda"))
        assertEquals(1, sent[1].size); assertFalse(sent[1].single() in sent[0]); assertEquals(2, sent.size)
    }

    @Test fun `the cashier's typed line goes to the kitchen in the same step`() = runBlocking {
        role = Role.Cashier
        val o = cmd.createOrder(OrderType.Counter, null, null, null, listOf(NewItem("p-chips")))
        cmd.addItemAndSend(o.id, NewItem(null, customName = " Cake ", customPrice = 45_000))
        val line = store.orders[o.id]!!.order.items.last()
        assertEquals(listOf("Cake", 45_000L, ItemStatus.New, null), listOf(line.name, line.unitPrice, line.status, line.productId))
        val body = store.outbox.values.last().body!!
        assertTrue(body, "\"custom\":{\"name\":\"Cake\",\"price\":45000}" in body && "\"send\":true" in body)
        rejected("invalid") { cmd.addItemAndSend(o.id, NewItem(null, customName = " ", customPrice = 5)) }
    }

    @Test fun `validation mirrors the server`() {
        rejected("invalid") { cmd.createOrder(OrderType.DineIn, null, null, null, emptyList()) }
        rejected("not_found") { cmd.createOrder(OrderType.Counter, null, null, null, listOf(NewItem("nope"))) }
        rejected("product_unavailable") { cmd.createOrder(OrderType.Counter, null, null, null, listOf(NewItem("p-off"))) }
        rejected("invalid") { cmd.createOrder(OrderType.Counter, null, null, null, listOf(NewItem("p-chips", 0))) }
        rejected("not_found") { cmd.requestBill("ghost") }
        assertTrue(store.outbox.isEmpty()) // nothing queued by rejected commands
    }

    @Test fun `waiters cannot pay or void, non cash cannot overpay, closed orders reject`() = runBlocking {
        val o = cmd.createOrder(OrderType.Counter, null, null, null, listOf(NewItem("p-chips")))
        rejected("forbidden") { cmd.pay(o.id, PaymentMethod.Cash, 8_000) }
        rejected("forbidden") { cmd.voidOrder(o.id) }
        role = Role.Cashier
        rejected("overpay") { cmd.pay(o.id, PaymentMethod.MPesa, 9_000, "TX") }
        cmd.pay(o.id, PaymentMethod.MPesa, 8_000, "TX1")
        rejected("order_closed") { cmd.addItems(o.id, listOf(NewItem("p-soda"))) }
        rejected("order_closed") { cmd.pay(o.id, PaymentMethod.Cash, 1) }
    }

    @Test fun `a payment channel the business switched off is rejected locally`() = runBlocking {
        store.putEntity(EntityKind.Business, "b1", PosJson.encodeToString(Business.serializer(), Fixtures.business.copy(paymentMethods = listOf("cash", "mpesa"))))
        role = Role.Cashier
        val o = cmd.createOrder(OrderType.Counter, null, null, null, listOf(NewItem("p-chips")))
        rejected("method_disabled") { cmd.pay(o.id, PaymentMethod.Card, 8_000, "SLIP") }
        cmd.pay(o.id, PaymentMethod.MPesa, 8_000, "TX1")
        assertEquals(OrderStatus.Paid, store.orders[o.id]!!.order.status)
    }

    @Test fun `send, bill and item status flow`() = runBlocking {
        val o = cmd.createOrder(OrderType.DineIn, "t1", null, null, listOf(NewItem("p-chips"), NewItem("p-soda")))
        cmd.sendToKitchen(o.id)
        var items = store.orders[o.id]!!.order.items
        assertEquals(ItemStatus.New, items[0].status); assertEquals(ItemStatus.Served, items[1].status) // drinks skip the kitchen
        rejected("nothing_to_send") { cmd.sendToKitchen(o.id) }
        rejected("forbidden") { cmd.setItemStatus(o.id, items[0].id, ItemStatus.Ready) } // waiter can't mark ready
        role = Role.Kitchen
        cmd.setItemStatus(o.id, items[0].id, ItemStatus.Preparing)
        cmd.setItemStatus(o.id, items[0].id, ItemStatus.Ready)
        rejected("invalid") { cmd.setItemStatus(o.id, items[0].id, ItemStatus.Preparing) } // no going back
        role = Role.Waiter
        cmd.requestBill(o.id)
        assertEquals(OrderStatus.Billing, store.orders[o.id]!!.order.status)
        items = store.orders[o.id]!!.order.items
        assertEquals(ItemStatus.Ready, items[0].status)
    }

    @Test fun `waiters may only edit drafts, managers anything not served`() = runBlocking {
        val o = cmd.createOrder(OrderType.DineIn, "t1", null, null, listOf(NewItem("p-chips")))
        val itemId = o.items.single().id
        cmd.updateItem(o.id, itemId, qty = 3); assertEquals(24_000L, store.orders[o.id]!!.order.total)
        cmd.sendToKitchen(o.id)
        rejected("forbidden") { cmd.voidItem(o.id, itemId) }
        role = Role.Manager
        cmd.voidItem(o.id, itemId); assertEquals(0L, store.orders[o.id]!!.order.total)
    }

    @Test fun `discount is for cashiers only, before any payment and within the subtotal, and zero clears it`() = runBlocking {
        val o = cmd.createOrder(OrderType.Counter, null, null, null, listOf(NewItem("p-chips", 2))) // 16,000
        rejected("forbidden") { cmd.setDiscount(o.id, 1_600) } // waiter
        role = Role.Cashier
        rejected("invalid") { cmd.setDiscount(o.id, 16_001) }
        rejected("invalid") { cmd.setDiscount(o.id, -1) }
        rejected("not_found") { cmd.setDiscount("ghost", 1) }
        cmd.setDiscount(o.id, 1_600, "  regular  ")
        var local = store.orders[o.id]!!.order
        assertEquals(1_600L, local.discount); assertEquals(16_000L, local.subtotal); assertEquals(14_400L, local.total); assertEquals("regular", local.discountReason)
        val e = store.outbox.values.last()
        assertEquals("POST", e.method); assertEquals("/orders/${o.id}/discount", e.path); assertEquals("""{"amount":1600,"reason":"regular"}""", e.body)
        cmd.setDiscount(o.id, 0, "ignored with zero")
        local = store.orders[o.id]!!.order
        assertEquals(0L, local.discount); assertEquals(null, local.discountReason); assertEquals(16_000L, local.total)
        assertEquals("""{"amount":0}""", store.outbox.values.last().body)
        cmd.pay(o.id, PaymentMethod.Cash, 1_000)
        rejected("has_payments") { cmd.setDiscount(o.id, 500) }
        cmd.pay(o.id, PaymentMethod.Cash, 15_000)
        rejected("order_closed") { cmd.setDiscount(o.id, 500) }
    }

    @Test fun `a discounted order is paid in full at the discounted total`() = runBlocking {
        role = Role.Manager
        val o = cmd.createOrder(OrderType.Counter, null, null, null, listOf(NewItem("p-chips", 2)))
        cmd.setDiscount(o.id, 1_600, null) // 10 %
        cmd.pay(o.id, PaymentMethod.Cash, 14_400)
        val local = store.orders[o.id]!!.order
        assertEquals(OrderStatus.Paid, local.status); assertEquals(14_400L, local.paid); assertEquals(0L, local.paid - local.total)
    }

    @Test fun `queued ops decode back to the same command (basis of rebase)`() = runBlocking {
        val o = cmd.createOrder(OrderType.Counter, null, "Asha", null, listOf(NewItem("p-chips")))
        val op = PosJson.decodeFromString(Op.serializer(), store.outbox.values.single().op)
        assertTrue(op is Op.CreateOrder && op.customerName == "Asha" && op.orderId == o.id)
    }
}
