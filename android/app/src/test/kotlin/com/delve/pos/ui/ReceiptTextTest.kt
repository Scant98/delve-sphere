package com.delve.pos.ui

import com.delve.pos.Fixtures
import com.delve.pos.domain.ItemStatus
import com.delve.pos.domain.Money
import com.delve.pos.domain.Order
import com.delve.pos.domain.OrderItem
import com.delve.pos.domain.OrderStatus
import com.delve.pos.domain.OrderType
import com.delve.pos.domain.Payment
import com.delve.pos.domain.PaymentMethod
import com.delve.pos.domain.withTotals
import com.delve.pos.ui.counter.ReceiptStrings
import com.delve.pos.ui.counter.ReceiptText
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ReceiptTextTest {
    private val en = ReceiptStrings(
        receipt = "Receipt", pending = "pending", order = "Order", table = "Table", takeaway = "Takeaway", counterSale = "Counter sale",
        customer = "Customer", servedBy = "Served by", tin = "TIN", vrn = "VRN", tel = "Tel", total = "TOTAL",
        vat = { "VAT $it% (incl.)" }, paid = "Paid", change = "Change", balance = "Balance due", noteLabel = "Note",
        notFiscal = "Not a TRA fiscal receipt",
        method = { m -> when (m) { PaymentMethod.MPesa -> "M-Pesa"; PaymentMethod.Cash -> "Cash"; else -> m.id } },
        subtotal = "Subtotal", discount = "Discount",
    )
    private val business = Fixtures.business.copy(
        name = "Mama Ntilie Bistro", tin = "123-456-789", address = "Samora Ave, Dar es Salaam", phone = "+255 700 000 000", receiptFooter = "Asante, karibu tena!",
    )

    // 2026-11-07 11:32:00 UTC = 14:32 EAT
    private val closedAt = 1_794_051_120_000L

    private fun paid(): Order {
        val items = listOf(
            OrderItem("i1", "p-chips", "Chips Kuku", 8_000, 2, note = "no pili pili", status = ItemStatus.Served),
            OrderItem("i2", "p-soda", "Soda", 1_500, 1, status = ItemStatus.Served),
            OrderItem("i3", "p-x", "Cancelled thing", 9_999, 1, voided = true),
        )
        return Order(
            id = "o1", number = 12, type = OrderType.DineIn, tableId = "t1", staffId = "s1", status = OrderStatus.Paid, items = items,
            payments = listOf(Payment("a", PaymentMethod.MPesa, 10_000, "QJK123"), Payment("b", PaymentMethod.Cash, 10_000)),
            createdAt = closedAt - 600_000, updatedAt = closedAt, closedAt = closedAt, receiptNo = 123,
        ).withTotals(18)
    }

    @Test fun eatIsUtcPlusThreeAndPadded() {
        assertEquals("2026-11-07 14:32 EAT", ReceiptText.eat(closedAt))
        assertEquals("2026-03-05 05:07 EAT", ReceiptText.eat(1_772_676_420_000L)) // zero padding
        // 21:30 UTC on Dec 31 is already 00:30 EAT on Jan 1
        assertEquals("2027-01-01 00:30 EAT", ReceiptText.eat(1_798_752_600_000L))
    }

    @Test fun receiptNumberFormat() {
        assertEquals("R-000123", ReceiptText.receiptNumber(123))
        assertEquals("R-000001", ReceiptText.receiptNumber(1))
        assertEquals("R-1234567", ReceiptText.receiptNumber(1_234_567))
        assertEquals(null, ReceiptText.receiptNumber(null))
    }

    @Test fun fullReceiptHasEveryRequiredPart() {
        val text = ReceiptText.build(business, paid(), "T3", "Neema", en)
        val lines = text.lines()
        assertEquals("MAMA NTILIE BISTRO", lines.first())
        assertTrue(text.contains("TIN: 123-456-789"))
        assertTrue(text.contains("Samora Ave, Dar es Salaam"))
        assertTrue(text.contains("Receipt: R-000123"))
        assertTrue(text.contains("Order #12 - Table T3"))
        assertTrue(text.contains("2026-11-07 14:32 EAT"))
        assertTrue(text.contains("Served by: Neema"))
        assertTrue(text.contains("2 x Chips Kuku") && text.contains("TZS 16,000"))
        assertTrue(text.contains("  Note: no pili pili"))
        assertTrue(text.contains("TOTAL") && text.contains("TZS 17,500"))
        // 17,500 at 18%: floor((2*17500*18 + 118) / 236) = 2669
        assertTrue(text.contains("VAT 18% (incl.)") && text.contains("TZS 2,669"))
        assertTrue(text.contains("M-Pesa (QJK123)") && text.contains("TZS 10,000"))
        assertTrue(text.contains("Change") && text.contains("TZS 2,500"))
        assertTrue(text.contains("Asante, karibu tena!"))
        assertEquals("** Not a TRA fiscal receipt **", lines.last())
        assertFalse(text.contains("Cancelled thing"))
        assertFalse(text.contains("Balance due"))
    }

    @Test fun discountRowsAppearOnlyWhenDiscounted() {
        val plain = ReceiptText.build(business, paid(), "T3", null, en)
        assertFalse(plain.contains("Subtotal")); assertFalse(plain.contains("Discount"))

        // 17,500 - 1,750 = 15,750; the two 10,000 payments now give 4,250 change
        val discounted = paid().copy(discount = 1_750, discountReason = "Regular").withTotals(18)
        val text = ReceiptText.build(business, discounted, "T3", null, en)
        val lines = text.lines()
        val i = lines.indexOfFirst { it.startsWith("Subtotal") }
        assertTrue(i > 0)
        assertTrue(lines[i].endsWith("TZS 17,500"))
        assertTrue(lines[i + 1], lines[i + 1].startsWith("Discount (Regular)") && lines[i + 1].endsWith("TZS -1,750"))
        assertTrue(lines[i + 2], lines[i + 2].startsWith("TOTAL") && lines[i + 2].endsWith("TZS 15,750"))
        assertTrue(text.contains("VAT 18% (incl.)") && text.contains(Money.format(Money.vat(15_750, 18))))
        assertTrue(text.contains("Change") && text.contains("TZS 4,250"))
        lines.forEach { assertTrue("too wide: '$it'", it.length <= ReceiptText.WIDTH) }

        val noReason = ReceiptText.build(business, paid().copy(discount = 500).withTotals(18), "T3", null, en)
        assertTrue(noReason.lines().any { it.startsWith("Discount ") && !it.contains("(") && it.endsWith("TZS -500") })
    }

    @Test fun everyLineFitsTheWidth() {
        ReceiptText.build(business, paid(), "T3", null, en).lines().forEach { assertTrue("too wide: '$it'", it.length <= ReceiptText.WIDTH) }
    }

    @Test fun pendingNumbersAreGraceful() {
        val unsynced = paid().copy(receiptNo = null, number = 0, closedAt = null, updatedAt = closedAt)
        val text = ReceiptText.build(business.copy(tin = null, receiptFooter = null, vatRatePercent = 0), unsynced, null, null, en)
        assertTrue(text.contains("Receipt: pending"))
        assertTrue(text.contains("Order pending - Table"))
        assertFalse(text.contains("TIN"))
        assertFalse(text.contains("VAT"))
        assertFalse(text.contains("Served by"))
    }

    @Test fun twoColsWrapsWhenTooLong() {
        assertEquals("ab" + " ".repeat(26) + "cdef", ReceiptText.twoCols("ab", "cdef"))
        val wrapped = ReceiptText.twoCols("2 x Samaki Choma na Ugali Maalum ya Nyumbani", "TZS 30,000")
        assertEquals(2, wrapped.lines().size)
        assertEquals(ReceiptText.WIDTH, wrapped.lines()[1].length)
    }

    @Test fun takeawayAndCounterLabels() {
        val take = ReceiptText.build(business, paid().copy(type = OrderType.Takeaway, tableId = null, customerName = "Juma"), null, null, en)
        assertTrue(take.contains("Order #12 - Takeaway")); assertTrue(take.contains("Customer: Juma"))
        val counter = ReceiptText.build(business, paid().copy(type = OrderType.Counter, tableId = null), null, null, en)
        assertTrue(counter.contains("Counter sale"))
    }
}
