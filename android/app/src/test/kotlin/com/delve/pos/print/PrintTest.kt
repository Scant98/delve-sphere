package com.delve.pos.print

import com.delve.pos.domain.OrderStatus
import com.delve.pos.domain.PosJson
import com.delve.pos.domain.PrintAsk
import com.delve.pos.domain.ChangeEvent
import com.delve.pos.Fixtures
import com.delve.pos.domain.*
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.*
import org.junit.After
import org.junit.Assert.*
import org.junit.Test
import java.util.concurrent.CopyOnWriteArrayList

class PrintTest {
    private val t0 = 1_800_000_000_000L
    private val latte = Product("p-latte", "c-coffee", "Café Latte", 6_000)
    private val products = listOf(Fixtures.chips, Fixtures.soda, latte)
    private val categories = listOf(Category("c1", "Main Dishes"), Category("c-coffee", "Specialty Coffee"))
    private val k = Printer("AA", "K"); private val b = Printer("BB", "B"); private val r = Printer("CC", "R")
    private val all = PrintSettings(mapOf(PrintRole.Kitchen to k, PrintRole.Bar to b, PrintRole.Receipt to r), autoSlips = true, autoReceipts = true, businessId = "b1")
    private val s = SlipStrings("Kitchen", "Bar", "Table", "Takeaway", "Counter sale", "Order", "Waiter", "Customer", "Note", "Changed", "Cancelled", "MAY BE PRINTED TWICE")

    private fun item(id: String, p: Product = Fixtures.chips, qty: Int = 1, note: String? = null, status: ItemStatus = ItemStatus.New, at: Long = t0) =
        OrderItem(id, p.id, p.name, p.price, qty, note, status, sentAt = at)
    private fun order(vararg items: OrderItem) = Fixtures.order(updatedAt = t0, items = items)
    private fun plan(o: Order, seen: Map<String, String> = emptyMap(), set: PrintSettings = all, now: Long = t0) =
        PrintPlanner.plan(listOf(o), products.associateBy { it.id }, set, setOf("c-coffee"), seen, now)
    private fun text(b: ByteArray) = String(b, Charsets.US_ASCII)

    // ---- formatting ----
    @Test fun paperTextIsPlainAsciiAndCannotCarryCommands() {
        assertEquals("Cafe Creme x2 'hot'...", EscPos.plain("Café Crème ×2 ’hot’…"))
        assertEquals("a?@b", EscPos.plain("a\u001B@b"))
        val bytes = EscPos.encode(listOf(Line("Hi", bold = true, big = true, center = true)), 48)
        assertArrayEquals(byteArrayOf(0x1B, 0x40, 0x1B, 0x61, 1, 0x1B, 0x45, 1, 0x1D, 0x21, 0x11, 72, 105, 10), bytes.copyOf(14))
        assertArrayEquals(byteArrayOf(0x1D, 0x56, 66, 0), bytes.takeLast(4).toByteArray())
        assertEquals(1, EscPos.encode(listOf(Line("Hi", tall = true)), 48)[10].toInt()) // double height only, so the whole width counts
    }
    @Test fun aSlipQueuedByAnOlderVersionStillPrints() {
        assertEquals(Line("Table 4", bold = true, big = true, center = true), PosJson.decodeFromString(Line.serializer(), """{"text":"Table 4","bold":true,"big":true,"center":true}"""))
    }
    @Test fun longLinesWrapAtSpacesAndLoseNothing() {
        assertEquals(listOf("one two", "three"), EscPos.wrap("one two three", 8))
        assertEquals(listOf("abcdefgh", "ij"), EscPos.wrap("abcdefghij", 8))
        assertEquals(listOf(""), EscPos.wrap("", 8))
        listOf(24, 48, 16, 32).forEach { w -> EscPos.wrap("  Note: no onions please and a very very long wish " + "x".repeat(70), w).forEach { assertTrue(it.length <= w) } }
    }
    @Test fun slipShowsPlaceItemsAndNotes() {
        val lines = Slips.build(PrintRole.Kitchen, SlipKind.Cancelled, order().copy(note = "birthday"), listOf(item("i", qty = 2, note = "no chili")), "Table 4", "Neema", "14:32", 48, s).map { it.text }
        listOf("KITCHEN", "*** CANCELLED ***", "Table 4", "Order #7   14:32", "Waiter: Neema", "2 x Chips Kuku", "  Note: no chili", "Note: birthday").forEach { assertTrue("$it in $lines", it in lines) }
    }
    @Test fun printerStatusIsUnderstood() { 
        assertNull(BlePrinterLink.problemOf(0x12, 0x12)) // what a ready POS-8390 answered
        assertNull(BlePrinterLink.problemOf(null, null)) // a printer that says nothing
        assertNull(BlePrinterLink.problemOf(0xFF, 0x00)) // not a status byte
        assertEquals(PrintProblem.CoverOpen, BlePrinterLink.problemOf(0x16, 0x12))
        assertEquals(PrintProblem.NoPaper, BlePrinterLink.problemOf(0x32, 0x72))
        assertNull(BlePrinterLink.problemOf(0x12, 0x1E)) // paper is running low, still prints
    }

