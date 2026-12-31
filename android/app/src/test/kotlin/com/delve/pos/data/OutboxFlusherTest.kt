package com.delve.pos.data

import com.delve.pos.FakeStore
import com.delve.pos.Fixtures
import com.delve.pos.data.api.ApiClient
import com.delve.pos.data.sync.ChangeApplier
import com.delve.pos.data.sync.OutboxEntry
import com.delve.pos.data.sync.OutboxFlusher
import com.delve.pos.data.sync.OutboxFlusher.Status
import com.delve.pos.data.sync.OutboxState
import kotlinx.coroutines.runBlocking
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.SocketPolicy
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import com.delve.pos.domain.Op
import com.delve.pos.domain.PaymentMethod
import com.delve.pos.domain.PosJson
import org.junit.Before
import org.junit.Test

class OutboxFlusherTest {
    private lateinit var server: MockWebServer
    private lateinit var store: FakeStore
    private lateinit var flusher: OutboxFlusher

    @Volatile private var paused = false

    @Before fun setUp() {
        server = MockWebServer().apply { start() }
        store = FakeStore()
        val api = ApiClient(OkHttpClient(), baseUrl = { server.url("/").toString() }, token = { "tok" },
            onAccessChanged = { token, value -> assertEquals("tok", token); paused = value })
        flusher = OutboxFlusher(api, store, ChangeApplier(store)) { paused }
    }

    @After fun tearDown() = server.shutdown()

    private fun enqueue(path: String, body: String = "{}", conflictMeansDone: Boolean = false, orderId: String? = null) = runBlocking {
        store.enqueue(OutboxEntry(method = "POST", path = path, body = body, createdAt = 1, orderId = orderId, op = "{}", conflictMeansDone = conflictMeansDone))
    }

    private fun ok(body: String = "{}") = MockResponse().setResponseCode(200).setBody(body)
    private fun flush() = runBlocking { flusher.flushOnce() }

    @Test fun `2xx removes entries and replays strictly in enqueue order with bearer token`() {
        enqueue("/a"); enqueue("/b"); enqueue("/c")
        repeat(3) { server.enqueue(ok()) }
        val r = flush()
        assertEquals(Status.Drained, r.status); assertTrue(store.outbox.isEmpty())
        assertEquals(listOf("/api/v1/a", "/api/v1/b", "/api/v1/c"), (1..3).map { server.takeRequest().path })
        assertEquals(3, server.requestCount)
    }

    @Test fun `201 for a create is success too and the returned order is applied locally`() {
        enqueue("/orders", orderId = "o1")
        server.enqueue(MockResponse().setResponseCode(201).setBody(Fixtures.json(Fixtures.order("o1", updatedAt = 500, Fixtures.item("i1")))))
        assertEquals(Status.Drained, flush().status)
        assertEquals(500L, store.orders["o1"]!!.serverUpdatedAt); assertEquals(7, store.orders["o1"]!!.order.number)
    }

    @Test fun `5xx keeps the entry, stops the pass and does not skip ahead`() {
        enqueue("/a"); enqueue("/b"); enqueue("/c")
        server.enqueue(ok()); server.enqueue(MockResponse().setResponseCode(503))
        val r = flush()
        assertEquals(Status.Retry, r.status)
        assertEquals(2, server.requestCount) // /c was NOT sent: ordering is preserved
        assertEquals(listOf("/b", "/c"), store.outbox.values.map { it.path })
        assertEquals(1, store.outbox.values.first().attempts); assertNotNull(store.outbox.values.first().lastError)
        // Next pass: server recovered, the rest drains in order.
        server.enqueue(ok()); server.enqueue(ok())
        assertEquals(Status.Drained, flush().status)
        assertEquals(listOf("/api/v1/a", "/api/v1/b", "/api/v1/b", "/api/v1/c"), (1..4).map { server.takeRequest().path })
    }

    @Test fun `suspension pauses the queue until the business is reactivated`() {
        enqueue("/a"); enqueue("/b")
        server.enqueue(MockResponse().setResponseCode(403).setBody("""{"error":"suspended","message":"Access paused"}"""))
        assertEquals(Status.Retry, flush().status)
        assertTrue(paused)
        assertEquals(listOf("/a", "/b"), store.outbox.values.map { it.path })
        assertTrue(store.outbox.values.all { it.state == OutboxState.Pending })
        server.enqueue(MockResponse().setResponseCode(503))
        assertEquals(Status.Retry, flush().status)
        assertTrue(paused)
        server.enqueue(ok("""{"linked":false}""")); server.enqueue(ok()); server.enqueue(ok())
        assertEquals(Status.Drained, flush().status)
        assertTrue(store.outbox.isEmpty())
        assertEquals(false, paused)
        assertEquals(listOf("/api/v1/a", "/api/v1/attendance/me", "/api/v1/attendance/me", "/api/v1/a", "/api/v1/b"), (1..5).map { server.takeRequest().path })
    }

    @Test fun `408 and 429 are retried, not failed`() {
        enqueue("/a")
        server.enqueue(MockResponse().setResponseCode(429)); assertEquals(Status.Retry, flush().status)
        server.enqueue(MockResponse().setResponseCode(408)); assertEquals(Status.Retry, flush().status)
        assertEquals(OutboxState.Pending, store.outbox.values.single().state)
    }

    @Test fun `network error keeps the entry for retry`() {
        enqueue("/a"); enqueue("/b")
        server.enqueue(MockResponse().setSocketPolicy(SocketPolicy.DISCONNECT_AT_START))
        assertEquals(Status.Retry, flush().status)
        assertEquals(2, store.outbox.size); assertEquals(OutboxState.Pending, store.outbox.values.first().state)
        assertEquals(false, paused)
        server.shutdown() // unreachable server
        assertEquals(Status.Retry, flush().status); assertEquals(2, store.outbox.size)
    }

