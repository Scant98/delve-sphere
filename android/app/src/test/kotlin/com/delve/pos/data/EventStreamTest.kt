package com.delve.pos.data

import com.delve.pos.data.api.ApiClient
import com.delve.pos.data.api.StreamEvent
import com.delve.pos.data.api.StreamFailure
import kotlinx.coroutines.flow.toList
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Test

class EventStreamTest {
    private lateinit var server: MockWebServer
    private lateinit var api: ApiClient

    @Volatile private var paused = false

    @Before fun setUp() {
        server = MockWebServer().apply { start() }
        api = ApiClient(OkHttpClient(), baseUrl = { server.url("/").toString() }, token = { "tok" },
            onAccessChanged = { _, value -> paused = value })
    }

    @After fun tearDown() = server.shutdown()

    private fun sse(body: String) = MockResponse().setHeader("Content-Type", "text/event-stream").setBody(body)

    private fun change(seq: Int, id: String = "o$seq") =
        """id: $seq
event: change
data: {"seq":$seq,"type":"order.upserted","entity":"order","id":"$id","action":"created","data":null,"at":1}

"""

    @Test fun `parses open, change events, comments and retry hints and completes when the server closes`() = runBlocking {
        server.enqueue(sse("retry: 3000\n\n: ping\n\n" + change(11) + ": ping\n\n" + change(12)))
        val events = withTimeout(5_000) { api.events(10).toList() }
        assertEquals(StreamEvent.Open, events.first())
        assertEquals(listOf(11L, 12L), events.filterIsInstance<StreamEvent.Change>().map { it.event.seq })
        assertEquals("order", (events[1] as StreamEvent.Change).event.entity)
    }

    @Test fun `every request says which app version it is, so the server sends it added payment methods as they are`() = runBlocking {
        server.enqueue(sse("retry: 3000\n\n")); withTimeout(5_000) { api.events(10).toList() }
        server.enqueue(MockResponse().setBody("{}")); api.logout()
        repeat(2) { assertEquals("DELVE-POS/${com.delve.pos.BuildConfig.VERSION_NAME}", server.takeRequest().getHeader("User-Agent")) }
    }

    @Test fun `ignores unknown event types and malformed data`() = runBlocking {
        server.enqueue(sse("event: other\ndata: {}\n\nevent: change\ndata: not-json\n\n" + change(3)))
        val events = withTimeout(5_000) { api.events(0).toList() }.filterIsInstance<StreamEvent.Change>()
        assertEquals(listOf(3L), events.map { it.event.seq })
    }

    @Test fun `request resumes with since query, Last-Event-ID and bearer token`() = runBlocking {
        server.enqueue(sse(change(43)))
        withTimeout(5_000) { api.events(42).toList() }
        val req = server.takeRequest()
        assertEquals("/api/v1/events?since=42", req.path)
        assertEquals("42", req.getHeader("Last-Event-ID")); assertEquals("Bearer tok", req.getHeader("Authorization"))
        assertTrue(req.getHeader("Accept")!!.contains("text/event-stream"))
    }

    @Test fun `410 gone and 401 surface as StreamFailure with the status`() = runBlocking {
        for (code in listOf(410, 401)) {
            server.enqueue(MockResponse().setResponseCode(code).setBody("""{"error":"x","message":"y"}"""))
            try { withTimeout(5_000) { api.events(1).toList() }; fail("expected failure for $code") }
            catch (e: StreamFailure) { assertEquals(code, e.status) }
        }
    }

    @Test fun `only explicit suspension on stream handshake pauses access and reconnect clears it`() = runBlocking {
        for (code in listOf("forbidden", "suspended")) {
            server.enqueue(MockResponse().setResponseCode(403).setBody("""{"error":"$code"}"""))
            try { withTimeout(5_000) { api.events(1).toList() }; fail() }
            catch (e: StreamFailure) { assertEquals(403, e.status) }
            assertEquals(code == "suspended", paused)
        }
        server.enqueue(sse(change(2)))
        withTimeout(5_000) { api.events(1).toList() }
        assertEquals(false, paused)
    }

    @Test fun `unreachable server is a StreamFailure without status`() = runBlocking {
        server.shutdown()
        try { withTimeout(5_000) { api.events(1).toList() }; fail() } catch (e: StreamFailure) { assertEquals(null, e.status) }
    }
}