    // ---- planning ----
    @Test fun foodGoesToTheKitchenDrinksToTheBarBottlesNowhere() {
        val p = plan(order(item("a"), item("b", latte), item("c", Fixtures.soda, status = ItemStatus.Served), item("d", status = ItemStatus.Draft)))
        assertEquals(listOf(PrintRole.Kitchen to listOf("a"), PrintRole.Bar to listOf("b")), p.map { (it as Planned.Slip).role to it.items.map { i -> i.id } })
        val noBar = plan(order(item("a"), item("b", latte)), set = all.copy(printers = mapOf(PrintRole.Kitchen to k)))
        assertEquals(listOf("a", "b"), (noBar.single() as Planned.Slip).items.map { it.id })
    }
    @Test fun aTypedLineGoesToTheKitchen() {
        val typed = item("x").copy(productId = null, name = "Special pilau")
        assertEquals(PrintRole.Kitchen, (plan(order(typed)).single() as Planned.Slip).role)
    }
    @Test fun aPlaceWithOnePrinterPrintsItsSlipsThere() {
        val p = plan(order(item("a"), item("b", latte)), set = all.copy(printers = mapOf(PrintRole.Receipt to r))).single() as Planned.Slip
        assertEquals(PrintRole.Receipt, p.role); assertEquals(listOf("a", "b"), p.items.map { it.id })
        assertEquals("ORDER", Slips.build(p.role, p.kind, p.order, p.items, "T1", null, "14:32", 48, s).first().text)
    }
    @Test fun aWaitersPhonePrintsOnlyWhatItSent() {
        val own = all.copy(autoSlips = false, autoReceipts = false, ownSlips = true); val o = order(item("a"), item("b"))
        assertEquals(emptyList<Planned>(), plan(o, set = own))
        val mine = mapOf(PrintPlanner.itemKey("a") to PrintPlanner.MINE)
        val slip = plan(o, mine, own).single() as Planned.Slip
        assertEquals(listOf("a"), slip.items.map { it.id }); assertEquals(SlipKind.New, slip.kind)
        assertEquals(emptyList<Planned>(), plan(o, mine + slip.marks, own))
        assertEquals(SlipKind.Cancelled, (plan(order(item("a").copy(voided = true)), slip.marks, own).single() as Planned.Slip).kind)
        assertEquals(emptyList<Planned>(), plan(order(item("a").copy(voided = true)), mine, own)) // taken off before it was printed
    }
    @Test fun printedOnceThenOnlyChangesAndCancellations() {
        val o = order(item("a", qty = 2)); val seen = plan(o).single().marks
        assertEquals(emptyList<Planned>(), plan(o, seen))
        assertEquals(emptyList<Planned>(), plan(o.copy(items = listOf(item("a", qty = 2, status = ItemStatus.Ready))), seen))
        assertEquals(SlipKind.Changed, (plan(order(item("a", qty = 3)), seen).single() as Planned.Slip).kind)
        val gone = plan(order(item("a", qty = 2).copy(voided = true)), seen).single() as Planned.Slip
        assertEquals(SlipKind.Cancelled, gone.kind)
        assertEquals(emptyList<Planned>(), plan(o.copy(status = OrderStatus.Void), seen + gone.marks))
        assertEquals(SlipKind.Cancelled, (plan(o.copy(status = OrderStatus.Void), seen).single() as Planned.Slip).kind)
        assertEquals(emptyList<Planned>(), plan(o.copy(status = OrderStatus.Void))) // never printed, nothing to cancel
    }
    @Test fun oldWorkAndTheBaselineAreNotPrinted() {
        val paid = order(item("a")).copy(status = OrderStatus.Paid, closedAt = t0)
        assertEquals(2, plan(paid).size)
        assertEquals(emptyList<Planned>(), plan(paid, now = t0 + PrintPlanner.MAX_AGE_MS + 1))
        assertEquals(emptyList<Planned>(), plan(paid, PrintPlanner.baseline(listOf(paid), slips = true, receipts = true)))
        assertEquals(emptyList<Planned>(), plan(paid, set = all.copy(autoSlips = false, autoReceipts = false)))
    }
    @Test fun barIsGuessedFromTheNames() {
        listOf("Specialty Coffee", "Iced Coffee", "Teas", "Fresh Juices", "Mojito", "Milkshakes", "Vinywaji", "Soft Drinks").forEach { assertTrue(it, looksLikeBar(it)) }
        listOf("Main Dishes", "Steak", "Breakfast", "Barbecue", "Burgers", "Salads", "Vyakula").forEach { assertFalse(it, looksLikeBar(it)) }
    }

