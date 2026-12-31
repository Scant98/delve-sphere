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
            Op.SetDiscount("o1", 500, "regular"),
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

    @Test fun `an add that is also sent goes to the kitchen at once, drinks are served`() {
        val o = applyAll(create, Op.AddItems("o1", listOf(OpItem("i21", "p-chips", "Chips Kuku", 8_000, 1), OpItem("i22", "p-soda", "Soda", 1_500, 1)), SendNow(4_000, setOf("p-soda"))))!!
        assertEquals(ItemStatus.New, o.items.first { it.id == "i21" }.status)
        assertEquals(ItemStatus.Served, o.items.first { it.id == "i22" }.status)
    }

    @Test fun `a sent add leaves the other drafts alone`() {
        val o = applyAll(create, Op.AddItems("o1", listOf(OpItem("i21", "p-chips", "Chips Kuku", 8_000, 1))), Op.AddItems("o1", listOf(OpItem("i22", "p-soda", "Soda", 1_500, 1)), SendNow(4_000, setOf("p-soda"))))!!
        assertEquals(ItemStatus.Draft, o.items.first { it.id == "i21" }.status)
        assertEquals(ItemStatus.Served, o.items.first { it.id == "i22" }.status)
    }

    @Test fun `an add says in its request whether it is also sent`() {
        assertTrue(Op.AddItems("o1", listOf(OpItem("i21", "p-chips", "Chips Kuku", 8_000, 1)), SendNow(4_000, emptySet())).request().body.contains("\"send\":true"))
        assertTrue(!Op.AddItems("o1", listOf(OpItem("i21", "p-chips", "Chips Kuku", 8_000, 1))).request().body.contains("send"))
    }

    @Test fun `a typed line is a draft with its name and price, and says so in its request`() {
        val o = applyAll(create, Op.AddItems("o1", listOf(OpItem("i31", null, "Juice special", 3_000, 2))))!!
        val line = o.items.first { it.id == "i31" }
        assertEquals(null, line.productId)
        assertEquals(ItemStatus.Draft, line.status)
        assertEquals(3_000L, line.unitPrice)
        assertTrue(Op.AddItems("o1", listOf(OpItem("i31", null, "Juice special", 3_000, 2))).request().body.contains("\"custom\":{\"name\":\"Juice special\",\"price\":3000}"))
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

    @Test fun `discount lowers the total, vat follows, zero clears it, items shrinking clamp it, payments freeze it`() {
        val d = applyAll(create, Op.SetDiscount("o1", 1_750, "regular"))!!
        assertEquals(17_500L, d.subtotal); assertEquals(1_750L, d.discount); assertEquals(15_750L, d.total)
        assertEquals(Money.vat(15_750, 18), d.vat); assertEquals("regular", d.discountReason)
        val cleared = Optimistic.apply(d, Op.SetDiscount("o1", 0, null), 18)!!
        assertEquals(0L, cleared.discount); assertEquals(null, cleared.discountReason); assertEquals(17_500L, cleared.total)
        // the chips (16,000) get voided: a 17,000 discount is clamped to the new 1,500 subtotal, as the server does
        val big = applyAll(create, Op.SetDiscount("o1", 17_000, null), Op.UpdateItem("o1", "i1", voided = true))!!
        assertEquals(1_500L, big.subtotal); assertEquals(1_500L, big.discount); assertEquals(0L, big.total)
        // not after a payment, not on a closed order
        val paidPartly = applyAll(create, Op.Pay("o1", "p1", PaymentMethod.Cash, 100, null, "s1", 3_000, emptySet()), Op.SetDiscount("o1", 500, null))!!
        assertEquals(0L, paidPartly.discount); assertEquals(17_500L, paidPartly.total)
        // paying a discounted order closes it at the discounted total
        val paid = applyAll(create, Op.SetDiscount("o1", 1_750, null), Op.Pay("o1", "p1", PaymentMethod.Cash, 15_750, null, "s1", 3_000, emptySet()))!!
        assertEquals(OrderStatus.Paid, paid.status); assertEquals(0L, paid.change)
    }

    @Test fun `discount request, and orders from an older server default subtotal to the lines`() {
        val r = Op.SetDiscount("o1", 1_750, "regular").request()
        assertEquals("POST", r.method); assertEquals("/orders/o1/discount", r.path)
        assertEquals("""{"amount":1750,"reason":"regular"}""", r.body); assertTrue(!r.conflictMeansDone)
        assertEquals("""{"amount":0}""", Op.SetDiscount("o1", 0).request().body)
        val op: Op = Op.SetDiscount("o1", 5, "x")
        assertEquals(op, PosJson.decodeFromString(Op.serializer(), PosJson.encodeToString(Op.serializer(), op)))

        val old = PosJson.decodeFromString(Order.serializer(), """{"id":"o","type":"counter","staffId":"s","items":[
            {"id":"i","productId":"p","name":"Chips","unitPrice":8000,"qty":2},{"id":"v","productId":"p","name":"X","unitPrice":999,"qty":1,"voided":true}],
            "total":16000,"vat":2441,"paid":0}""")
        assertEquals(16_000L, old.subtotal); assertEquals(0L, old.discount); assertEquals(null, old.discountReason); assertEquals(16_000L, old.total)
        val new = PosJson.decodeFromString(Order.serializer(), """{"id":"o","type":"counter","staffId":"s","items":[],"subtotal":5000,"discount":500,"discountReason":"vip","total":4500}""")
        assertEquals(5_000L, new.subtotal); assertEquals(500L, new.discount); assertEquals("vip", new.discountReason)
        val receipt = PosJson.decodeFromString(Receipt.serializer(), """{"business":{"name":"B"},"receiptNo":1,"number":1,"issuedAt":0,
            "lines":[{"name":"Chips","qty":2,"unitPrice":8000,"lineTotal":16000}],"total":16000,"vat":2441,"net":13559,"vatRatePercent":18}""")
        assertEquals(16_000L, receipt.subtotal); assertEquals(0L, receipt.discount)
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