    @Test fun `4xx marks failed, keeps going with later entries`() {
        enqueue("/a"); enqueue("/b")
        server.enqueue(MockResponse().setResponseCode(409).setBody("""{"error":"product_unavailable","message":"Chips sold out"}"""))
        server.enqueue(ok())
        val r = flush()
        assertEquals(Status.Drained, r.status); assertEquals(1, r.newlyFailed)
        val failed = store.outbox.values.single()
        assertEquals(OutboxState.Failed, failed.state); assertEquals("/a", failed.path)
        val err = failed.lastError.orEmpty()
        assertTrue(err.contains("product_unavailable")); assertTrue(err.contains("Chips sold out"))
        assertEquals(null, runBlocking { store.nextPending() })
    }

    @Test fun `a refused part of a split holds back the rest of that bill, not the other orders`() {
        fun pay(order: String, n: Int) = runBlocking {
            val op = Op.Pay(order, "p$n", PaymentMethod.Cash, 1_000, null, "s1", 1, emptySet())
            store.enqueue(OutboxEntry(method = "POST", path = "/$order/$n", body = "{}", createdAt = 1, orderId = order, op = PosJson.encodeToString(Op.serializer(), op), conflictMeansDone = false))
        }
        pay("o1", 1); pay("o1", 2); pay("o2", 3); pay("o1", 4)
        server.enqueue(ok()); server.enqueue(MockResponse().setResponseCode(409).setBody("""{"error":"method_disabled","message":"off"}""")); server.enqueue(ok())
        val r = flush()
        assertEquals(Status.Drained, r.status); assertEquals(2, r.newlyFailed)
        assertEquals(listOf("/o1/1", "/o1/2", "/o2/3"), List(3) { server.takeRequest().path!!.takeLast(5) }); assertEquals(3, server.requestCount)
        assertEquals(listOf("/o1/2", "/o1/4"), store.outbox.values.map { it.path })
        assertTrue(store.outbox.values.all { it.state == OutboxState.Failed })
        assertTrue(store.outbox.values.first().lastError!!.startsWith("409 method_disabled")); assertTrue(store.outbox.values.last().lastError!!.startsWith("409 earlier:"))
    }

    @Test fun `401 stops without losing or failing anything`() {
        enqueue("/a"); enqueue("/b")
        server.enqueue(MockResponse().setResponseCode(401).setBody("""{"error":"unauthorized","message":"no"}"""))
        assertEquals(Status.Unauthorized, flush().status)
        assertEquals(2, store.outbox.size); assertTrue(store.outbox.values.all { it.state == OutboxState.Pending })
        assertEquals(1, server.requestCount)
    }

    @Test fun `409 on a retried non idempotent command means it already applied`() {
        // send: first try loses the response (attempts becomes 1), the retry gets 409 "nothing to send" -> done, not failed.
        enqueue("/orders/o1/send", conflictMeansDone = true)
        server.enqueue(MockResponse().setSocketPolicy(SocketPolicy.DISCONNECT_AFTER_REQUEST))
        assertEquals(Status.Retry, flush().status)
        server.enqueue(MockResponse().setResponseCode(409).setBody("""{"error":"nothing_to_send","message":"x"}"""))
        val r = flush()
        assertEquals(Status.Drained, r.status); assertEquals(0, r.newlyFailed); assertTrue(store.outbox.isEmpty())
    }

    @Test fun `409 with a real rejection code on a retried command is a failure not done`() {
        enqueue("/orders/o1/void", conflictMeansDone = true)
        server.enqueue(MockResponse().setSocketPolicy(SocketPolicy.DISCONNECT_AFTER_REQUEST))
        assertEquals(Status.Retry, flush().status)
        server.enqueue(MockResponse().setResponseCode(409).setBody("""{"error":"has_payments","message":"x"}"""))
        val r = flush()
        assertEquals(1, r.newlyFailed)
    }

    @Test fun `409 on the first attempt is a real failure`() {
        enqueue("/orders/o1/send", conflictMeansDone = true)
        server.enqueue(MockResponse().setResponseCode(409).setBody("""{"error":"order_closed","message":"x"}"""))
        assertEquals(1, flush().newlyFailed); assertEquals(OutboxState.Failed, store.outbox.values.single().state)
    }

    @Test fun `409 on a retried idempotent-by-id command is still a failure`() {
        enqueue("/orders/o1/payments", conflictMeansDone = false)
        server.enqueue(MockResponse().setResponseCode(503)); flush()
        server.enqueue(MockResponse().setResponseCode(409).setBody("""{"error":"overpay","message":"x"}"""))
        assertEquals(1, flush().newlyFailed)
    }

    @Test fun `a retried create carries the identical body and id (no duplicate order or payment)`() {
        val body = """{"id":"order-uuid-1","type":"counter","items":[]}"""
        enqueue("/orders", body)
        server.enqueue(MockResponse().setSocketPolicy(SocketPolicy.DISCONNECT_AFTER_REQUEST)) // server got it, response lost
        assertEquals(Status.Retry, flush().status)
        server.enqueue(ok()) // server answers 200 "already exists" for the same id
        assertEquals(Status.Drained, flush().status)
        val first = server.takeRequest(); val second = server.takeRequest()
        assertEquals(body, first.body.readUtf8()); assertEquals(body, second.body.readUtf8())
        assertEquals("Bearer tok", second.getHeader("Authorization"))
    }
}
