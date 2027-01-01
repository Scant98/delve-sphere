package com.delve.pos.domain

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ShiftTest {
    private val view = ShiftView(ShiftKind.Cashier, sales = 3, total = 44_000, byMethod = mapOf("mpesa" to 5_000, "cash" to 39_000, "card" to 0), float = 20_000)

    @Test fun `cash is counted with the money from the start, and methods without money are left out`() {
        val s = CountSheet(view, CountForm("x"))
        assertEquals(listOf("cash" to 59_000L, "mpesa" to 5_000L), s.lines.map { it.method.id to it.expected })
        assertFalse(s.complete)
        assertEquals(39_000L, CountSheet(view, CountForm("x", float = "")).lines.first().expected)
    }

    @Test fun `zero is a count, empty is not`() {
        assertFalse(CountSheet(view, CountForm("x", counted = mapOf("cash" to "0", "mpesa" to ""))).complete)
        val s = CountSheet(view, CountForm("x", left = "30000", note = " gas ", counted = mapOf("cash" to "54000", "mpesa" to "0")))
        assertTrue(s.complete); assertEquals(-10_000L, s.difference); assertFalse(s.leftTooMuch)
        assertEquals(CloseShift("x", view.byMethod, 20_000, mapOf("cash" to 54_000, "mpesa" to 0), 30_000, "gas"), s.request())
        assertEquals("""{"id":"x","seen":{"mpesa":5000,"cash":39000,"card":0},"float":20000,"counted":{"cash":54000,"mpesa":0},"left":30000,"note":"gas"}""", PosJson.encodeToString(CloseShift.serializer(), s.request()))
    }

    @Test fun `missing here and over there is never called correct`() {
        val s = CountSheet(view, CountForm("x", left = "58001", counted = mapOf("cash" to "58000", "mpesa" to "6000")))
        assertEquals(0L, s.difference); assertTrue(s.sumHides); assertTrue(s.leftTooMuch)
    }
}