    // ---- the whole way, with a pretend printer ----
    private class Dao : PrintDao {
        val list = MutableStateFlow<List<PrintJob>>(emptyList()); val marks = HashMap<String, SeenRow>(); var id = 0L
        @Volatile var broken = false
        private fun ok() { if (broken) error("disk full") }
        override fun observeJobs() = list
        override suspend fun jobs(): List<PrintJob> { ok(); return list.value }
        override suspend fun insert(job: PrintJob): Long { val n = ++id; list.update { it + job.copy(id = n) }; return n }
        override suspend fun remove(id: Long) = list.update { l -> l.filter { it.id != id } }
                override suspend fun begun(id: Long): Int { val n = list.value.count { it.id == id }; list.update { l -> l.map { if (it.id == id) it.copy(maybePrinted = true) else it } }; return n }
        override suspend fun failed(id: Long, error: String) = list.update { l -> l.map { if (it.id == id) it.copy(attempts = it.attempts + 1, error = error) else it } }
        override suspend fun seen(): List<SeenRow> { ok(); return synchronized(marks) { marks.values.toList() } }
        override suspend fun mark(rows: List<SeenRow>) = synchronized(marks) { rows.forEach { marks[it.key] = it } }
        override suspend fun note(rows: List<SeenRow>) = synchronized(marks) { rows.forEach { marks.putIfAbsent(it.key, it) } }
        override suspend fun forget(before: Long) = Unit
    }
    private class Link : PrinterLink {
        val sent = CopyOnWriteArrayList<Pair<String, String>>()
        @Volatile var off: String? = null
        @Volatile var breakOnce = false
        @Volatile var tries = 0
        @Volatile var beforeBegun: () -> Unit = {}
        override fun scan() = emptyFlow<FoundPrinter>()
        override suspend fun send(address: String, data: ByteArray, begun: suspend () -> Unit) {
            if (address == off) throw PrintFailure(PrintProblem.NotFound)
            tries++; beforeBegun(); begun()
            if (breakOnce) { breakOnce = false; throw PrintFailure(PrintProblem.Broken) }
            sent += address to String(data, Charsets.US_ASCII)
        }
    }
    private val texts = object : PrintTexts {
        override val slips = s; override val total = "TOTAL"; override val copy = "COPY"; override val testTitle = "Test"
        override fun receipt(business: Business, order: Order, table: String?, staff: String?, columns: Int) = listOf(Line("DEMO", bold = true, big = true, center = true), Line("TOTAL ${order.total}", bold = true, tall = true))
        override fun title(role: PrintRole, slip: Boolean, order: Order, table: String?) = role.name
        override fun test(role: PrintRole, printer: Printer) = "test"
    }
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    @After fun stop() = scope.cancel()
    private val dao = Dao(); private val link = Link()
    private val world = MutableStateFlow(world())
    private fun world(vararg o: Order, business: String? = "b1") = PrintWorld(business, Fixtures.business, o.toList(), products, categories, listOf(Table("t1", "Table 1")), emptyList())
    private fun center(set: PrintSettings = all) = PrintCenter(dao, link, texts, world, { set }, {}, scope, { t0 }, { "14:32" }, retryMs = { 30 }, numberWaitMs = 300).also { it.start() }
    private fun until(what: String, f: () -> Boolean) { val end = System.currentTimeMillis() + 12_000; while (!f()) { check(System.currentTimeMillis() < end) { "timed out: $what; ${link.sent} ${dao.list.value}" }; Thread.sleep(5) } }

