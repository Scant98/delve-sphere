package com.delve.pos.ui

import com.delve.pos.Fixtures
import com.delve.pos.data.KitchenItem
import com.delve.pos.domain.ItemStatus
import com.delve.pos.domain.OrderItem
import com.delve.pos.domain.OrderType
import com.delve.pos.ui.kitchen.Age
import com.delve.pos.ui.kitchen.FreshTracker
import com.delve.pos.ui.kitchen.ageBucket
import com.delve.pos.ui.kitchen.buildTickets
import com.delve.pos.ui.kitchen.newItemIds
import com.delve.pos.ui.kitchen.newlyNew
import com.delve.pos.ui.kitchen.nextStatus
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class KitchenBoardTest {
    private val min = 60_000L

    @Test fun ageBucketsWarnAfterTenCriticalAfterTwenty() {
        assertEquals(Age.Normal, ageBucket(0))
        assertEquals(Age.Normal, ageBucket(-5 * min)) // clock skew
        assertEquals(Age.Normal, ageBucket(10 * min))
        assertEquals(Age.Warn, ageBucket(10 * min + 1))
        assertEquals(Age.Warn, ageBucket(20 * min))
        assertEquals(Age.Critical, ageBucket(20 * min + 1))
    }

    private fun ki(order: String, number: Int, id: String, status: ItemStatus, sentAt: Long?, table: String? = "T1", type: OrderType = OrderType.DineIn) =
        KitchenItem(order, number, type, table, null, null, OrderItem(id, "p", "Chips", 8_000, 1, status = status, sentAt = sentAt))

    @Test fun ticketsAreGroupedPerOrderAndStatusOldestFirst() {
        val items = listOf(
            ki("o2", 2, "a", ItemStatus.New, sentAt = 2_000),
            ki("o1", 1, "b", ItemStatus.New, sentAt = 1_000),
            ki("o1", 1, "c", ItemStatus.New, sentAt = 500),
            ki("o1", 1, "d", ItemStatus.Preparing, sentAt = 400),
            ki("o3", 3, "e", ItemStatus.Ready, sentAt = 300),
        )
        val board = buildTickets(items)
        assertEquals(listOf("o1", "o2"), board.getValue(ItemStatus.New).map { it.orderId })
        assertEquals(listOf("b", "c"), board.getValue(ItemStatus.New).first().items.map { it.item.id })
        assertEquals(500L, board.getValue(ItemStatus.New).first().sentAt) // the ticket is as old as its oldest item
        assertEquals(1, board.getValue(ItemStatus.Preparing).size)
        assertEquals("o3", board.getValue(ItemStatus.Ready).single().orderId)
        assertEquals(setOf("o1/new", "o2/new"), board.getValue(ItemStatus.New).map { it.key }.toSet())
    }

    @Test fun emptyBoardStillHasAllThreeColumns() {
        assertEquals(setOf(ItemStatus.New, ItemStatus.Preparing, ItemStatus.Ready), buildTickets(emptyList()).keys)
    }

    @Test fun nextStatusStopsAtReady() {
        assertEquals(ItemStatus.Preparing, nextStatus(ItemStatus.New))
        assertEquals(ItemStatus.Ready, nextStatus(ItemStatus.Preparing))
        assertEquals(null, nextStatus(ItemStatus.Ready))
    }

    @Test fun newlyNewIgnoresTheFirstSnapshotAndOnlyReportsItemsEnteringNew() {
        assertTrue(newlyNew(null, setOf("a", "b")).isEmpty()) // the board just opened: no alert for what is already there
        assertEquals(setOf("c"), newlyNew(setOf("a", "b"), setOf("a", "b", "c")))
        assertTrue(newlyNew(setOf("a", "b", "c"), setOf("a", "b")).isEmpty()) // c moved on to preparing: silence
        assertTrue(newlyNew(setOf("a"), setOf("a")).isEmpty())
        assertEquals(setOf("x", "y"), newlyNew(emptySet(), setOf("x", "y"))) // empty board, then a ticket arrives
        val items = listOf(ki("o1", 1, "a", ItemStatus.New, 1), ki("o1", 1, "b", ItemStatus.Preparing, 1), ki("o2", 2, "c", ItemStatus.New, 2), ki("o3", 3, "d", ItemStatus.Ready, 3))
        assertEquals(setOf("a", "c"), newItemIds(items))
    }

    @Test fun freshTrackerIgnoresBaselineHighlightsNewThenExpires() {
        val t = FreshTracker(highlightMs = 10_000)
        assertTrue(t.update(setOf("a", "b"), now = 0).isEmpty()) // opening the screen must not flash everything
        assertEquals(setOf("c"), t.update(setOf("a", "b", "c"), now = 1_000))
        assertEquals(setOf("c"), t.update(setOf("a", "b", "c"), now = 9_000))
        assertTrue(t.update(setOf("a", "b", "c"), now = 12_000).isEmpty())
        assertTrue(t.update(setOf("a", "b", "c"), now = 13_000).isEmpty()) // does not come back
        assertEquals(setOf("d"), t.update(setOf("a", "d"), now = 14_000))
        assertTrue(t.update(setOf("a"), now = 14_500).isEmpty()) // gone ticket is dropped
    }
}
