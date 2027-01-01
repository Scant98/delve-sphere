package com.delve.pos.print

import com.delve.pos.domain.Business
import com.delve.pos.domain.Category
import com.delve.pos.domain.ChangeEvent
import com.delve.pos.domain.ItemStatus
import com.delve.pos.domain.Money
import com.delve.pos.domain.Module
import com.delve.pos.domain.Order
import com.delve.pos.domain.OrderItem
import com.delve.pos.domain.PosJson
import com.delve.pos.domain.PrintAsk
import com.delve.pos.domain.Product
import com.delve.pos.domain.Staff
import com.delve.pos.domain.Table
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.builtins.ListSerializer
import java.util.Collections

/** The server drops a request that nobody took for this long: the customer has left. */
private const val ASK_AGE_MS = 10 * 60_000L
private const val ORDER_WAIT_MS = 2_000L

/** Everything the printing needs to know of the business. [businessId] is who is signed in now; null: nobody. */
data class PrintWorld(
    val businessId: String?, val business: Business?, val orders: List<Order>, val products: List<Product>,
    val categories: List<Category>, val tables: List<Table>, val staff: List<Staff>,
    /** When it was read: an older picture never replaces a newer one. */
    val read: Long = System.nanoTime(),
)

/** The texts, in the language of the device. */
interface PrintTexts {
    val slips: SlipStrings
    val total: String
    val copy: String
    val testTitle: String
    fun receipt(business: Business, order: Order, table: String?, staff: String?, columns: Int): List<Line>
    /** What the queue calls a job. [slip]: an order slip, not a customer receipt. */
    fun title(role: PrintRole, slip: Boolean, order: Order, table: String?): String
    fun test(role: PrintRole, printer: Printer): String
}

/** The server's side of printing for devices that reach no printer themselves. */
interface PrintDesk {
    /** Says what this device prints for them. False: the server was not reached. */
    suspend fun station(kinds: List<String>): Boolean
    /** Null: another device has it, it is too old, or the server was not reached. */
    suspend fun take(id: String): PrintAsk?
    /** It is in the queue here: only now the one who asked hears that it worked. */
    suspend fun queued(id: String)
}

/**
 * Printing on this device: remembers the printers, plans slips and receipts from the orders as they arrive, and works through the queue.
 * A slip that cannot be printed stays in the queue, is tried again, and is shown to the user until it is printed or removed.
 */
