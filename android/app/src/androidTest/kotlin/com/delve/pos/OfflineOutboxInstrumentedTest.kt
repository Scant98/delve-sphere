package com.delve.pos

import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.delve.pos.data.OrderCommands
import com.delve.pos.data.api.ApiClient
import com.delve.pos.data.api.ApiResult
import com.delve.pos.data.db.PosDatabase
import com.delve.pos.data.db.RoomLocalStore
import com.delve.pos.data.sync.ChangeApplier
import com.delve.pos.data.sync.OutboxFlusher
import com.delve.pos.data.sync.SyncEngine
import com.delve.pos.domain.NewItem
import com.delve.pos.domain.Order
import com.delve.pos.domain.OrderStatus
import com.delve.pos.domain.OrderType
import com.delve.pos.domain.PaymentMethod
import com.delve.pos.domain.PosJson
import com.delve.pos.domain.Product
import com.delve.pos.domain.Session
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import okhttp3.OkHttpClient
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.util.UUID

/**
 * On-device proof against a live dev server (http://10.0.2.2:3200, DEMO data): a cashier works while the server is
 * unreachable (order + payment stay local, queued in the Room outbox), then connectivity returns and the outbox
 * drains in order, creating exactly one paid order on the server. Run: ./gradlew connectedDebugAndroidTest
 */
@RunWith(AndroidJUnit4::class)
class OfflineOutboxInstrumentedTest {
    private val live = "http://10.0.2.2:3200"
    private val dead = "http://10.0.2.2:1"

    @Test fun offlineOrderAndPaymentSyncExactlyOnceWhenBackOnline() = runBlocking {
        var baseUrl = live
        var token: String? = null
        val api = ApiClient(OkHttpClient(), baseUrl = { baseUrl }, token = { token })
        val login = (api.login("DEMO", "cashier", "333333") as ApiResult.Ok).value
        token = login.token

        val db = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext(), PosDatabase::class.java).build()
        val store = RoomLocalStore(db)
        val applier = ChangeApplier(store)
        val job = Job()
        val engine = SyncEngine(api, store, applier, OutboxFlusher(api, store, applier), CoroutineScope(job + Dispatchers.IO),
            onUnauthorized = { error("unexpected 401") }, initialBackoffMs = 300, maxBackoffMs = 600)
        try {
            // 1. online: initial snapshot lands in Room
            engine.start()
            withTimeout(15_000) { while (store.seq() < 0) delay(50) }
            val products = db.dao().entities("product").map { PosJson.decodeFromString(Product.serializer(), it) }
            val pilau = products.first { it.name == "Pilau" }

            // 2. go offline, take an order and a full cash payment
            baseUrl = dead
            val commands = OrderCommands(store, { Session(login.token, login.staff, login.business.id, "DEMO") },
                System::currentTimeMillis, { UUID.randomUUID().toString() }, engine::kick)
            val order = commands.createOrder(OrderType.Counter, null, "Offline Asha", null, listOf(NewItem(pilau.id, 2)))
            commands.pay(order.id, PaymentMethod.Cash, 20_000)
            val local = store.getOrder(order.id)!!.order
            assertEquals(OrderStatus.Paid, local.status); assertEquals(12_000L, local.total)
            assertEquals(2, db.dao().pendingCount())
            delay(1_500) // retries against the dead server must not drop anything
            assertEquals(2, db.dao().pendingCount())
            assertEquals(OrderStatus.Paid, store.getOrder(order.id)!!.order.status)

            // 3. back online: drains in order
            baseUrl = live
            engine.kick()
            withTimeout(20_000) { while (db.dao().pendingCount() > 0) delay(100) }

            // 4. server has exactly one paid order with our client id; Room converged to the server's numbers
            val serverOrder = (api.execute("GET", "/orders/${order.id}", null) as ApiResult.Ok).value
                .let { PosJson.decodeFromString(Order.serializer(), it) }
            assertEquals(OrderStatus.Paid, serverOrder.status); assertEquals(1, serverOrder.payments.size)
            assertTrue(serverOrder.number > 0 && serverOrder.receiptNo != null)
            withTimeout(10_000) { while ((store.getOrder(order.id)?.order?.number ?: 0) == 0) delay(100) }
            assertEquals(serverOrder.number, store.getOrder(order.id)!!.order.number)
            val list = (api.execute("GET", "/orders?status=paid&limit=200", null) as ApiResult.Ok).value
            assertEquals(1, Regex(order.id).findAll(list).count())
        } finally {
            engine.stop(); job.cancel(); db.close()
        }
    }
}
