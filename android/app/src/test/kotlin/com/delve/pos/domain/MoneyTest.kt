package com.delve.pos.domain

import org.junit.Assert.assertEquals
import org.junit.Test

class MoneyTest {
    @Test fun `SPEC vat vectors at 18 percent`() {
        val vectors = mapOf(11_800L to 1_800L, 1_000L to 153L, 5_500L to 839L, 2_500L to 381L, 0L to 0L, 1L to 0L, 3L to 0L, 4L to 1L)
        vectors.forEach { (total, vat) -> assertEquals("vat($total)", vat, Money.vat(total, 18)) }
    }

    @Test fun `rate zero is always zero vat`() {
        listOf(0L, 1L, 1_000L, 11_800L, 99_999L).forEach { assertEquals(0L, Money.vat(it, 0)) }
        assertEquals(11_800L, Money.net(11_800, 0))
    }

    @Test fun `net is total minus vat`() {
        assertEquals(10_000L, Money.net(11_800, 18))
        assertEquals(847L, Money.net(1_000, 18))
    }

    @Test fun `no overflow for large totals`() {
        // 2 * total * rate exceeds Int range
        assertEquals(Math.floorDiv(2 * 5_000_000_000L * 30 + 130, 260L), Money.vat(5_000_000_000L, 30))
    }

    @Test fun `balance and change`() {
        assertEquals(0L, Money.balance(10_000, 12_000)); assertEquals(2_000L, Money.change(10_000, 12_000))
        assertEquals(3_000L, Money.balance(10_000, 7_000)); assertEquals(0L, Money.change(10_000, 7_000))
    }

    @Test fun `format uses TZS with comma grouping`() {
        assertEquals("TZS 0", Money.format(0))
        assertEquals("TZS 999", Money.format(999))
        assertEquals("TZS 1,000", Money.format(1_000))
        assertEquals("TZS 12,500", Money.format(12_500))
        assertEquals("TZS 1,234,567", Money.format(1_234_567))
        assertEquals("TZS -500", Money.format(-500))
    }

    @Test fun `order totals skip voided items and use VAT inclusive prices`() {
        val items = listOf(
            OrderItem("i1", "p1", "Chips", 8_000, 2),
            OrderItem("i2", "p2", "Soda", 1_500, 1),
            OrderItem("i3", "p3", "Void me", 99_999, 1, voided = true),
        )
        val o = Order(id = "o", type = OrderType.Counter, staffId = "s", items = items,
            payments = listOf(Payment("p", PaymentMethod.Cash, 5_000))).withTotals(18)
        assertEquals(17_500L, o.total); assertEquals(Money.vat(17_500, 18), o.vat); assertEquals(5_000L, o.paid)
        assertEquals(12_500L, o.balance); assertEquals(0L, o.change)
    }

    @Test fun `EAT day starts at 21 00 UTC of the previous day`() {
        val utcMidnight = 1_735_689_600_000L // 2025-01-01T00:00:00Z = 03:00 EAT
        assertEquals(utcMidnight - 3 * 3_600_000L, Eat.startOfDay(utcMidnight))
        assertEquals(utcMidnight - 3 * 3_600_000L, Eat.startOfDay(utcMidnight + 20 * 3_600_000L)) // 23:00 EAT same day
        assertEquals(utcMidnight + 21 * 3_600_000L, Eat.startOfDay(utcMidnight + 21 * 3_600_000L)) // exactly 00:00 EAT next day
    }
}