class PrintCenter(
    private val dao: PrintDao,
    private val link: PrinterLink,
    private val texts: PrintTexts,
    private val world: Flow<PrintWorld>,
    private val load: () -> PrintSettings,
    private val save: (PrintSettings) -> Unit,
    private val scope: CoroutineScope,
    /** The server's clock as well as we know it: slips are dated by the server. */
    private val now: () -> Long,
    private val clock: (Long) -> String,
    private val retryMs: (Int) -> Long = { n -> minOf(60_000L, 4_000L shl (n - 1).coerceIn(0, 4)) },
    private val numberWaitMs: Long = 5_000,
    private val desk: PrintDesk? = null,
) {
    private val _settings = MutableStateFlow(load())
    val settings: StateFlow<PrintSettings> = _settings
    /** Who is signed in. Paper of another business neither prints nor shows. */
    private val signedIn = MutableStateFlow<String?>(null)
    val jobs: Flow<List<PrintJob>> = combine(dao.observeJobs(), signedIn) { l, b -> l.filter { it.businessId == b } }
    fun scan() = link.scan()

    private val planning = Mutex()
    private val wake = Channel<Unit>(Channel.CONFLATED)
    private val retryAt = HashMap<Long, Long>()
    private val waiting = HashMap<String, Long>()
    @Volatile private var last: PrintWorld? = null
    /** The last time someone tapped Try again: that also lets old slips through. */
    @Volatile private var askedAt = 0L

    fun start() {
        scope.launch {
            keepGoing {
                dao.forget(now() - 30 * 24 * 3600_000L)
                combine(world, _settings) { w, _ -> w }.collectLatest { w ->
                    newest(w)
                    // An order made here is printed once the server has numbered it, or after a few seconds when there is no connection.
                    while (planning.withLock { plan(newest(w), _settings.value) }) delay(500)
                }
            }
        }
        scope.launch { keepGoing { work() } }
    }

    private fun newest(w: PrintWorld): PrintWorld = synchronized(waiting) {
        val n = last?.takeIf { it.read > w.read } ?: w
        last = n
        if (signedIn.value != n.businessId) { signedIn.value = n.businessId; wake.trySend(Unit) }
        n
    }

    /** Trouble with the storage of the queue (a full device) must never take the till down: it goes on when the trouble is over. */
    private suspend fun keepGoing(block: suspend () -> Unit) { while (true) { tried(Unit, block); delay(5_000) } }
    private suspend fun <T> tried(otherwise: T, block: suspend () -> T): T = try { block() } catch (e: CancellationException) { throw e } catch (_: Exception) { otherwise }

    // ---------- settings ----------
    private fun update(f: (PrintSettings) -> PrintSettings) = synchronized(this) { val s = f(_settings.value); save(s); _settings.value = s }
    fun setPrinter(role: PrintRole, printer: Printer?) {
        val b = last?.businessId
        update { if (printer == null) it.without(role) else (if (b == null) it else it.belongingTo(b)).copy(printers = it.printers + (role to printer)) }
        soon(); online()
    }
    fun setBar(categories: Set<String>) = update { it.copy(barCategories = categories) }
    fun barOf(categories: List<Category>, s: PrintSettings = _settings.value): Set<String> = s.barCategories ?: categories.filter { looksLikeBar(it.name) }.map { it.id }.toSet()

    /** Switching on starts from now: what was sent or paid before is not printed. */
    suspend fun setAuto(slips: Boolean, receipts: Boolean, own: Boolean = false) = tried(Unit) { planning.withLock {
        val w = last?.takeIf { it.businessId != null && it.business?.id == it.businessId } ?: return@withLock
        val old = _settings.value.belongingTo(w.businessId!!)
        val seen = dao.seen().associate { it.key to it.value }
        dao.mark(PrintPlanner.baseline(w.orders, slips && !old.autoSlips, receipts && !old.autoReceipts, seen).rows())
        update { it.belongingTo(w.businessId!!).copy(autoSlips = slips, autoReceipts = receipts, ownSlips = own) }
        online()
    } }
    suspend fun setForOthers(on: Boolean) = tried(Unit) { planning.withLock {
        val b = last?.businessId ?: return@withLock
        update { it.belongingTo(b).copy(forOthers = on) }
        online()
    } }

    /** Lines that this device is about to send to the kitchen. Told before the sale is saved, so a crash in between loses no slip. */
    suspend fun sentHere(businessId: String, itemIds: Set<String>) = tried(Unit) {
        val s = _settings.value
        if (s.ownSlips && s.businessId == businessId) dao.note(itemIds.associate { PrintPlanner.itemKey(it) to PrintPlanner.MINE }.rows())
    }

    private fun Map<String, String>.rows() = now().let { t -> map { SeenRow(it.key, it.value, t) } }

    // ---------- planning ----------
    /** @return true when something waits for its number and must be looked at again. */
    private suspend fun plan(w: PrintWorld, s: PrintSettings): Boolean {
        if (!s.plans || w.business == null || w.businessId != s.businessId || w.business.id != w.businessId) return false
        val t = now()
        val steady = System.nanoTime() / 1_000_000 // now() follows the server's clock and may jump
        val rows = dao.seen(); val seen = rows.associate { it.key to it.value }
        val planned = PrintPlanner.plan(w.orders, w.products.associateBy { it.id }, s, barOf(w.categories, s), seen, t, kitchenScreen = Module.Kitchen in w.business.modules, rows.associate { it.key to it.at })
        var again = false
        for (p in planned) {
            val unnumbered = p.order.number == 0 || (p is Planned.PaidReceipt && p.order.receiptNo == null)
            if (unnumbered && p !is Planned.Skip && steady - waiting.getOrPut(p.marks.keys.first()) { steady } < numberWaitMs) { again = true; continue }
            waiting -= p.marks.keys
            dao.plan(p.marks.rows(), jobOf(w, w.business, s, p, total = false))
            wake.trySend(Unit)
        }
        return again
    }

    private fun PrintWorld.table(o: Order) = tables.firstOrNull { it.id == o.tableId }?.name
    private fun PrintWorld.waiter(o: Order) = o.staffName ?: staff.firstOrNull { it.id == o.staffId }?.name

    private fun jobOf(w: PrintWorld, b: Business, s: PrintSettings, p: Planned, total: Boolean): PrintJob? = when (p) {
        is Planned.Skip -> null
        is Planned.Slip -> slipJob(w, b, s, p.order, p.role, p.kind, p.items, total, null, p.items.mapNotNull { it.sentAt }.maxOrNull()?.takeIf { p.kind == SlipKind.New } ?: now())
        is Planned.PaidReceipt -> receiptJob(b, p.order, w.table(p.order), w.waiter(p.order), s.printers.getValue(PrintRole.Receipt).columns, null)
    }
    private fun slipJob(w: PrintWorld, b: Business, s: PrintSettings, o: Order, role: PrintRole, kind: SlipKind, items: List<OrderItem>, total: Boolean, heading: String?, at: Long): PrintJob {
        val columns = s.printers.getValue(role).columns
        // The only printer makes everything, so its slips do not say "Bar".
        val station = if (role == PrintRole.Bar && s.printers.size == 1) PrintRole.Receipt else role
        // The total is of the whole order, so it only stands under the whole order.
        val sum = if (total && kind == SlipKind.New && items.size == o.items.count { !it.voided }) "${texts.total}: ${Money.format(o.total)}" else null
        return job(b.id, role, texts.title(role, true, o, w.table(o)), Slips.build(station, kind, o, items, w.table(o), w.waiter(o), clock(at), columns, texts.slips, sum, heading), columns)
            .let { if (total) it else it.copy(createdAt = at) } // by itself: as old as the order, not as the queue
    }
    private fun receiptJob(b: Business, o: Order, table: String?, staff: String?, columns: Int, heading: String?) =
        job(b.id, PrintRole.Receipt, texts.title(PrintRole.Receipt, false, o, table), listOfNotNull(heading?.let { Line("*** $it ***", bold = true, center = true) }) + texts.receipt(b, o, table, staff, columns), columns)
    private fun job(businessId: String, role: PrintRole, title: String, lines: List<Line>, columns: Int) =
        PrintJob(businessId = businessId, role = role.name, title = title, lines = PosJson.encodeToString(ListSerializer(Line.serializer()), lines), columns = columns, createdAt = now())

    // ---------- on request ----------
    /** The receipt of a paid order. A second one says that it is a copy. False: no receipt printer chosen. */
    suspend fun printReceipt(b: Business, o: Order, table: String?, staff: String?): Boolean = tried(false) { planning.withLock {
        val printer = _settings.value.printers[PrintRole.Receipt] ?: return@withLock false
        val key = PrintPlanner.receiptKey(o.id)
        val heading = if (dao.seen().any { it.key == key }) texts.copy else null
        dao.plan(mapOf(key to "1").rows(), receiptJob(b, o, table, staff, printer.columns, heading))
        wake.trySend(Unit)
        true
    } }

    /**
     * The order on paper for the waiter to take to the kitchen. What is new or changed since the last paper prints alone, at the station that
     * makes it, so nothing is cooked twice; with nothing new it is the whole order again, marked as a copy. False: no printer, or nothing sent yet.
     */
    suspend fun printOrder(orderId: String, asked: Order? = null): Boolean = tried(false) { planning.withLock {
        val w = newest(world.first()); val s = _settings.value
        val b = w.business?.takeIf { it.id == w.businessId } ?: return@withLock false
        // [asked] is the server's copy, newer than what this device may have while it catches up.
        val o = asked ?: w.orders.firstOrNull { it.id == orderId } ?: return@withLock false
        val sent = o.items.filter { !it.voided && it.status != ItemStatus.Draft }
        if (sent.isEmpty() || s.printers.isEmpty()) return@withLock false
        val seen = dao.seen().associate { it.key to it.value }
        val slips = PrintPlanner.missing(o, w.products.associateBy { it.id }, s, barOf(w.categories, s), seen)
        slips.forEach { dao.plan(it.marks.rows(), jobOf(w, b, s, it, total = true)) }
        if (slips.isEmpty()) dao.insert(slipJob(w, b, s, o, s.slipRole(drink = false, kitchenScreen = false) ?: s.printers.keys.first(), SlipKind.New, sent, true, texts.copy, now()))
        wake.trySend(Unit)
        true
    } }
    suspend fun printTest(role: PrintRole) = tried(Unit) {
        val p = _settings.value.printers[role]; val b = signedIn.value
        if (p != null && b != null) {
            dao.insert(job(b, role, texts.testTitle, texts.test(role, p).lines().mapIndexed { i, l -> Line(l, bold = i == 0, big = i == 0, center = true) }, p.columns))
            wake.trySend(Unit)
        }
    }

    // ---------- for iPads and computers ----------
    private val telling = Mutex()
    private val handled = Collections.synchronizedSet(HashSet<String>())

    /** Tells the server whether this device prints for the others: on every connection, and when it changes. */
    fun online() { scope.launch { tried(Unit) { telling.withLock {
        val b = newest(world.first()).businessId
        // Printers chosen by hand only, before 0.7.1, were not tied to a business yet.
        if (b != null && _settings.value.let { it.businessId == null && it.printers.isNotEmpty() }) update { it.belongingTo(b) }
        val s = _settings.value
        if (desk == null || b == null || s.businessId != b || (s.helpsWith.isEmpty() && s.announced.isEmpty())) return@withLock
        if (desk.station(s.helpsWith) && s.announced != s.helpsWith) update { it.copy(announced = s.helpsWith) }
    } } } }

    fun changed(e: ChangeEvent) {
        if (e.entity != "print" || e.action != "asked" || desk == null) return
        val ask = e.data?.let { runCatching { PosJson.decodeFromJsonElement(PrintAsk.serializer(), it) }.getOrNull() } ?: return
        scope.launch { tried(Unit) { printFor(ask, desk) } }
    }
    private suspend fun printFor(ask: PrintAsk, desk: PrintDesk) {
        val s = _settings.value
        if (ask.kind !in s.helpsWith || now() - ask.at > ASK_AGE_MS || newest(world.first()).businessId != s.businessId) return
        if (!handled.add(ask.id)) return
        // A device with a printer in the kitchen or at the bar goes first; one with only the receipt printer steps in when there is none.
        if (ask.kind == "order" && s.printers.keys.all { it == PrintRole.Receipt }) delay(ORDER_WAIT_MS)
        val o = desk.take(ask.id)?.order ?: return
        val w = newest(world.first())
        if (w.businessId != s.businessId || w.business == null) return // signed out meanwhile
        if (if (ask.kind == "receipt") printReceipt(w.business, o, w.table(o), w.waiter(o)) else printOrder(o.id, o)) desk.queued(ask.id)
    }

    // ---------- the queue ----------
    private fun soon() { synchronized(retryAt) { retryAt.clear() }; wake.trySend(Unit) }
    fun retry() { askedAt = now(); soon() }
    suspend fun remove(id: Long) = tried(Unit) { dao.remove(id) }

    /** Last night's order must not come out of the printer this morning. It stays in the list until someone prints or removes it. */
    private fun old(j: PrintJob) = now() - maxOf(j.createdAt, askedAt) > PrintPlanner.MAX_AGE_MS

    private suspend fun work() {
        while (true) {
            val all = dao.jobs().filter { it.businessId == signedIn.value }; val t = System.currentTimeMillis()
            all.filter { old(it) && it.error != PrintProblem.Old.name }.forEach { dao.failed(it.id, PrintProblem.Old.name) }
            val jobs = all.filterNot { old(it) }
            // The oldest job of each printer goes first; a printer that is off does not hold up the others.
            val heads = jobs.groupBy { addressOf(it) }.map { (_, l) -> l.first() }.sortedBy { it.id }
            val due = synchronized(retryAt) { retryAt.keys.retainAll(jobs.map { it.id }.toSet()); heads.firstOrNull { (retryAt[it.id] ?: 0) <= t } }
            if (due != null) { attempt(due); continue }
            val next = synchronized(retryAt) { heads.mapNotNull { retryAt[it.id] }.minOrNull() }
            withTimeoutOrNull(((next ?: Long.MAX_VALUE) - t).coerceIn(50, 60_000)) { wake.receive() }
        }
    }
    private fun addressOf(j: PrintJob) = _settings.value.printers[PrintRole.valueOf(j.role)]?.address ?: "none:${j.role}"

    /** Removed, or another business signed in, while the printer was being reached: not a word of it goes out. */
    private class Dropped : Exception()

    private suspend fun attempt(j: PrintJob) {
        try {
            val printer = _settings.value.printers[PrintRole.valueOf(j.role)] ?: throw PrintFailure(PrintProblem.NotFound)
            val lines = PosJson.decodeFromString(ListSerializer(Line.serializer()), j.lines)
            val again = if (j.maybePrinted) listOf(Line("*** ${texts.slips.again} ***", bold = true, center = true)) else emptyList()
            link.send(printer.address, EscPos.encode(again + lines, j.columns)) { if (signedIn.value != j.businessId || dao.begun(j.id) == 0) throw Dropped() }
            dao.remove(j.id)
        } catch (e: CancellationException) {
            throw e
        } catch (_: Dropped) {
            // nothing to do: it is gone, or waits for its own business
        } catch (e: Exception) {
            synchronized(retryAt) { retryAt[j.id] = System.currentTimeMillis() + retryMs(j.attempts + 1) }
            dao.failed(j.id, ((e as? PrintFailure)?.problem ?: PrintProblem.Broken).name)
        }
    }
}
