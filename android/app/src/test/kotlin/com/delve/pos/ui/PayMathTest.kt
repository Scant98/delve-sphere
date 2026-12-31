package com.delve.pos.ui

import com.delve.pos.domain.PaymentMethod
import com.delve.pos.ui.counter.PayCheck
import com.delve.pos.ui.counter.PayError
import com.delve.pos.ui.counter.PayMath
import com.delve.pos.ui.counter.SplitRow
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PayMathTest {
    @Test fun cashMayExceedBalanceAndYieldsChange() {
        val r = PayMath.check(PaymentMethod.Cash, 20_000, "", balance = 12_500) as PayCheck.Valid
        assertEquals(20_000, r.amount); assertEquals(7_500, r.change); assertEquals(0, r.remaining)
    }

    @Test fun partialCashLeavesRemainingNoChange() {
        val r = PayMath.check(PaymentMethod.Cash, 5_000, "", balance = 12_500) as PayCheck.Valid
        assertEquals(0, r.change); assertEquals(7_500, r.remaining)
    }

    @Test fun nonCashNeedsReferenceAndCannotOverpay() {
        assertEquals(PayCheck.Invalid(PayError.ReferenceRequired), PayMath.check(PaymentMethod.MPesa, 5_000, "  ", 12_500))
        assertEquals(PayCheck.Invalid(PayError.Overpay), PayMath.check(PaymentMethod.Card, 12_501, "X1", 12_500))
        val ok = PayMath.check(PaymentMethod.TigoPesa, 12_500, "TXN9", 12_500) as PayCheck.Valid
        assertEquals(0, ok.remaining); assertEquals(0, ok.change)
    }

    private fun row(m: PaymentMethod, amount: Long, ref: String = "") = SplitRow(m, amount, ref, needsRef = !m.isCash)

    @Test fun splitAddsUpAndTakesCashLast() {
        val r = PayMath.split(listOf(row(PaymentMethod.Cash, 5_000), row(PaymentMethod.MPesa, 7_500, "TX1"), row(PaymentMethod.Card, 0)), 12_500)
        assertTrue(r.ready); assertEquals(listOf("mpesa", "cash"), r.parts.map { it.method.id }); assertEquals(12_500, r.given)
        assertEquals(0, r.change); assertEquals(0, r.remaining)
    }

    @Test fun splitGivesChangeOnlyFromCash() {
        assertEquals(2_500, PayMath.split(listOf(row(PaymentMethod.MPesa, 5_000, "T"), row(PaymentMethod.Cash, 10_000)), 12_500).change)
        assertTrue(PayMath.split(listOf(row(PaymentMethod.MPesa, 10_000, "T"), row(PaymentMethod.Card, 5_000, "C")), 12_500).over)
        val covered = PayMath.split(listOf(row(PaymentMethod.MPesa, 12_500, "T"), row(PaymentMethod.Cash, 1_000)), 12_500)
        assertTrue(covered.over); assertFalse(covered.ready); assertEquals(0, covered.change)
    }

    @Test fun splitNeedsAnAmountAndTheReferences() {
        assertFalse(PayMath.split(listOf(row(PaymentMethod.Cash, 0), row(PaymentMethod.MPesa, 0)), 12_500).ready)
        val noRef = PayMath.split(listOf(row(PaymentMethod.Cash, 5_000), row(PaymentMethod.MPesa, 7_500)), 12_500)
        assertTrue(noRef.refMissing); assertFalse(noRef.ready)
        val part = PayMath.split(listOf(row(PaymentMethod.Cash, 5_000)), 12_500)
        assertTrue(part.ready); assertEquals(7_500, part.remaining)
    }

    @Test fun splitWaitsWhileAMethodInItIsSwitchedOff() {
        val rows = listOf(row(PaymentMethod.Cash, 5_000), row(PaymentMethod.MPesa, 7_500, "TX1").copy(on = false))
        val r = PayMath.split(rows, 12_500); assertFalse(r.ready); assertEquals(12_500, r.given)
        assertTrue(PayMath.split(listOf(rows[0], rows[1].copy(amount = 0)), 12_500).ready)
    }

    @Test fun zeroAmountIsInvalid() {
        assertEquals(PayCheck.Invalid(PayError.AmountRequired), PayMath.check(PaymentMethod.Cash, 0, "", 100))
    }

    @Test fun splitMpesaThenCashWithChange() {
        // 17,500 bill: M-Pesa 10,000 (ref), then the balance is 7,500 and the customer hands over 10,000 cash.
        val first = PayMath.check(PaymentMethod.MPesa, 10_000, "QJK123", balance = 17_500) as PayCheck.Valid
        assertEquals(7_500, first.remaining)
        val second = PayMath.check(PaymentMethod.Cash, 10_000, "", balance = first.remaining) as PayCheck.Valid
        assertEquals(2_500, second.change); assertEquals(0, second.remaining)
    }

    @Test fun keypadAppendsWithoutLeadingZerosAndCaps() {
        assertEquals("", PayMath.append("", "0"))
        assertEquals("", PayMath.append("", "00"))
        assertEquals("500", PayMath.append("5", "00"))
        assertEquals("1000", PayMath.append("10", "00"))
        assertEquals("123456789", PayMath.append("12345678", "9"))
        assertEquals("123456789", PayMath.append("123456789", "0")) // capped at 9 digits
        assertEquals("12", PayMath.backspace("123")); assertEquals("", PayMath.backspace(""))
        assertEquals(0, PayMath.parse("")); assertEquals(1_500, PayMath.parse("1500"))
    }

    @Test fun defaultAmountIsTheBalance() {
        assertEquals("7500", PayMath.defaultAmount(7_500)); assertEquals("", PayMath.defaultAmount(0))
    }

    @Test fun discountPercentRoundsHalfUp() {
        // SPEC section 3: amount = round(subtotal * pct / 100), half up, integers only
        assertEquals(875, PayMath.percentOf(17_500, 5)); assertEquals(1_750, PayMath.percentOf(17_500, 10))
        assertEquals(2_625, PayMath.percentOf(17_500, 15)); assertEquals(3_500, PayMath.percentOf(17_500, 20))
        assertEquals(1, PayMath.percentOf(10, 5)) // 0.5 -> 1
        assertEquals(2, PayMath.percentOf(30, 5)) // 1.5 -> 2
        assertEquals(1, PayMath.percentOf(5, 15)) // 0.75 -> 1
        assertEquals(1, PayMath.percentOf(9, 15)) // 1.35 -> 1
        assertEquals(0, PayMath.percentOf(1, 5)) // 0.05 -> 0
        assertEquals(0, PayMath.percentOf(0, 20))
        assertEquals(listOf(5, 10, 15, 20), PayMath.DISCOUNT_PERCENTS)
    }

    @Test fun discountEntryRules() {
        assertEquals("1500", PayMath.digits("1,500 TZS")); assertEquals("50", PayMath.digits("0050")); assertEquals("123456789", PayMath.digits("1234567890"))
        assertTrue(PayMath.discountValid(0, 100)); assertTrue(PayMath.discountValid(100, 100))
        assertFalse(PayMath.discountValid(101, 100)); assertFalse(PayMath.discountValid(-1, 100))
        assertEquals(15_750, PayMath.totalAfter(17_500, 1_750)); assertEquals(0, PayMath.totalAfter(100, 500)); assertEquals(100, PayMath.totalAfter(100, -5))
    }
}
