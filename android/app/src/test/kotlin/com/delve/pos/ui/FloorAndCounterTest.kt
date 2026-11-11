package com.delve.pos.ui

import com.delve.pos.Fixtures
import com.delve.pos.data.TableState
import com.delve.pos.data.TableStatus
import com.delve.pos.domain.ItemStatus
import com.delve.pos.domain.Order
import com.delve.pos.domain.OrderStatus
import com.delve.pos.domain.OrderType
import com.delve.pos.domain.Table
import com.delve.pos.ui.counter.daySummary
import com.delve.pos.ui.counter.ordersToPay
import com.delve.pos.ui.waiter.groupByZone
import com.delve.pos.ui.waiter.looseOrders
import com.delve.pos.ui.waiter.readyCount
import com.delve.pos.ui.waiter.summary
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class FloorAndCounterTest {
    private fun table(id: String, zone: String?) = TableState(Table(id, id, 4, zone), TableStatus.Free, emptyList())
    private fun order(id: String, status: OrderStatus, createdAt: Long, tableId: String? = "t1", type: OrderType = OrderType.DineIn, vararg items: com.delve.pos.domain.OrderItem) =
        Fixtures.order(id, 100, *items).copy(status = status, createdAt = createdAt, tableId = tableId, type = type)

    @Test fun tablesGroupByZoneKeepingOrderAndZonelessLast() {
        val g = groupByZone(listOf(table("T1", "Ndani"), table("T2", "Ndani"), table("X", null), table("V1", "Nje")))
        assertEquals(listOf("Ndani", "Nje", null), g.map { it.first })
        assertEquals(listOf("T1", "T2"), g.first().second.map { it.table.id })
        assertEquals(listOf("X"), g.last().second.map { it.table.id })
        assertEquals(emptyList<Any>(), groupByZone(emptyList()))
    }

    @Test fun tableSummarySumsChecksAndCountsReadyItems() {
        val ready = Fixtures.item("i1", Fixtures.chips, 1, ItemStatus.Ready)
        val cooking = Fixtures.item("i2", Fixtures.chips, 2, ItemStatus.Preparing)
        val a = order("a", OrderStatus.Open, 1_000, items = arrayOf(ready, cooking))
        val b = order("b", OrderStatus.Billing, 500, items = arrayOf(Fixtures.item("i3", Fixtures.soda, 1, ItemStatus.Served)))
        val s = TableState(Table("t1", "T1", 4), TableStatus.Billing, listOf(a, b)).summary()
        assertEquals(a.total + b.total, s.total)
        assertEquals(500L, s.since)
        assertEquals(1, s.ready)
        assertEquals(2, s.checks)
        assertEquals(1, a.readyCount())
        assertNull(TableState(Table("t2", "T2"), TableStatus.Free, emptyList()).summary().since)
    }

    @Test fun looseOrdersAreOpenTakeawaysWithoutTable() {
        val take = order("a", OrderStatus.Open, 5, tableId = null, type = OrderType.Takeaway)
        val takeBill = order("b", OrderStatus.Billing, 3, tableId = null, type = OrderType.Takeaway)
        val dine = order("c", OrderStatus.Open, 1)
        val counter = order("d", OrderStatus.Open, 2, tableId = null, type = OrderType.Counter)
        assertEquals(listOf("b", "a"), looseOrders(listOf(take, dine, counter), listOf(takeBill)).map { it.id })
    }

    @Test fun cashierListIsBillingFirstThenOpenOldestFirstAndSkipsEmpty() {
        val chips = Fixtures.item("i", Fixtures.chips, 1, ItemStatus.New)
        val open1 = order("open-old", OrderStatus.Open, 10, items = arrayOf(chips))
        val open2 = order("open-new", OrderStatus.Open, 20, items = arrayOf(chips))
        val bill1 = order("bill-new", OrderStatus.Billing, 30, items = arrayOf(chips))
        val bill2 = order("bill-old", OrderStatus.Billing, 5, items = arrayOf(chips))
        val empty = order("empty", OrderStatus.Open, 1)
        assertEquals(listOf("bill-old", "bill-new", "open-old", "open-new"), ordersToPay(listOf(bill1, bill2), listOf(open2, empty, open1)).map { it.id })
    }

    @Test fun daySummaryCountsPaidOnly() {
        val chips = Fixtures.item("i", Fixtures.chips, 1, ItemStatus.Served)
        val paid1 = order("p1", OrderStatus.Paid, 1, items = arrayOf(chips))
        val paid2 = order("p2", OrderStatus.Paid, 2, items = arrayOf(chips, Fixtures.item("j", Fixtures.soda, 2, ItemStatus.Served)))
        val void = order("v", OrderStatus.Void, 3, items = arrayOf(chips))
        val s = daySummary(listOf(paid1, paid2, void))
        assertEquals(2, s.count)
        assertEquals(paid1.total + paid2.total, s.total)
    }
}
