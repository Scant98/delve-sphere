package com.delve.pos.data

import com.delve.pos.domain.KeptTeam
import com.delve.pos.data.api.ApiClient
import com.delve.pos.data.api.ApiResult
import com.delve.pos.data.db.PosDao
import com.delve.pos.data.session.SessionStore
import com.delve.pos.data.session.Settings
import com.delve.pos.data.sync.Connection
import com.delve.pos.data.sync.EntityKind
import com.delve.pos.data.sync.LocalStore
import com.delve.pos.data.sync.NO_SEQ
import com.delve.pos.data.sync.SyncEngine
import com.delve.pos.domain.AnswerShift
import com.delve.pos.domain.AttendanceMe
import com.delve.pos.domain.Business
import com.delve.pos.domain.ClockResult
import com.delve.pos.domain.CloseShift
import com.delve.pos.domain.Category
import com.delve.pos.domain.Eat
import com.delve.pos.domain.ItemStatus
import com.delve.pos.domain.NewItem
import com.delve.pos.domain.Order
import com.delve.pos.domain.OrderItem
import com.delve.pos.domain.OrderStatus
import com.delve.pos.domain.OrderType
import com.delve.pos.domain.PaymentMethod
import com.delve.pos.domain.PosJson
import com.delve.pos.domain.Product
import com.delve.pos.domain.Receipt
import com.delve.pos.domain.Session
import com.delve.pos.domain.ShiftAsk
import com.delve.pos.domain.ShiftClose
import com.delve.pos.domain.ShiftView
import com.delve.pos.domain.Staff
import com.delve.pos.domain.TillReport
import com.delve.pos.domain.Table
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.withContext
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.emitAll
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.KSerializer
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import java.util.UUID

enum class TableStatus { Free, Occupied, Billing }
data class TableState(val table: Table, val status: TableStatus, val orders: List<Order>)

/** An item the kitchen still has to deal with (status new / preparing / ready), with its order context. */
data class KitchenItem(
    val orderId: String, val orderNumber: Int, val orderType: OrderType, val tableName: String?,
    val customerName: String?, val orderNote: String?, val item: OrderItem,
)

data class OutboxStatus(val pending: Int, val failed: Int, val lastError: String?) {
    val syncing get() = pending > 0
}

sealed interface LoginResult {
    data object Success : LoginResult
    data object InvalidCredentials : LoginResult
    data object RateLimited : LoginResult
    /** Server not reachable (or wrong URL). */
    data object Offline : LoginResult
    data object InvalidServerUrl : LoginResult
    data class ServerError(val message: String) : LoginResult
    /** Another user's unsynced changes are on this device: re-login with `discardUnsynced = true` to drop them. */
    data class UnsyncedWorkOfOtherUser(val count: Int) : LoginResult
}

/**
 * THE api the UI uses. Reads are cold Flows backed by Room (they emit current state, then every change).
 * Commands are optimistic: they update local state immediately and are queued for the server (see OrderCommands).
 * A rejected command throws [CommandRejected].
 */
