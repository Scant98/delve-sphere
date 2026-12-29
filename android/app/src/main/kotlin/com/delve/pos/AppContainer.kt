package com.delve.pos

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import androidx.room.Room
import com.delve.pos.data.OrderCommands
import com.delve.pos.data.PosRepository
import com.delve.pos.data.api.ApiClient
import com.delve.pos.data.db.PosDatabase
import com.delve.pos.data.db.RoomLocalStore
import com.delve.pos.data.session.SessionStore
import com.delve.pos.data.session.Settings
import com.delve.pos.data.sync.ChangeApplier
import com.delve.pos.data.sync.OutboxFlusher
import com.delve.pos.data.sync.SyncEngine
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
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
    private val http = OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS).readTimeout(20, TimeUnit.SECONDS).writeTimeout(20, TimeUnit.SECONDS)
        .build()
    private val api = ApiClient(http, baseUrl = { settings.serverUrl.value }, token = { sessionStore.session.value?.token },
        onAccessChanged = sessionStore::setAccessPaused)
    private val applier = ChangeApplier(store)
    private val flusher = OutboxFlusher(api, store, applier) { sessionStore.session.value?.accessPaused == true }
    private val engine = SyncEngine(api, store, applier, flusher, appScope, onUnauthorized = { repo.onTokenRejected() })
    private val commands = OrderCommands(
        store, session = { sessionStore.session.value }, now = System::currentTimeMillis,
        newId = { UUID.randomUUID().toString() }, onEnqueued = engine::kick,
    )

    val repo: PosRepository = PosRepository(db.dao(), store, api, engine, sessionStore, settings, commands, BuildConfig.ALLOW_CLEARTEXT)

    init {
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
