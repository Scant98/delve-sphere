package com.delve.pos.ui

import com.delve.pos.domain.ItemStatus
import com.delve.pos.domain.Money
import com.delve.pos.domain.Product
import com.delve.pos.ui.common.Cart
import com.delve.pos.ui.common.CartLine
import com.delve.pos.ui.common.elapsedParts
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class CartTest {
    private val chips = Product("chips", "c1", "Chips Kuku", 8_000)
    private val soda = Product("soda", "c2", "Soda", 1_500, needsPrep = false)
    private val products = listOf(chips, soda).associateBy { it.id }
    private var n = 0
    private fun key() = "k${n++}"

    @Test fun addMergesSameProductWithoutNote() {
        var cart = Cart.add(emptyList(), "chips", ::key)
        cart = Cart.add(cart, "chips", ::key)
        cart = Cart.add(cart, "soda", ::key)
        assertEquals(2, cart.size)
        assertEquals(2, cart.first { it.productId == "chips" }.qty)
        assertEquals(3, Cart.itemCount(cart))
    }

    @Test fun addDoesNotMergeIntoALineWithANote() {
        var cart = Cart.add(emptyList(), "chips", ::key)
        cart = Cart.setNote(cart, cart.single().key, "no salt")
        cart = Cart.add(cart, "chips", ::key)
        assertEquals(2, cart.size)
    }

    @Test fun aProductTakenOffTheMenuDoesNotStopTheRest() {
        var cart = Cart.add(Cart.add(emptyList(), "chips", ::key), "gone", ::key)
        cart = Cart.addCustom(cart, "Cake", 5_000, ::key)
        assertEquals(listOf("chips", null), Cart.sendable(cart, listOf(chips, soda)).map { it.productId })
        assertEquals(Cart.toUi(cart, products).map { it.key }, Cart.sendable(cart, listOf(chips, soda)).map { it.key }) // what is on the screen is what is sent
    }

    @Test fun setQtyBelowOneRemovesAndNoteIsTrimmed() {
        val cart = Cart.add(emptyList(), "chips", ::key)
        val k = cart.single().key
        assertEquals(5, Cart.setQty(cart, k, 5).single().qty)
        assertTrue(Cart.setQty(cart, k, 0).isEmpty())
        assertEquals(Cart.MAX_QTY, Cart.setQty(cart, k, 5_000).single().qty)
        assertEquals("hot", Cart.setNote(cart, k, "  hot ").single().note)
        assertEquals(null, Cart.setNote(cart, k, "   ").single().note)
    }

    @Test fun totalsUseMoneyAndVatRule() {
        // 1 x 8,000 + 2 x 1,500 = 11,000 -> VAT 18% inclusive = floor((2*11000*18 + 118) / 236) = 1678
        val lines = Cart.toUi(listOf(CartLine("a", "chips", 1), CartLine("b", "soda", 2)), products)
        val t = Cart.totals(lines, 18)
        assertEquals(11_000, t.total)
        assertEquals(Money.vat(11_000, 18), t.vat)
        assertEquals(1_678, t.vat)
        assertEquals(0, Cart.totals(lines, 0).vat)
        assertTrue(lines.all { it.status == ItemStatus.Draft })
    }

    @Test fun specVectorsThroughTheCart() {
        // SPEC section 3 vectors: 1000 -> 153, 5500 -> 839
        val l1 = Cart.toUi(listOf(CartLine("a", "soda", 1)), mapOf("soda" to soda.copy(price = 1_000)))
        assertEquals(153, Cart.totals(l1, 18).vat)
        val l2 = Cart.toUi(listOf(CartLine("a", "soda", 1)), mapOf("soda" to soda.copy(price = 5_500)))
        assertEquals(839, Cart.totals(l2, 18).vat)
    }

    @Test fun unknownProductsAreDropped() {
        assertTrue(Cart.toUi(listOf(CartLine("a", "gone", 1)), products).isEmpty())
    }

    @Test fun elapsedPartsClampNegativeAndSplitHours() {
        assertEquals(0L, elapsedParts(now = 1_000, since = 5_000).minutes)
        val e = elapsedParts(now = 3 * 3_600_000L + 5 * 60_000L + 59_000, since = 0)
        assertEquals(3L, e.hours); assertEquals(5L, e.minutes)
        assertTrue(elapsedParts(30_000, 0).isUnderMinute)
    }
}
