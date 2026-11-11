package com.delve.pos.ui

import com.delve.pos.domain.Business
import com.delve.pos.domain.Order
import com.delve.pos.domain.OrderType
import com.delve.pos.domain.Payment
import com.delve.pos.domain.PaymentMethod
import com.delve.pos.domain.PosJson
import com.delve.pos.domain.methodsUsed
import com.delve.pos.ui.common.failureCode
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
