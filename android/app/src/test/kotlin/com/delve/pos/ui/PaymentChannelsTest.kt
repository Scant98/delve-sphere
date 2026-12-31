package com.delve.pos.ui

import com.delve.pos.domain.Business
import com.delve.pos.domain.Order
import com.delve.pos.domain.OrderType
import com.delve.pos.domain.Payment
import com.delve.pos.domain.PaymentMethod
import com.delve.pos.domain.PosJson
import com.delve.pos.domain.methodsUsed
import com.delve.pos.ui.common.failureCode
import com.delve.pos.ui.counter.DaySummaryText
import com.delve.pos.ui.counter.PayCheck
import com.delve.pos.ui.counter.PayError
import com.delve.pos.ui.counter.PayMath
import com.delve.pos.ui.counter.methodLabel
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class PaymentChannelsTest {
    private fun business(json: String) = PosJson.decodeFromString(Business.serializer(), """{"id":"b","code":"DEMO","name":"Demo","vertical":"retail"$json}""")

    @Test fun enabledMethodsKeepTheBusinessOrder() {
        val b = business(""","paymentMethods":["mpesa","cash","card"]""")
        assertEquals(listOf(PaymentMethod.MPesa, PaymentMethod.Cash, PaymentMethod.Card), b.enabledMethods)
    }

    @Test fun olderServerWithoutTheFieldOrAnEmptyListMeansAllSix() {
        assertEquals(PaymentMethod.entries.toList(), business("").enabledMethods)
        assertEquals(PaymentMethod.entries.toList(), business(""","paymentMethods":[]""").enabledMethods)
    }

    @Test fun unknownAndDuplicateIdsAreIgnoredAndNeverBreakDecoding() {
        assertEquals(listOf(PaymentMethod.Cash, PaymentMethod.HaloPesa), business(""","paymentMethods":["cash","bank","halopesa","cash"]""").enabledMethods)
        assertEquals(PaymentMethod.entries.toList(), business(""","paymentMethods":["bank"]""").enabledMethods)
    }

    private val own = """,
        "paymentMethods":["cash","mpesa","u-1"],"payMethods":[{"id":"cash","needsRef":false,"on":true},{"id":"mpesa","name":"Lipa kwa M-Pesa","needsRef":true,"on":true},
        {"id":"card","needsRef":true,"on":false},{"id":"u-1","name":"CRDB Lipa","needsRef":false,"on":true},{"id":"u-2","name":"Old bank","needsRef":true,"on":false,"removed":true}]"""

    @Test fun theBusinessNamesItsMethodsAndAddsItsOwn() {
        val b = business(own); val lipa = PaymentMethod("u-1"); val old = PaymentMethod("u-2")
        assertEquals(listOf(PaymentMethod.Cash, PaymentMethod.MPesa, lipa), b.enabledMethods)
        val label = { m: PaymentMethod -> b.methodLabel(m) { "std" } }
        assertEquals(listOf("std", "Lipa kwa M-Pesa", "CRDB Lipa", "Old bank", "u-9"), listOf(PaymentMethod.Cash, PaymentMethod.MPesa, lipa, old, PaymentMethod("u-9")).map(label))
        assertEquals(listOf(false, true, false, true), listOf(PaymentMethod.Cash, PaymentMethod.MPesa, lipa, PaymentMethod("u-9")).map(b::asksReference))
        // kept as it is through the local store
        assertEquals(b, PosJson.decodeFromString(Business.serializer(), PosJson.encodeToString(Business.serializer(), b)))
    }

    @Test fun aMethodWithoutTransactionIdStillCannotExceedTheBalance() {
        val lipa = PaymentMethod("u-1")
        assertEquals(PayCheck.Valid(500, 0, 0), PayMath.check(lipa, 500, "", 500, needsRef = false))
        assertEquals(PayCheck.Invalid(PayError.Overpay), PayMath.check(lipa, 501, "", 500, needsRef = false))
        assertEquals(PayCheck.Invalid(PayError.ReferenceRequired), PayMath.check(lipa, 500, "", 500))
        assertEquals(PayCheck.Invalid(PayError.MethodRequired), PayMath.check(null, 500, "R1", 500))
    }

    @Test fun aPaymentByAnUnknownMethodDecodesAndCountsInTheDay() {
        val json = """{"id":"p","method":"0b6c","amount":700,"staffId":"s","createdAt":1}"""
        val p = PosJson.decodeFromString(Payment.serializer(), json)
        assertEquals(PaymentMethod("0b6c"), p.method); assertEquals(json, PosJson.encodeToString(Payment.serializer(), p))
        val order = Order(id = "o", type = OrderType.Counter, staffId = "s", payments = listOf(p, p.copy(method = PaymentMethod.Card)))
        assertEquals(listOf(PaymentMethod.Card, PaymentMethod("0b6c")), DaySummaryText.takingsByMethod(listOf(order)).keys.toList())
    }

    @Test fun methodsUsedListsEachModeOnceInPaymentOrder() {
        fun pay(m: PaymentMethod) = Payment("p${m.id}${System.nanoTime()}", m, 1_000)
        val order = Order(id = "o", type = OrderType.Counter, staffId = "s")
        assertEquals(emptyList<PaymentMethod>(), order.methodsUsed)
        assertEquals(listOf(PaymentMethod.MPesa), order.copy(payments = listOf(pay(PaymentMethod.MPesa))).methodsUsed)
        val split = order.copy(payments = listOf(pay(PaymentMethod.MPesa), pay(PaymentMethod.Cash), pay(PaymentMethod.MPesa)))
        assertEquals(listOf(PaymentMethod.MPesa, PaymentMethod.Cash), split.methodsUsed)
    }

    @Test fun failureCodeIsReadFromTheStoredOutboxError() {
        assertEquals("method_disabled", failureCode("409 method_disabled: Card payments are disabled"))
        assertEquals("overpay", failureCode("409 overpay: Amount exceeds the balance of 500"))
        assertNull(failureCode(null)); assertNull(failureCode("timeout")); assertNull(failureCode("503 busy"))
    }
}
