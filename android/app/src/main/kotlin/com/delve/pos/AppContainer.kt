package com.delve.pos

import kotlinx.coroutines.delay
import com.delve.pos.print.PrintDesk
import com.delve.pos.data.api.ApiResult
import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import androidx.room.Room
import androidx.room.withTransaction
import com.delve.pos.data.OrderCommands
import com.delve.pos.data.PosRepository
import com.delve.pos.data.api.ApiClient
import com.delve.pos.data.db.PosDatabase
import com.delve.pos.data.db.RoomLocalStore
import com.delve.pos.data.session.SessionStore
import com.delve.pos.data.session.Settings
import com.delve.pos.data.sync.ChangeApplier
import com.delve.pos.data.sync.EntityKind
import com.delve.pos.data.sync.OutboxFlusher
import com.delve.pos.data.sync.SyncEngine
import com.delve.pos.domain.Business
import com.delve.pos.domain.Category
import com.delve.pos.domain.Order
import com.delve.pos.domain.PosJson
import com.delve.pos.domain.Product
import com.delve.pos.domain.Staff
import com.delve.pos.domain.Table
import com.delve.pos.print.BlePrinterLink
import com.delve.pos.print.PrintCenter
import com.delve.pos.print.PrintDatabase
import com.delve.pos.print.PrintPlanner
import com.delve.pos.print.PrintSettings
import com.delve.pos.print.PrintWorld
import com.delve.pos.ui.counter.ReceiptText
import com.delve.pos.ui.print.AndroidPrintTexts
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.conflate
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.serialization.KSerializer
import okhttp3.OkHttpClient
import java.util.UUID
import java.util.concurrent.TimeUnit

/** Wires the object graph by hand. The UI only ever touches [repo]. */
class AppContainer(context: Context) {
    private val appScope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    private val settings = Settings(context, BuildConfig.DEFAULT_SERVER_URL)
    private val sessionStore = SessionStore(context)
    private val db = Room.databaseBuilder(context, PosDatabase::class.java, "delve-pos.db").build()
    private val store = RoomLocalStore(db)
    /** How far this device's clock is behind the server's, from the last answer. */
    @Volatile private var clockOffset = 0L
    private val http = OkHttpClient.Builder()
        .addNetworkInterceptor { chain -> chain.proceed(chain.request()).also { r -> r.headers.getDate("Date")?.let { clockOffset = it.time - System.currentTimeMillis() } } }
        .connectTimeout(10, TimeUnit.SECONDS).readTimeout(20, TimeUnit.SECONDS).writeTimeout(20, TimeUnit.SECONDS)
        .build()
    private val api = ApiClient(http, baseUrl = { settings.serverUrl.value }, token = { sessionStore.session.value?.token },
        onAccessChanged = sessionStore::setAccessPaused)
    private val applier = ChangeApplier(store)
    private val flusher = OutboxFlusher(api, store, applier) { sessionStore.session.value?.accessPaused == true }
    private val engine = SyncEngine(api, store, applier, flusher, appScope, onUnauthorized = { repo.onTokenRejected() },
        onOpen = { printing.online() }, onChange = { printing.changed(it) }, onSnapshot = { settings.keepTeam(it.business, it.team) })
    private val commands = OrderCommands(
        store, session = { sessionStore.session.value }, now = System::currentTimeMillis,
        newId = { UUID.randomUUID().toString() }, onEnqueued = engine::kick,
        onSending = { business, ids -> printing.sentHere(business, ids) },
    )

    val repo: PosRepository = PosRepository(db.dao(), store, api, engine, sessionStore, settings, commands, BuildConfig.ALLOW_CLEARTEXT)

    private val printDb = Room.databaseBuilder(context, PrintDatabase::class.java, "delve-print.db").build()
    private val now = { System.currentTimeMillis() + clockOffset }
    val printing = PrintCenter(
        printDb.dao(), BlePrinterLink(context), AndroidPrintTexts(context), printWorld(),
        load = { settings.printing?.let { runCatching { PosJson.decodeFromString(PrintSettings.serializer(), it) }.getOrNull() } ?: PrintSettings() },
        save = { settings.printing = PosJson.encodeToString(PrintSettings.serializer(), it) },
        scope = appScope, now = now, clock = { ReceiptText.eat(it).substring(11, 16) }, desk = printDesk(),
    )

    private fun printDesk() = object : PrintDesk {
        override suspend fun station(kinds: List<String>) = api.printStation(settings.deviceId, kinds) is ApiResult.Ok
        override suspend fun take(id: String) = again { api.takePrint(id, settings.deviceId) }
        override suspend fun queued(id: String) { again { api.printQueued(id, settings.deviceId) } }
        private suspend fun <T> again(call: suspend () -> ApiResult<T>): T? {
            repeat(4) { n ->
                val r = call()
                if (r is ApiResult.Ok) return r.value
                if (r is ApiResult.Failure && r.status < 500 && r.status != 429) return null
                delay(1_000L shl n)
            }
            return null
        }
    }

    /** Read in one transaction: an order must never be looked at with half a menu. */
    private fun printWorld() = combine(db.invalidationTracker.createFlow("entity", "orders").conflate(), sessionStore.session) { _, s -> s }.map { s ->
        val read = System.nanoTime()
        db.withTransaction {
            val dao = db.dao()
            suspend fun <T> all(kind: String, k: KSerializer<T>) = dao.entities(kind).mapNotNull { runCatching { PosJson.decodeFromString(k, it) }.getOrNull() }
            PrintWorld(
                s?.takeIf { !it.accessPaused }?.businessId, all(EntityKind.Business, Business.serializer()).firstOrNull(),
                dao.ordersToPrint(now() - 2 * PrintPlanner.MAX_AGE_MS).mapNotNull { runCatching { PosJson.decodeFromString(Order.serializer(), it) }.getOrNull() },
                all(EntityKind.Product, Product.serializer()), all(EntityKind.Category, Category.serializer()).sortedBy { it.sort },
                all(EntityKind.Table, Table.serializer()), all(EntityKind.Staff, Staff.serializer()), read,
            )
        }
    }

    init {
        printing.start()
        // Sync runs exactly while someone is logged in; it resumes from the persisted seq/outbox after a process restart.
        appScope.launch {
            sessionStore.session.map { it != null }.distinctUntilChanged().collect { loggedIn ->
                if (loggedIn) engine.start() else engine.stop()
            }
        }
        appScope.launch {
            sessionStore.session.map { it?.accessPaused }.distinctUntilChanged().collect { paused ->
                if (paused != null) engine.kick()
            }
        }
        // Network came back: retry immediately instead of waiting out the backoff.
        context.getSystemService(ConnectivityManager::class.java)?.registerDefaultNetworkCallback(
            object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) = engine.kick()
            },
        )
    }
}
