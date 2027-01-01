package com.delve.pos.data

import com.delve.pos.FakeStore
import com.delve.pos.Fixtures
import com.delve.pos.data.api.ApiClient
import com.delve.pos.data.sync.ChangeApplier
import com.delve.pos.data.sync.Connection
import com.delve.pos.data.sync.OutboxEntry
import com.delve.pos.data.sync.OutboxFlusher
import com.delve.pos.data.sync.SyncEngine
import com.delve.pos.domain.ChangeEvent
import com.delve.pos.domain.Mate
import com.delve.pos.domain.Order
import com.delve.pos.domain.PosJson
import com.delve.pos.domain.Snapshot
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicInteger

/** End-to-end sync loop against a scripted MockWebServer: snapshot -> SSE -> reconnect resume -> 410 -> 401. */
class SyncEngineTest {
    private lateinit var server: MockWebServer
    private lateinit var store: FakeStore
    private lateinit var engine: SyncEngine
    private val job = Job()
    private val unauthorized = AtomicInteger()
    private val requests = CopyOnWriteArrayList<String>()
    private val teams = CopyOnWriteArrayList<List<Mate>>()
    /** Scripted responses for /events, consumed one per connection (last one repeats as "server down" 503). */
    private val streams = ArrayDeque<MockResponse>()
    @Volatile private var snapshotSeq = 40L
    @Volatile private var snapshotStatus = 200

    @Before fun setUp() {
        store = FakeStore()
        server = MockWebServer().apply {
            dispatcher = object : Dispatcher() {
                override fun dispatch(request: RecordedRequest): MockResponse {
                    requests += request.path!!
                    val path = request.path!!
                    return when {
                        snapshotStatus == 401 -> MockResponse().setResponseCode(401).setBody("""{"error":"unauthorized","message":"expired"}""")
                        path.startsWith("/api/v1/snapshot") ->
                            MockResponse().setBody(PosJson.encodeToString(Snapshot.serializer(), Snapshot(snapshotSeq, 1, Fixtures.business, orders = listOf(Fixtures.order("o1", 100, Fixtures.item("i1"))))))
                        path.startsWith("/api/v1/events") -> synchronized(streams) { streams.removeFirstOrNull() } ?: MockResponse().setResponseCode(503)
                        else -> MockResponse().setResponseCode(200).setBody(Fixtures.json(Fixtures.order("o1", 999)))
                    }
                }
            }
            start()
        }
        val api = ApiClient(OkHttpClient(), baseUrl = { server.url("/").toString() }, token = { "tok" })
        val applier = ChangeApplier(store)
        engine = SyncEngine(api, store, applier, OutboxFlusher(api, store, applier), CoroutineScope(job + Dispatchers.IO),
            onUnauthorized = { unauthorized.incrementAndGet() }, initialBackoffMs = 20, maxBackoffMs = 80, onSnapshot = { teams += it.team })
    }

    @After fun tearDown() { engine.stop(); job.cancel(); server.shutdown() }

    private fun stream(vararg seqs: Int) = MockResponse().setHeader("Content-Type", "text/event-stream").setBody(
        seqs.joinToString("") { s ->
            val o = Fixtures.order("o1", 100L + s, Fixtures.item("i1"), Fixtures.item("i$s"))
            val e = ChangeEvent(s.toLong(), "order.upserted", "order", "o1", "items_added", PosJson.encodeToJsonElement(Order.serializer(), o), 1)
            "id: $s\nevent: change\ndata: ${PosJson.encodeToString(ChangeEvent.serializer(), e)}\n\n"
        },
    )

    private fun await(what: String, cond: () -> Boolean) = runBlocking {
        withTimeout(8_000) { while (!cond()) delay(10) }
    }.also { assertTrue(what, cond()) }

    private fun eventRequests() = requests.filter { it.startsWith("/api/v1/events") }

    @Test fun `first start snapshots, then streams from the snapshot seq and applies events`() {
        streams += stream(41, 42)
        engine.start()
        await("events applied") { store.seq == 42L }
        assertEquals("/api/v1/snapshot", requests.first())
        assertEquals("/api/v1/events?since=40", eventRequests().first())
        assertEquals(listOf("i1", "i42"), store.orders["o1"]!!.order.items.map { it.id }) // last event wins
        assertEquals(1, teams.size) // the names for the sign-in page are handed over once per snapshot
    }

    @Test fun `reconnect resumes from the last applied seq without a new snapshot`() {
        streams += stream(41, 42); streams += stream(43)
        engine.start()
        await("second stream applied") { store.seq == 43L }
        assertEquals(1, requests.count { it.startsWith("/api/v1/snapshot") })
        assertEquals(listOf("/api/v1/events?since=40", "/api/v1/events?since=42"), eventRequests().take(2))
    }

    @Test fun `a fresh server with seq 0 is snapshotted once, not on every reconnect`() {
        snapshotSeq = 0
        streams += stream(); streams += stream(); streams += stream(1)
        engine.start()
        await("third connection applied event 1") { store.seq == 1L }
        assertEquals(1, requests.count { it.startsWith("/api/v1/snapshot") })
        assertEquals(listOf("/api/v1/events?since=0", "/api/v1/events?since=0", "/api/v1/events?since=0"), eventRequests().take(3))
    }

    @Test fun `process restart resumes from the persisted seq (no snapshot)`() {
        store.seq = 77
        streams += stream(78)
        engine.start()
        await("resumed") { store.seq == 78L }
        assertEquals(0, requests.count { it.startsWith("/api/v1/snapshot") })
        assertEquals("/api/v1/events?since=77", eventRequests().first())
    }

    @Test fun `410 gone triggers a fresh snapshot and then a stream from its seq`() {
        store.seq = 5
        streams += MockResponse().setResponseCode(410).setBody("""{"error":"gone","message":"too old"}""")
        streams += stream(101)
        snapshotSeq = 100
        engine.start()
        await("re-snapshot + stream") { store.seq == 101L }
        assertEquals(listOf("/api/v1/events?since=5", "/api/v1/events?since=100"), eventRequests().take(2))
        assertEquals(1, requests.count { it.startsWith("/api/v1/snapshot") })
    }

    @Test fun `server down backs off and recovers, connection state follows`() {
        // no streams scripted -> 503 each time, then recover
        engine.start()
        await("snapshot done and retrying") { eventRequests().size >= 2 }
        assertTrue(engine.connection.value != Connection.Live)
        streams += stream(41)
        await("recovered") { store.seq == 41L }
    }

    @Test fun `401 stops the engine and reports once, keeping the outbox`() {
        runBlocking { store.enqueue(OutboxEntry(method = "POST", path = "/orders/o1/bill", body = "{}", createdAt = 1, orderId = "o1", op = "{}", conflictMeansDone = true)) }
        snapshotStatus = 401 // every endpoint now answers 401
        engine.start()
        await("unauthorized") { unauthorized.get() >= 1 }
        Thread.sleep(200)
        assertEquals(1, unauthorized.get()); assertEquals(Connection.Offline, engine.connection.value)
        assertEquals(1, store.outbox.size)
    }

    @Test fun `outbox is flushed after start and the command response is applied`() {
        runBlocking { store.enqueue(OutboxEntry(method = "POST", path = "/orders/o1/bill", body = "{}", createdAt = 1, orderId = "o1", op = "{}", conflictMeansDone = true)) }
        streams += stream(41)
        engine.start()
        await("flushed") { store.outbox.isEmpty() }
        assertTrue(requests.contains("/api/v1/orders/o1/bill"))
    }
}
