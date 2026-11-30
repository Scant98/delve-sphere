package com.delve.pos.ui

import com.delve.pos.Fixtures
import com.delve.pos.domain.ItemStatus
import com.delve.pos.domain.Money
import com.delve.pos.domain.Order
import com.delve.pos.domain.OrderStatus
import com.delve.pos.domain.OrderType
import com.delve.pos.domain.Payment
import com.delve.pos.domain.PaymentMethod
import com.delve.pos.domain.withTotals
import com.delve.pos.ui.counter.DaySummaryText
import com.delve.pos.ui.counter.ReceiptText
import com.delve.pos.ui.counter.SummaryStrings
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class DaySummaryTextTest {
    private val en = SummaryStrings(
        heading = "Day summary", date = "Date", paidOrders = "Paid orders", gross = "Gross", vat = { "VAT $it% (incl.)" },
        discounts = "Discounts", byMethod = "Takings by method", generated = "Generated",
        method = { m -> when (m) { PaymentMethod.MPesa -> "M-Pesa"; PaymentMethod.Cash -> "Cash"; else -> m.id } },
    )
    private val business = Fixtures.business.copy(name = "Mama Ntilie Bistro")

    // 2026-11-07 11:32:00 UTC = 14:32 EAT
    private val now = 1_794_051_120_000L

    private fun sale(id: String, status: OrderStatus, discount: Long, payments: List<Payment>, vararg items: com.delve.pos.domain.OrderItem) =
        Order(id = id, number = 1, type = OrderType.Counter, staffId = "s1", status = status, items = items.toList(), payments = payments,
            discount = discount, createdAt = now - 60_000, updatedAt = now, closedAt = now).withTotals(18)

    // sale 1: 2 x Chips 16,000 - 1,600 = 14,400, cash 20,000 (change 5,600) · sale 2: Soda 1,500 by M-Pesa · a voided order is not a sale
    private val day = listOf(
        sale("a", OrderStatus.Paid, 1_600, listOf(Payment("p1", PaymentMethod.Cash, 20_000)), Fixtures.item("i1", Fixtures.chips, 2, ItemStatus.Served)),
        sale("b", OrderStatus.Paid, 0, listOf(Payment("p2", PaymentMethod.MPesa, 1_500, "TX1")), Fixtures.item("i2", Fixtures.soda, 1, ItemStatus.Served)),
        sale("v", OrderStatus.Void, 0, emptyList(), Fixtures.item("i3", Fixtures.chips, 5, ItemStatus.New)),
    )

    @Test fun takingsNetChangeOffCashSoTheySumToTheGross() {
        val paid = day.filter { it.status == OrderStatus.Paid }
        val by = DaySummaryText.takingsByMethod(paid)
        assertEquals(mapOf(PaymentMethod.Cash to 14_400L, PaymentMethod.MPesa to 1_500L), by)
        assertEquals(paid.sumOf { it.total }, by.values.sum())
        assertEquals(listOf(PaymentMethod.Cash, PaymentMethod.MPesa), by.keys.toList()) // stable method order
        assertTrue(DaySummaryText.takingsByMethod(emptyList()).isEmpty())
    }

    @Test fun summaryHasEveryRequiredPart() {
        val text = DaySummaryText.build(business, day, now, en)
        val lines = text.lines()
        assertEquals("MAMA NTILIE BISTRO", lines[0])
        assertEquals("Day summary", lines[1])
        assertEquals("Date: 2026-11-07", lines[2])
        assertTrue(lines.any { it.startsWith("Paid orders") && it.endsWith(" 2") })
        assertTrue(lines.any { it.startsWith("Gross") && it.endsWith("TZS 15,900") })
        val vat = Money.vat(14_400, 18) + Money.vat(1_500, 18)
        assertTrue(lines.any { it.startsWith("VAT 18% (incl.)") && it.endsWith(Money.format(vat)) })
        assertTrue(lines.any { it.startsWith("Discounts") && it.endsWith("TZS 1,600") })
        val header = lines.indexOf("Takings by method")
        assertTrue(header > 0)
        assertTrue(lines[header + 1].startsWith("Cash") && lines[header + 1].endsWith("TZS 14,400"))
        assertTrue(lines[header + 2].startsWith("M-Pesa") && lines[header + 2].endsWith("TZS 1,500"))
        assertEquals("Generated: 2026-11-07 14:32 EAT", lines.last())
        lines.forEach { assertTrue("too wide: '$it'", it.length <= ReceiptText.WIDTH) }
    }

    @Test fun emptyDayAndZeroVatStillBuild() {
        val text = DaySummaryText.build(business.copy(vatRatePercent = 0), emptyList(), now, en)
        assertTrue(text.lines().any { it.startsWith("Paid orders") && it.endsWith(" 0") })
        assertTrue(text.lines().any { it.startsWith("Gross") && it.endsWith("TZS 0") })
        assertFalse(text.contains("VAT"))
        assertTrue(text.contains("Takings by method"))
        assertEquals("2027-01-01", DaySummaryText.eatDate(1_798_752_600_000L)) // 21:30 UTC Dec 31 is already Jan 1 in EAT
    }
}