    @Test fun anOrderPrintsOnceAtBothPrinters() {
        center(); val o = order(item("a"), item("b", latte))
        world.value = world(o); until("two slips") { link.sent.size == 2 }
        world.value = world(o.copy(updatedAt = t0 + 1)); Thread.sleep(150)
        assertEquals(setOf("AA", "BB"), link.sent.map { it.first }.toSet()); assertEquals(2, link.sent.size)
        assertTrue(link.sent.first { it.first == "BB" }.second.contains("Cafe Latte"))
    }
    @Test fun aPrinterThatIsOffKeepsItsSlipAndDoesNotHoldUpTheOther() {
        link.off = "AA"; center(); world.value = world(order(item("a"), item("b", latte)))
        until("bar printed, kitchen failed") { link.sent.size == 1 && dao.list.value.singleOrNull()?.error == "NotFound" }
        link.off = null; until("kitchen printed") { link.sent.size == 2 && dao.list.value.isEmpty() }
        assertFalse(link.sent.last().second.contains("TWICE")) // nothing had reached the paper
    }
    @Test fun aSlipThatBrokeOffSaysItMayBeASecondCopy() {
        link.breakOnce = true; center(); world.value = world(order(item("a")))
        until("printed") { link.sent.size == 1 && dao.list.value.isEmpty() }
        assertTrue(link.sent.single().second.contains("MAY BE PRINTED TWICE"))
    }
    @Test fun waitsForTheOrderNumberButNotForever() {
        center(); val o = order(item("a")).copy(number = 0)
        world.value = world(o); Thread.sleep(100); assertEquals(0, link.sent.size)
        until("printed without a number") { link.sent.size == 1 }
        assertFalse(link.sent.single().second.contains("#"))
    }
    @Test fun nothingPrintsForAnotherBusinessOrSignedOut() {
        center(all.copy(businessId = "other")); world.value = world(order(item("a"))); Thread.sleep(150)
        world.value = world(order(item("b")), business = null); Thread.sleep(150)
        assertEquals(0, link.sent.size)
    }
    @Test fun switchingOnStartsFromNow() = runBlocking {
        val c = center(all.copy(autoSlips = false, autoReceipts = false)); val old = order(item("a"))
        world.value = world(old); Thread.sleep(100)
        c.setAuto(slips = true, receipts = true); Thread.sleep(150); assertEquals(0, link.sent.size)
        world.value = world(order(item("a"), item("n"))); until("only the new one") { link.sent.size == 1 }
    }
    private val own = all.copy(autoSlips = false, autoReceipts = false, ownSlips = true)
    private val byHand = all.copy(autoSlips = false, autoReceipts = false)
    @Test fun anOrderSentHerePrintsHere() = runBlocking {
        val c = center(own)
        c.sentHere("b1", setOf("a")); world.value = world(order(item("a"), item("b")))
        until("mine") { link.sent.size == 1 }; Thread.sleep(150); assertEquals(1, link.sent.size)
        c.sentHere("b1", setOf("a")); world.value = world(order(item("a"), item("b"))); Thread.sleep(150); assertEquals(1, link.sent.size) // told twice, printed once
    }
    @Test fun whatWasSentForAnotherBusinessIsNotPrintedLater() = runBlocking {
        val c = center(own.copy(businessId = "other")); c.sentHere("b1", setOf("a"))
        world.value = world(order(item("a"))); Thread.sleep(50)
        c.setAuto(slips = false, receipts = false, own = true); Thread.sleep(150); assertEquals(0, link.sent.size)
        c.sentHere("b1", setOf("b")); world.value = world(order(item("a"), item("b"))); until("from now on") { link.sent.size == 1 }
    }
    @Test fun printOrderPrintsTheWholeOrderThenOnlyWhatIsNewThenACopy() = runBlocking {
        val c = center(byHand.copy(printers = mapOf(PrintRole.Kitchen to k)))
        world.value = world(order(item("d", status = ItemStatus.Draft))); assertFalse(c.printOrder("o1")) // nothing sent yet
        val soda = item("c", Fixtures.soda, status = ItemStatus.Served)
        world.value = world(order(item("a", qty = 2), soda)); assertTrue(c.printOrder("o1")); until("first") { link.sent.size == 1 }
        link.sent[0].let { (to, t) -> assertEquals("AA", to); listOf("Table 1", "2 x Chips Kuku", "1 x Soda", "TOTAL: TZS 17,500").forEach { x -> assertTrue("$x in $t", x in t) }; assertFalse("COPY" in t) }
        val second = item("s", Fixtures.soda, status = ItemStatus.Served)
        world.value = world(order(item("a", qty = 2), soda, second)); c.printOrder("o1"); until("only the new soda") { link.sent.size == 2 }
        link.sent[1].second.let { assertTrue("1 x Soda" in it); assertFalse("Chips" in it); assertFalse("TOTAL" in it); assertFalse("COPY" in it) }
        c.printOrder("o1"); until("copy") { link.sent.size == 3 }
        link.sent[2].second.let { assertTrue("*** COPY ***" in it); assertTrue("Chips" in it) }
        world.value = world(order(item("a", qty = 3), soda, second)); c.printOrder("o1"); until("the change") { link.sent.size == 4 }
        link.sent[3].second.let { assertTrue("CHANGED" in it); assertTrue("3 x Chips" in it); assertFalse("Soda" in it) }
    }
    @Test fun printOrderSendsDrinksToTheBar() = runBlocking {
        val c = center(byHand); world.value = world(order(item("a"), item("b", latte))); c.printOrder("o1")
        until("both stations") { link.sent.size == 2 }
        assertTrue("Latte" in link.sent.first { it.first == "BB" }.second); assertTrue("Chips" in link.sent.first { it.first == "AA" }.second)
    }
    @Test fun printOrderDoesNotSwallowAChangeOnAStationThatPrintsByItself() = runBlocking {
        val c = center(); world.value = world(order(item("a"))); until("new") { link.sent.size == 1 }
        world.value = world(order(item("a", qty = 2))); c.printOrder("o1"); until("the change") { link.sent.size >= 2 }; Thread.sleep(200)
        assertEquals(1, link.sent.count { "CHANGED" in it.second })
    }
    @Test fun aCancellationGoesWhereTheSlipWentWhateverTheMenuSaysNow() {
        val o = order(item("b", latte)); val seen = plan(o).single().marks
        val gone = order(item("b", latte).copy(voided = true))
        for (now in listOf(latte.copy(categoryId = "c1"), latte.copy(needsPrep = false))) {
            val p = PrintPlanner.plan(listOf(gone), mapOf(now.id to now), all, setOf("c-coffee"), seen, t0).single() as Planned.Slip
            assertEquals(PrintRole.Bar, p.role); assertEquals(SlipKind.Cancelled, p.kind)
        }
        val late = t0 + PrintPlanner.MAX_AGE_MS + 1
        assertEquals(emptyList<Planned>(), plan(gone, seen, now = late)) // the kitchen has long dealt with it
        // a long-open table, offline: the dish was printed a minute ago, so its cancellation counts
        assertEquals(1, PrintPlanner.plan(listOf(gone), products.associateBy { it.id }, all, setOf("c-coffee"), seen, late, seenAt = mapOf(PrintPlanner.itemKey("b") to late - 60_000)).size)
    }
    @Test fun foodWithoutAKitchenPrinterIsNeverLost() {
        val barOnly = all.copy(printers = mapOf(PrintRole.Bar to b)); val m = products.associateBy { it.id }
        fun p(screen: Boolean) = PrintPlanner.plan(listOf(order(item("a"))), m, barOnly, emptySet(), emptyMap(), t0, kitchenScreen = screen).single()
        assertTrue(p(true) is Planned.Skip); assertEquals(PrintRole.Bar, (p(false) as Planned.Slip).role) // no screen in the kitchen: then on the only printer
        val none = all.without(PrintRole.Receipt); assertFalse(none.autoReceipts); assertTrue(none.autoSlips)
        assertFalse(none.without(PrintRole.Bar).without(PrintRole.Kitchen).autoSlips)
    }
    @Test fun paperOfOneBusinessNeverPrintsAtAnother() = runBlocking {
        link.off = "AA"; val c = center(); world.value = world(order(item("a"))); until("waits") { dao.list.value.singleOrNull()?.error != null }
        world.value = world(business = "b2"); Thread.sleep(50); link.off = null; c.retry(); Thread.sleep(200)
        assertEquals(0, link.sent.size); assertEquals(emptyList<PrintJob>(), c.jobs.first())
        world.value = world(order(item("a"))); until("back home") { link.sent.size == 1 }
    }
    @Test fun aRemovedSlipDoesNotComeOutAfterAll() = runBlocking {
        val c = center(); link.beforeBegun = { dao.list.value = emptyList() }
        world.value = world(order(item("a"))); until("tried") { link.tries > 0 }; Thread.sleep(100)
        assertEquals(0, link.sent.size); assertEquals(emptyList<PrintJob>(), c.jobs.first())
    }
    @Test fun lastNightsSlipWaitsForSomeoneToAsk() = runBlocking {
        dao.insert(PrintJob(businessId = "b1", role = "Kitchen", title = "old", lines = "[]", columns = 48, createdAt = t0 - PrintPlanner.MAX_AGE_MS - 1))
        val c = center(); world.value = world(); until("shown") { dao.list.value.single().error == "Old" }; assertEquals(0, link.sent.size)
        c.retry(); until("asked for") { link.sent.size == 1 }
    }
    @Test fun anAutomaticSlipIsAsOldAsItsOrder() = runBlocking {
        link.off = "AA"; center(); world.value = world(order(item("a", at = t0 - 3_600_000))); until("waits") { dao.list.value.size == 1 }
        assertEquals(t0 - 3_600_000, dao.list.value.single().createdAt)
    }
    private inner class Desk : PrintDesk {
        val told = CopyOnWriteArrayList<List<String>>(); val queued = CopyOnWriteArrayList<String>(); val taken = CopyOnWriteArrayList<String>()
        @Volatile var reachable = true
        @Volatile var order: Order? = null
        override suspend fun station(kinds: List<String>) = reachable.also { if (it) told += kinds }
        override suspend fun queued(id: String) { check(dao.id > 0); queued += id }
        override suspend fun take(id: String): PrintAsk? { taken += id; return order?.let { PrintAsk(id, it.id, "x", t0, it) } }
    }
    private fun ask(id: String, kind: String, at: Long = t0) = ChangeEvent(9, "print.upserted", "print", id, "asked", PosJson.encodeToJsonElement(PrintAsk.serializer(), PrintAsk(id, "o1", kind, at)))
    private fun helper(desk: Desk, set: PrintSettings) = PrintCenter(dao, link, texts, world, { set }, {}, scope, { t0 }, { "14:32" }, retryMs = { 30 }, numberWaitMs = 300, desk = desk).also { it.start() }
    @Test fun printsWhatAnIpadAsksForOnce() {
        val desk = Desk(); val c = helper(desk, byHand.copy(forOthers = true)); val paid = order(item("a")).copy(status = OrderStatus.Paid, receiptNo = 5, closedAt = t0)
        desk.order = paid; world.value = world(paid)
        c.changed(ask("r1", "receipt")); until("receipt") { link.sent.size == 1 }; assertEquals("CC", link.sent[0].first); assertFalse("COPY" in link.sent[0].second)
        c.changed(ask("r1", "receipt")); Thread.sleep(150); assertEquals(1, link.sent.size) // the same request again
        c.changed(ask("r2", "receipt")); until("a second one") { link.sent.size == 2 }; assertTrue("COPY" in link.sent[1].second)
        val open = order(item("a")); desk.order = open; world.value = world() // closed long ago or not here yet: the server's copy is used
        c.changed(ask("r3", "order")); until("order") { link.sent.size == 3 }; assertEquals("AA", link.sent[2].first)
        c.changed(ask("r4", "order", t0 - 10 * 60_000 - 1)); desk.order = null; c.changed(ask("r5", "order")); until("asked") { "r5" in desk.taken }; Thread.sleep(100)
        assertEquals(3, link.sent.size); assertFalse("r4" in desk.taken) // too old; and one that another device has
        assertEquals(listOf("r1", "r2", "r3"), desk.queued.toList())
        dao.broken = true; desk.order = open; c.changed(ask("r6", "order")); until("taken") { "r6" in desk.taken }; Thread.sleep(100)
        assertFalse("never says it worked when it did not", "r6" in desk.queued)
    }
    @Test fun aPhoneThatPrintedByHandBeforeTheUpdateHelpsWithoutAnySwitch() {
        val desk = Desk(); val c = helper(desk, byHand.copy(businessId = null, barCategories = setOf("c-coffee"))); val o = order(item("a")); desk.order = o; world.value = world(o)
        c.online(); until("told") { desk.told.lastOrNull() == listOf("order", "receipt") }; assertEquals(byHand.copy(barCategories = setOf("c-coffee")), c.settings.value.copy(announced = emptyList()))
        c.changed(ask("r1", "order")); until("printed") { link.sent.size == 1 }
        val own = Desk(); helper(own, byHand.copy(ownSlips = true)).online(); until("one that prints its own orders too") { own.told.size == 1 }
        val elsewhere = Desk(); helper(elsewhere, byHand.copy(businessId = "b2")).online(); Thread.sleep(100); assertEquals(0, elsewhere.told.size)
    }
    @Test fun aKitchenPrinterGetsTheOrderBeforeAPhoneWithOnlyTheReceiptPrinter() {
        val phone = Desk(); val o = order(item("a")); world.value = world(o); phone.order = o
        helper(phone, byHand.copy(printers = mapOf(PrintRole.Receipt to r))).changed(ask("r1", "order"))
        Thread.sleep(1_000); assertTrue(phone.taken.isEmpty()) // time for the kitchen's device
        until("nobody else took it") { link.sent.size == 1 }; assertEquals("CC", link.sent.single().first)
    }
    @Test fun switchesDoNotFollowToAnotherBusiness() {
        val s = all.copy(forOthers = false, announced = listOf("order")).belongingTo("b2")
        assertEquals(all.printers, s.printers); assertFalse(s.auto); assertTrue(s.helps); assertTrue(s.announced.isEmpty()); assertEquals(all, all.belongingTo("b1"))
    }
    @Test fun printsTheOrderAsTheServerHasItNow() {
        val desk = Desk(); val c = helper(desk, byHand.copy(forOthers = true)); world.value = world(order(item("a"), item("b", latte)))
        desk.order = order(item("a", qty = 3), item("b", latte).copy(voided = true)) // changed while this device was catching up
        c.changed(ask("r1", "order")); until("the newer order") { link.sent.size == 1 }; Thread.sleep(100)
        assertTrue("3 x Chips" in link.sent.single().second); assertFalse("Latte" in link.sent.single().second)
    }
    @Test fun leavesRequestsToTheDeviceThatPrintsForOthers() {
        val desk = Desk(); val o = order(item("a")); desk.order = o; world.value = world(o)
        for (s in listOf(byHand.copy(forOthers = false), all.copy(forOthers = false, autoSlips = false), byHand.copy(forOthers = true, businessId = "b2"), byHand.copy(forOthers = true, printers = emptyMap()))) helper(desk, s).changed(ask("x", "order"))
        helper(desk, byHand.copy(forOthers = true, printers = mapOf(PrintRole.Kitchen to k))).changed(ask("y", "receipt")) // no receipt printer
        Thread.sleep(150); assertEquals(emptyList<String>(), desk.taken)
    }
    @Test fun tellsTheServerWhetherItPrintsForOthers() = runBlocking {
        val desk = Desk(); val c = helper(desk, PrintSettings()); val both = listOf("order", "receipt"); val none = emptyList<String>(); world.value = world(); Thread.sleep(50)
        c.online(); Thread.sleep(100); assertEquals(emptyList<List<String>>(), desk.told) // a waiter's phone has nothing to say
        c.setPrinter(PrintRole.Kitchen, k); until("choosing a printer is enough") { desk.told.lastOrNull() == listOf("order") }
        c.setPrinter(PrintRole.Receipt, r); until("receipts too") { desk.told.lastOrNull() == both }; until("kept") { c.settings.value.announced == both }
        desk.reachable = false; c.setForOthers(false); Thread.sleep(100); assertEquals(both, c.settings.value.announced)
        desk.reachable = true; c.online(); until("told later") { desk.told.lastOrNull() == none }; until("kept") { c.settings.value.announced.isEmpty() }
        c.setForOthers(true); until("on again") { desk.told.lastOrNull() == both }
        c.setPrinter(PrintRole.Receipt, null); until("no receipts any more") { desk.told.lastOrNull() == listOf("order") }
        PrintRole.entries.forEach { c.setPrinter(it, null) }; until("no printer left") { desk.told.lastOrNull() == none }
    }
    @Test fun troubleWithTheQueueDoesNotStopTheTill() = runBlocking {
        dao.broken = true; val c = center(); c.sentHere("b1", setOf("a")); assertFalse(c.printOrder("o1")); Thread.sleep(50)
        dao.broken = false; world.value = world(order(item("a"))); until("goes on") { link.sent.size == 1 }
    }
    @Test fun aSecondReceiptIsMarkedAsACopy() = runBlocking {
        val c = center(all.copy(autoReceipts = false)); val paid = order(item("a", Fixtures.soda, status = ItemStatus.Served)).copy(status = OrderStatus.Paid, receiptNo = 5, closedAt = t0)
        repeat(2) { assertTrue(c.printReceipt(Fixtures.business, paid, "Table 1", "Neema")) }
        until("both") { link.sent.size == 2 }
        assertFalse(link.sent[0].second.contains("COPY")); assertTrue(link.sent[1].second.contains("*** COPY ***"))
    }
}