class PosRepository(
    private val dao: PosDao,
    private val store: LocalStore,
    private val api: ApiClient,
    private val engine: SyncEngine,
    private val sessionStore: SessionStore,
    private val settings: Settings,
    private val commands: OrderCommands,
    private val allowCleartext: Boolean,
    private val now: () -> Long = System::currentTimeMillis,
) {
    // ---- state ----
    val session: StateFlow<Session?> = sessionStore.session
    val connection: StateFlow<Connection> = engine.connection
    val serverUrl: StateFlow<String> = settings.serverUrl
    /** This device's theme id (plain preference; survives logout). */
    val themeId: StateFlow<String?> = settings.themeId
    fun setThemeId(id: String) = settings.setThemeId(id)
    /** Kitchen board new-ticket tone on/off (per device, default on; SPEC section 9). */
    val kitchenSound: StateFlow<Boolean> = settings.kitchenSound
    fun setKitchenSound(on: Boolean) = settings.setKitchenSound(on)
    val lastBusinessCode: String get() = settings.lastBusinessCode
    val lastUsername: String get() = settings.lastUsername
    /** The people of the sign-in page on this device (survives logout). */
    val team: StateFlow<KeptTeam?> = settings.team
    fun forgetTeam() = settings.forgetTeam()

    private val _sessionExpired = MutableStateFlow(false)
    /** True after the server rejected our token (401) until the next login. */
    val sessionExpired: StateFlow<Boolean> = _sessionExpired

    // ---- reads ----
    val business: Flow<Business?> = dao.observeEntities(EntityKind.Business).decode(Business.serializer()).map { it.firstOrNull() }
    val staff: Flow<List<Staff>> = dao.observeEntities(EntityKind.Staff).decode(Staff.serializer()).map { l -> l.sortedBy { it.name } }
    val categories: Flow<List<Category>> = dao.observeEntities(EntityKind.Category).decode(Category.serializer()).map { l -> l.sortedBy { it.sort } }
    val products: Flow<List<Product>> = dao.observeEntities(EntityKind.Product).decode(Product.serializer()).map { l -> l.sortedBy { it.name } }
    /** Active tables in natural order (T1, T2, T10...). */
    val tables: Flow<List<Table>> = dao.observeEntities(EntityKind.Table).decode(Table.serializer())
        .map { l -> l.filter { it.active }.sortedWith(compareBy({ it.zone ?: "" }, { naturalKey(it.name) })) }

    /** Waiters whose closing the cashier has not answered. */
    val shiftsWaiting: Flow<List<ShiftAsk>> = dao.observeEntities(EntityKind.Shift).decode(ShiftAsk.serializer())

    /** Orders in status `open`, newest first. */
    val ordersOpen: Flow<List<Order>> = orders(OrderStatus.Open)
    /** Orders waiting for payment (status `billing`), newest first. */
    val ordersBilling: Flow<List<Order>> = orders(OrderStatus.Billing)
    /** Orders paid or voided since 00:00 EAT today, most recently closed first. */
    val ordersToday: Flow<List<Order>> = flow { emitAll(dao.observeClosedSince(Eat.startOfDay(now())).decode(Order.serializer())) }

    fun order(id: String): Flow<Order?> = dao.observeOrder(id).map { json -> json?.let { PosJson.decodeFromString(Order.serializer(), it) } }.distinctUntilChanged()

    /** Free / occupied (open orders) / billing (any billing order) per active table. */
    val tableStates: Flow<List<TableState>> = combine(tables, dao.observeOrdersByStatus(listOf("open", "billing")).decode(Order.serializer())) { tables, orders ->
        tables.map { t ->
            val here = orders.filter { it.tableId == t.id }
            TableState(t, when {
                here.any { it.status == OrderStatus.Billing } -> TableStatus.Billing
                here.isNotEmpty() -> TableStatus.Occupied
                else -> TableStatus.Free
            }, here)
        }
    }

    /** Items in status new/preparing/ready across all non-void orders, oldest sent first. */
    val kitchenItems: Flow<List<KitchenItem>> = combine(dao.observeNonVoidOrders().decode(Order.serializer()), tables) { orders, tables ->
        val names = tables.associate { it.id to it.name }
        orders.flatMap { o ->
            o.items.filter { !it.voided && it.status in KITCHEN_STATUSES }
                .map { KitchenItem(o.id, o.number, o.type, o.tableId?.let(names::get), o.customerName, o.note, it) }
        }.sortedWith(compareBy({ it.item.sentAt ?: Long.MAX_VALUE }, { it.orderNumber }))
    }

    /** Unsent (pending) and rejected (failed) commands. Failed ones need the user: show a banner, offer [discardFailed]. */
    val outbox: Flow<OutboxStatus> = combine(dao.observeOutboxCounts(), dao.observeLastFailure()) { c, e -> OutboxStatus(c.pending, c.failed, e) }

    // ---- commands (optimistic + outboxed) ----
    suspend fun createOrder(
        type: OrderType, tableId: String? = null, customerName: String? = null, note: String? = null, items: List<NewItem> = emptyList(),
    ): Order = commands.createOrder(type, tableId, customerName, note, items)

    suspend fun addItems(orderId: String, items: List<NewItem>) = commands.addItems(orderId, items)
    suspend fun addItemAndSend(orderId: String, productId: String) = commands.addItemAndSend(orderId, NewItem(productId))
    /** A line typed by the cashier, sent to the kitchen in the same step. */
    suspend fun addCustomAndSend(orderId: String, name: String, price: Long) = commands.addItemAndSend(orderId, NewItem(null, customName = name, customPrice = price))
    suspend fun updateItem(orderId: String, itemId: String, qty: Int? = null, note: String? = null, voided: Boolean? = null) =
        commands.updateItem(orderId, itemId, qty, note, voided)
    suspend fun voidItem(orderId: String, itemId: String) = commands.voidItem(orderId, itemId)
    suspend fun sendToKitchen(orderId: String) = commands.sendToKitchen(orderId)
    suspend fun requestBill(orderId: String) = commands.requestBill(orderId)
    suspend fun pay(orderId: String, method: PaymentMethod, amount: Long, reference: String? = null) = commands.pay(orderId, method, amount, reference)
    suspend fun paySplit(orderId: String, parts: List<PayPart>) = commands.paySplit(orderId, parts)
    suspend fun setDiscount(orderId: String, amount: Long, reason: String? = null) = commands.setDiscount(orderId, amount, reason)
    suspend fun voidOrder(orderId: String, reason: String? = null) = commands.voidOrder(orderId, reason)
    suspend fun setItemStatus(orderId: String, itemId: String, status: ItemStatus) = commands.setItemStatus(orderId, itemId, status)

    /** Online only: `GET /orders/:id/receipt` (paid orders). */
    suspend fun fetchReceipt(orderId: String): ApiResult<Receipt> = api.receipt(orderId)

    fun retryAccess() = engine.kick()

    /** Online only (SPEC section 12): the caller's clock-in state, and clocking in / out with a fresh UUID. */
    suspend fun attendanceMe(): ApiResult<AttendanceMe> = api.attendanceMe()
    /** Online only (SPEC section 15). */
    suspend fun shift(): ApiResult<ShiftView> = api.shift()
    suspend fun closeShift(b: CloseShift): ApiResult<ShiftClose> = api.closeShift(b)
    suspend fun answerShift(id: String, confirm: Boolean, reason: String? = null): ApiResult<ShiftClose> = api.answerShift(id, AnswerShift(if (confirm) "confirm" else "return", reason))
    suspend fun tillReport(day: String): ApiResult<TillReport> = api.tillReport(day)
    suspend fun clock(clockIn: Boolean): ApiResult<ClockResult> = api.clock(UUID.randomUUID().toString(), clockIn)

    // ---- session ----
    suspend fun login(serverUrl: String, businessCode: String, username: String, pin: String, discardUnsynced: Boolean = false): LoginResult {
        val url = serverUrl.trim().trimEnd('/')
        val ok = url.startsWith("https://") || (allowCleartext && url.startsWith("http://"))
        if (!ok || url.toHttpUrlOrNull() == null) return LoginResult.InvalidServerUrl
        val code = businessCode.trim().uppercase()
        val user = username.trim()

        val unsynced = dao.pendingCount() + failedCount()
        val sameUser = code == settings.lastBusinessCode && user.equals(settings.lastUsername, ignoreCase = true)
        if (unsynced > 0 && !sameUser && settings.lastUserKey != null && !discardUnsynced) return LoginResult.UnsyncedWorkOfOtherUser(unsynced)

        settings.setServerUrl(url)
        return when (val r = api.login(code, user, pin)) {
            is ApiResult.Ok -> {
                val userKey = "${r.value.business.id}/${r.value.staff.id}"
                val sameBusiness = settings.lastUserKey?.substringBefore('/') == r.value.business.id
                store.tx {
                    if (!sameBusiness || discardUnsynced) { store.clearData(); dao.clearOutbox() }
                    store.setSeq(NO_SEQ) // always start from a fresh snapshot
                }
                settings.lastBusinessCode = code; settings.lastUsername = user; settings.lastUserKey = userKey
                settings.keepTeam(r.value.business, r.value.team)
                _sessionExpired.value = false
                sessionStore.save(Session(r.value.token, r.value.staff, r.value.business.id, r.value.business.code))
                LoginResult.Success
            }
            is ApiResult.Failure -> when {
                r.status == 401 || r.status == 400 || r.status == 422 -> LoginResult.InvalidCredentials
                r.status == 429 -> LoginResult.RateLimited
                else -> LoginResult.ServerError(r.message)
            }
            is ApiResult.NetworkError -> LoginResult.Offline
        }
    }

    /**
     * Revokes the token (best effort) and clears the session. Unsynced commands are kept (they replay after the same
     * user logs in again; check [outbox] first and warn); with an empty outbox the local data is wiped too.
     */
    // A response can switch the root screen and cancel the initiating UI scope during sign-out.
    suspend fun logout(): Unit = withContext(NonCancellable) {
        withTimeoutOrNull(3_000) { api.logout() }
        sessionStore.clear()
        if (dao.pendingCount() + failedCount() == 0) store.tx { store.clearData(); store.setSeq(NO_SEQ) }
    }

    /** Drops commands the server rejected (the banner's action) and re-syncs so local state matches the server. */
    suspend fun discardFailed() {
        dao.discardFailed()
        engine.resnapshot()
    }

    /** Called by the sync engine on 401. Data and outbox are kept; the UI returns to the login screen. */
    internal fun onTokenRejected() {
        sessionStore.clear()
        _sessionExpired.value = true
    }

    private suspend fun failedCount(): Int = dao.observeOutboxCounts().first().failed

    private fun orders(status: OrderStatus): Flow<List<Order>> =
        dao.observeOrdersByStatus(listOf(status.name.lowercase())).decode(Order.serializer())

    private fun <T> Flow<List<String>>.decode(serializer: KSerializer<T>): Flow<List<T>> =
        map { rows -> rows.mapNotNull { runCatching { PosJson.decodeFromString(serializer, it) }.getOrNull() } }.distinctUntilChanged()

    private companion object {
        val KITCHEN_STATUSES = setOf(ItemStatus.New, ItemStatus.Preparing, ItemStatus.Ready)

        /** "T10" sorts after "T2". */
        fun naturalKey(name: String): String = name.replace(Regex("\\d+")) { it.value.padStart(6, '0') }
    }
}
