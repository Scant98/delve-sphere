package com.delve.pos.domain

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

class OptimisticTest {
    private val chips = OpItem("i1", "p-chips", "Chips Kuku", 8_000, 2)
    private val soda = OpItem("i2", "p-soda", "Soda", 1_500, 1)
    private val create = Op.CreateOrder("o1", OrderType.DineIn, "t1", null, null, "s1", 1_000, listOf(chips, soda))

    private fun applyAll(vararg ops: Op, base: Order? = null) =
        ops.fold(base) { acc, op -> Optimistic.apply(acc, op, 18) }

    @Test fun `create makes a draft order with local totals`() {
        val o = applyAll(create)!!
        assertEquals(17_500L, o.total); assertEquals(Money.vat(17_500, 18), o.vat)
        assertTrue(o.items.all { it.status == ItemStatus.Draft }); assertEquals(0, o.number)
    }

    @Test fun `every op is idempotent`() {
        val ops = listOf(
            create, Op.AddItems("o1", listOf(OpItem("i3", "p-chips", "Chips Kuku", 8_000, 1))),
            Op.UpdateItem("o1", "i1", qty = 3), Op.Send("o1", 2_000, setOf("p-soda")), Op.Bill("o1"),
            Op.Pay("o1", "pay1", PaymentMethod.Cash, 10_000, null, "s1", 3_000, emptySet()),
            Op.SetItemStatus("o1", "i1", ItemStatus.Preparing),
        )
        val once = applyAll(*ops.toTypedArray())
        val twice = applyAll(*(ops + ops).toTypedArray())
        assertEquals(once, twice)
    }

    @Test fun `send moves drafts to new, or served for products that skip the kitchen`() {
        val o = applyAll(create, Op.Send("o1", 2_000, setOf("p-soda")))!!
        assertEquals(ItemStatus.New, o.items.first { it.id == "i1" }.status)
        assertEquals(ItemStatus.Served, o.items.first { it.id == "i2" }.status)
        assertEquals(2_000L, o.items.first().sentAt)
    }

    @Test fun `adding items to a billing order reopens it`() {
        val o = applyAll(create, Op.Bill("o1"), Op.AddItems("o1", listOf(OpItem("i9", "p-chips", "Chips Kuku", 8_000, 1))))!!
        assertEquals(OrderStatus.Open, o.status); assertEquals(25_500L, o.total)
    }

    @Test fun `full payment closes the order, partial does not, overpay is change`() {
        val partial = applyAll(create, Op.Pay("o1", "p1", PaymentMethod.MPesa, 5_000, "TX1", "s1", 3_000, emptySet()))!!
        assertEquals(OrderStatus.Open, partial.status); assertEquals(12_500L, partial.balance)
        val paid = applyAll(create, Op.Pay("o1", "p1", PaymentMethod.Cash, 20_000, null, "s1", 3_000, emptySet()))!!
        assertEquals(OrderStatus.Paid, paid.status); assertEquals(3_000L, paid.closedAt); assertEquals(2_500L, paid.change)
    }

    @Test fun `closed orders ignore further adds and payments`() {
        val paid = applyAll(create, Op.Pay("o1", "p1", PaymentMethod.Cash, 17_500, null, "s1", 3_000, emptySet()))!!
        assertEquals(paid, Optimistic.apply(paid, Op.AddItems("o1", listOf(chips.copy(id = "zz"))), 18))
        assertEquals(paid, Optimistic.apply(paid, Op.Pay("o1", "p2", PaymentMethod.Cash, 1, null, "s1", 4_000, emptySet()), 18))
    }

    @Test fun `void item removes it from the total, qty is at least 1`() {
        val o = applyAll(create, Op.UpdateItem("o1", "i2", voided = true), Op.UpdateItem("o1", "i1", qty = 0))!!
        assertEquals(8_000L, o.total); assertEquals(1, o.items.first { it.id == "i1" }.qty)
    }

    @Test fun `void order only without payments`() {
        assertEquals(OrderStatus.Void, applyAll(create, Op.VoidOrder("o1", "mistake", 5_000))!!.status)
        val paidPartly = applyAll(create, Op.Pay("o1", "p1", PaymentMethod.Cash, 100, null, "s1", 3_000, emptySet()), Op.VoidOrder("o1", null, 5_000))!!
        assertEquals(OrderStatus.Open, paidPartly.status)
    }

    @Test fun `item status only moves forward`() {
        val o = applyAll(create, Op.Send("o1", 1, emptySet()), Op.SetItemStatus("o1", "i1", ItemStatus.Ready), Op.SetItemStatus("o1", "i1", ItemStatus.Preparing))!!
        assertEquals(ItemStatus.Ready, o.items.first().status)
    }

    @Test fun `non create op on unknown order yields null`() {
        assertEquals(null, Optimistic.apply(null, Op.Bill("nope"), 18))
    }

    @Test fun `op json roundtrip`() {
        val op: Op = Op.Pay("o1", "p1", PaymentMethod.TigoPesa, 1_000, "REF", "s1", 1, setOf("a"))
        assertEquals(op, PosJson.decodeFromString(Op.serializer(), PosJson.encodeToString(Op.serializer(), op)))
    }

    @Test fun `requests carry client ids and match the endpoints`() {
        val r = create.request()
        assertEquals("POST", r.method); assertEquals("/orders", r.path)
        val body = Json.parseToJsonElement(r.body).jsonObject
        assertEquals("o1", body["id"]!!.jsonPrimitive.content); assertEquals("dine_in", body["type"]!!.jsonPrimitive.content)
        assertEquals("t1", body["tableId"]!!.jsonPrimitive.content)
        assertEquals(2, body["items"]!!.toString().split("\"id\"").size - 1)
        assertNotNull(body["items"])

        val pay = Op.Pay("o1", "pay1", PaymentMethod.MPesa, 5_000, "TX9", "s1", 1, emptySet()).request()
        assertEquals("/orders/o1/payments", pay.path)
        assertEquals("""{"id":"pay1","method":"mpesa","amount":5000,"reference":"TX9"}""", pay.body)
        val patch = Op.UpdateItem("o1", "i1", qty = 2).request()
        assertEquals("PATCH", patch.method); assertEquals("/orders/o1/items/i1", patch.path); assertEquals("""{"qty":2}""", patch.body)
        assertEquals("/orders/o1/items/i1/status", Op.SetItemStatus("o1", "i1", ItemStatus.Ready).request().path)
        assertEquals("""{"status":"ready"}""", Op.SetItemStatus("o1", "i1", ItemStatus.Ready).request().body)
        assertTrue(Op.Send("o1", 1, emptySet()).request().conflictMeansDone)
        assertTrue(!create.request().conflictMeansDone)
    }
}
