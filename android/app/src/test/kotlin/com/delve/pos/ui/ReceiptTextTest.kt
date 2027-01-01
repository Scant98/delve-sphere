package com.delve.pos.ui

import com.delve.pos.Fixtures
import com.delve.pos.domain.Business
import com.delve.pos.domain.ItemStatus
import com.delve.pos.domain.Order
import com.delve.pos.domain.OrderItem
import com.delve.pos.domain.OrderStatus
import com.delve.pos.domain.OrderType
import com.delve.pos.domain.PayMethod
import com.delve.pos.domain.Payment
import com.delve.pos.domain.PaymentMethod
import com.delve.pos.domain.withTotals
import com.delve.pos.print.EscPos
import com.delve.pos.print.Line
import com.delve.pos.ui.counter.ReceiptStrings
import com.delve.pos.ui.counter.ReceiptText
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class ReceiptTextTest {
    /** The app's real texts, so a translation that is too long for the paper fails here. */
    private fun strings(dir: String): ReceiptStrings {
        val all = File("src/main/res/$dir").listFiles { f -> f.name.startsWith("strings") }!!
            .flatMap { f -> Regex("<string name=\"(\\w+)\">(.*?)</string>").findAll(f.readText()).map { it.groupValues[1] to it.groupValues[2] } }.toMap()
        val g = { k: String -> all.getValue(k).replace("\\'", "'") }
        return ReceiptStrings(
            receipt = g("receipt_receipt"), bill = g("receipt_bill"), pending = g("receipt_pending"), order = g("receipt_order"), table = g("receipt_table"),
            takeaway = g("takeaway"), counterSale = g("counter_sale"), customer = g("receipt_customer"), servedBy = g("receipt_served_by"),
            tin = g("receipt_tin"), vrn = g("receipt_vrn"), tel = g("receipt_tel"), months = g("receipt_months"), qty = g("receipt_qty"), item = g("receipt_item"),
            amount = g("pay_amount"), noteLabel = g("note_label"), subtotal = g("subtotal"), discount = g("discount"), total = g("total").uppercase(),
            vat = { g("receipt_vat").format(it) }, method = { m -> business.nameOf(m) ?: g("method_${m.id}") }, reference = { g("receipt_ref").format(it) },
            change = g("receipt_change"), balance = g("receipt_balance"), paid = g("receipt_paid"), notFiscal = g("receipt_not_fiscal"),
        )
    }
    private val business = Fixtures.business.copy(
        name = "Emwani Cafe", tin = "123-456-789", vrn = "40-012345-X", address = "Mikocheni, Dar es Salaam", phone = "0712 345 678",
        receiptFooter = "Asante sana! Karibu tena.", payMethods = listOf(PayMethod("selcom", "Selcom")),
    )
    private val en = strings("values"); private val sw = strings("values-sw")

    // 2026-12-31 11:32 UTC = 14:32 EAT
    private val closedAt = 1_798_716_720_000L
    private fun paid(items: List<OrderItem> = listOf(
        OrderItem("i1", "p-chips", "Chipsi kuku", 9_000, 2, note = "bila pilipili", status = ItemStatus.Served),
        OrderItem("i2", null, "Soda", 1_500, 1, status = ItemStatus.Served), // typed at the till
        OrderItem("i3", "p-x", "Cancelled thing", 9_999, 1, voided = true),
    )) = Order(
        id = "o1", number = 46, type = OrderType.DineIn, tableId = "t1", staffId = "s1", status = OrderStatus.Paid, customerName = "Asha", items = items, discount = 1_000, discountReason = "staff meal",
        payments = listOf(Payment("a", PaymentMethod.Cash, 10_000), Payment("b", PaymentMethod("selcom"), 10_000, "12345")),
        createdAt = closedAt - 600_000, updatedAt = closedAt + 5, closedAt = closedAt, receiptNo = 123,
    ).withTotals(18)
    private fun bill() = paid().copy(status = OrderStatus.Billing, payments = emptyList(), closedAt = null, updatedAt = closedAt, receiptNo = null).withTotals(18)

    private fun model(o: Order, s: ReceiptStrings = en, table: String? = "5", b: Business = business) = ReceiptText.model(b, o, table, "Neema", s)
    private fun paper(o: Order, width: Int, s: ReceiptStrings = en, b: Business = business) = ReceiptText.lines(model(o, s, b = b), width, EscPos::plain)
    private fun List<Line>.text() = joinToString("\n") { it.text }

    @Test fun eatIsUtcPlusThreeAndPadded() {
        assertEquals("2026-12-31 14:32 EAT", ReceiptText.eat(closedAt))
        assertEquals("2026-03-05 05:07 EAT", ReceiptText.eat(1_772_676_420_000L)) // zero padding
        // 21:30 UTC on Dec 31 is already 00:30 EAT on Jan 1
        assertEquals("2027-01-01 00:30 EAT", ReceiptText.eat(1_798_752_600_000L))
        assertEquals("1 Jan 2027 00:30", model(paid().copy(closedAt = 1_798_752_600_000L)).date)
    }

    @Test fun receiptNumberFormat() {
        assertEquals("R-000123", ReceiptText.receiptNumber(123))
        assertEquals("R-1234567", ReceiptText.receiptNumber(1_234_567))
        assertNull(ReceiptText.receiptNumber(null))
    }

    @Test fun onWidePaper() = assertEquals("""
        EMWANI CAFE
        Mikocheni, Dar es Salaam
        Tel 0712 345 678
        TIN 123-456-789  VRN 40-012345-X
        ------------------------------------------------
        RECEIPT R-000123                       Order #46
        Table 5                        31 Dec 2026 14:32
        Customer: Asha
        Served by Neema
        ------------------------------------------------
        QTY  ITEM                                 AMOUNT
         2   Chipsi kuku                          18,000
             @ 9,000
             Note: bila pilipili
         1   Soda                                  1,500
        ------------------------------------------------
        Subtotal                                  19,500
        Discount (staff meal)                     -1,000
        TOTAL                                 TZS 18,500
        VAT 18% included                           2,822
        ------------------------------------------------
        Cash                                      10,000
        Selcom (ref 12345)                        10,000
        Change                                     1,500
        ------------------------------------------------
        PAID
        Asante sana! Karibu tena.
        Internal receipt, not a TRA fiscal receipt
    """.trimIndent(), paper(paid(), 48).text())

    /** The same text as in web/tests/receipt.test.ts: both apps share the same receipt. */
    @Test fun sharedInSwahili() = assertEquals("""
        EMWANI CAFE
        Mikocheni, Dar es Salaam
        Simu 0712 345 678
        TIN 123-456-789  VRN 40-012345-X
        --------------------------------
        RISITI R-000123          Oda #46
        Meza 5         31 Des 2026 14:32
        Mteja: Asha
        Umehudumiwa na Neema
        --------------------------------
        IDADI BIDHAA               KIASI
          2   Chipsi kuku         18,000
              @ 9,000
              Maelezo: bila pilipili
          1   Soda                 1,500
        --------------------------------
        Jumla ndogo               19,500
        Punguzo (staff meal)      -1,000
        JUMLA                 TZS 18,500
        VAT 18% imejumuishwa       2,822
        --------------------------------
        Pesa taslimu              10,000
        Selcom (muamala 12345)    10,000
        Chenji                     1,500
        --------------------------------
        IMELIPWA
        Asante sana! Karibu tena.
        Risiti ya ndani, si risiti ya
        kodi ya TRA
    """.trimIndent(), ReceiptText.text(model(paid(), sw)))

    @Test fun theNameIsBigTheTotalTallAndPaidBold() {
        val l = paper(paid(), 48)
        assertEquals(Line("EMWANI CAFE", bold = true, big = true, center = true), l[0])
        assertEquals(listOf("TOTAL"), l.filter { it.tall }.map { it.text.substringBefore(' ') }); assertTrue(l.single { it.tall }.bold)
        assertEquals(Line("PAID", bold = true, center = true), l.single { it.text == "PAID" })
        assertTrue(l.single { it.text.startsWith("RECEIPT") }.bold)
        assertEquals("the name and PAID are the only big or centred bold lines", 2, l.count { it.bold && it.center })
        // two big lines at most, and never a broken word: then as wide as the paper, only taller
        assertTrue(paper(paid(), 32, b = business.copy(name = "Mama Ntilie Bistro"))[0].big)
        listOf("The Old Post Office Restaurant and Coffee House", "Kilimanjaroninternational Cafe").forEach { assertTrue(it, paper(paid(), 32, b = business.copy(name = it))[0].let { n -> n.tall && !n.big }) }
    }

    @Test fun aBillSaysWhatIsLeftAndNeverPaid() {
        val l = paper(bill(), 48); val text = l.text()
        assertTrue(text, l.any { it.bold && it.text.matches(Regex("BILL +Order #46")) })
        assertTrue(text, l.any { it.tall && it.bold && it.text.matches(Regex("To pay +TZS 18,500")) })
        assertFalse(text, "RECEIPT" in text || "PAID" in text || "R-0" in text || "pending" in text)
        assertTrue(ReceiptText.text(model(bill(), sw)).let { "BILI" in it && Regex("Kiasi cha kulipa +TZS 18,500") in it && "IMELIPWA" !in it })
        // a part was paid: that part, and only the rest to pay
        val part = paper(bill().copy(payments = listOf(Payment("a", PaymentMethod.Cash, 10_000))).withTotals(18), 32).text()
        assertTrue(part, Regex("Cash +10,000\nTo pay +TZS 8,500\n-") in part)
    }

    @Test fun paidOfflineIsAReceiptThatWaitsForItsNumber() {
        val text = ReceiptText.text(model(paid().copy(receiptNo = null, number = 0, closedAt = null, updatedAt = closedAt), table = null))
        assertTrue(text, "\nRECEIPT (number pending)\n31 Dec 2026 14:32\n" in text); assertTrue("\nPAID\n" in text)
        assertFalse(text, "#" in text || "Table" in text)
    }

    @Test fun missingFieldsLeaveNoGaps() {
        val bare = Fixtures.business.copy(name = "Demo")
        val o = paid().copy(type = OrderType.Counter, tableId = null, customerName = null, discount = 0, discountReason = null, payments = listOf(Payment("a", PaymentMethod.Cash, 19_500)))
        val lines = ReceiptText.text(ReceiptText.model(bare, o.withTotals(0), null, null, en)).lines()
        assertEquals(listOf("DEMO", "-".repeat(32), "RECEIPT R-000123       Order #46", "Counter sale   31 Dec 2026 14:32", "-".repeat(32), "QTY ITEM                  AMOUNT"), lines.take(6))
        listOf("Subtotal", "Discount", "VAT", "Change", "To pay", "Customer", "Served", "TIN").forEach { w -> assertFalse(w, lines.any { it.startsWith(w) }) }
        assertTrue(lines.joinToString("\n").endsWith("\n" + "-".repeat(32) + "\nPAID\nInternal receipt, not a TRA\nfiscal receipt"))
        assertEquals("Takeaway", model(paid().copy(type = OrderType.Takeaway)).place)
        assertEquals("Table 4", model(paid(), table = "Table 4").place) // the business already calls it a table
    }

    @Test fun theVatRateIsTheOneItWasSoldAt() {
        assertEquals("VAT 18% included", model(paid(), b = business.copy(vatRatePercent = 20)).vat?.label) // the rate changed since
        assertNull(model(paid().withTotals(0)).vat)
        assertEquals("VAT 18% included", model(paid().copy(vatRatePercent = null)).vat?.label) // saved by an older app: the business's own
    }

    /** Everything too long at once. Every amount stays whole at the right edge. */
    private val crowded = paid(listOf(
        OrderItem("a", "p", "Samaki Choma na Ugali Maalum ya Nyumbani kwa watu wanne", 12_345_678, 1, note = "samaki wakavu sana, ugali laini, kachumbari pembeni na pilipili nyingi"),
        OrderItem("b", "p", "Kilimanjaronationalparkspecialplatter", 900, 120), OrderItem("c", "p", "Café Crème “grande”…", 6_000, 12),
    )).copy(
        customerName = "Mheshimiwa Mwanaisha Abdulrahman Mwinyimkuu", discount = 100, discountReason = "mteja wa kila siku tangu tufungue",
        payments = listOf(Payment("a", PaymentMethod.TigoPesa, 2_345_678, "QJK1234567890ABCDEFGHIJKLMNOPQRSTUVWXYZ0123"), Payment("b", PaymentMethod.Cash, 11_000_000)),
    ).withTotals(18)
    private val crowdedBusiness = business.copy(name = "Mama Ntilie Bistro", address = "Plot 12, Samora Avenue, Opposite the Old Post Office, Dar es Salaam", receiptFooter = "Asante sana!\nWi-Fi: emwani / karibu2026\nTufuate Instagram @emwanicafe kwa habari zaidi")

    @Test fun nothingIsWiderThanThePaper() = listOf(48, 32).forEach { w ->
        listOf(en, sw).forEach { s ->
            listOf(paid(), bill(), crowded, crowded.copy(status = OrderStatus.Billing, receiptNo = null, payments = emptyList()).withTotals(18)).forEach { o ->
                val l = paper(o, w, s, crowdedBusiness)
                // centred lines are wrapped by the printer code, in half the columns when they are big
                l.filter { !it.center }.forEach { assertTrue("too wide: '${it.text}'", it.text.length <= w) }
                printed(EscPos.encode(l, w)).forEach { (text, size) -> assertTrue("too wide: '$text'", text.length <= if (size == 0x11) w / 2 else w) }
                val items = l.map { it.text }.filter { Regex("^ *\\d+ +\\S") in it }
                assertEquals(o.items.count { !it.voided }, items.size); items.forEach { assertEquals("amount not at the edge: '$it'", w, it.length) }
            }
        }
        val text = paper(crowded, w, en, crowdedBusiness).text()
        listOf("12,345,678", "108,000", "TZS 12,525,578", "2,345,678", "11,000,000").forEach { a -> assertTrue("$a in\n$text", text.lines().any { it.endsWith(" $a") && it.length == w }) }
        assertTrue(text, "Cafe Creme" in text && "\"grande\"..." in text) // measured after it became plain
        assertTrue(text, "(ref" in text && "QJK123" in text)
    }

    /** What a printer shows, with the size it prints it in. Fails on any command that the slips of 0.7 did not already use, but for double height. */
    private fun printed(b: ByteArray): List<Pair<String, Int>> {
        val out = mutableListOf<Pair<String, Int>>(); val line = StringBuilder(); var i = 0; var size = 0
        fun at(n: Int) = b[n].toInt()
        while (i < b.size) when (at(i)) {
            0x1B -> when (at(i + 1).toChar()) {
                '@' -> i += 2
                'a', 'E' -> { assertTrue(at(i + 2) in 0..1); i += 3 }
                else -> error("ESC ${at(i + 1)}")
            }
            0x1D -> when (at(i + 1).toChar()) {
                '!' -> { size = at(i + 2); assertTrue("size $size", size in listOf(0, 0x01, 0x11)); i += 3 }
                'V' -> { assertEquals(listOf(66, 0), listOf(at(i + 2), at(i + 3))); i += 4; assertEquals(b.size, i) }
                else -> error("GS ${at(i + 1)}")
            }
            0x0A -> { out += line.toString() to size; line.clear(); i++ }
            else -> { assertTrue("byte ${b[i]}", at(i) in 0x20..0x7E); line.append(at(i).toChar()); i++ }
        }
        return out
    }

    @Test fun twoColsWrapsWhenTooLong() {
        assertEquals("ab" + " ".repeat(26) + "cdef", ReceiptText.twoCols("ab", "cdef"))
        val wrapped = ReceiptText.twoCols("2 x Samaki Choma na Ugali Maalum ya Nyumbani", "TZS 30,000")
        assertEquals(2, wrapped.lines().size)
        assertEquals(ReceiptText.WIDTH, wrapped.lines()[1].length)
    }
}
