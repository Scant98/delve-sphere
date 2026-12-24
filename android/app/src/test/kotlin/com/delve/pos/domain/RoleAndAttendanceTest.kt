package com.delve.pos.domain

import com.delve.pos.FakeStore
import com.delve.pos.Fixtures
import com.delve.pos.R
import com.delve.pos.data.api.ApiClient
import com.delve.pos.data.api.ApiResult
import com.delve.pos.data.sync.ChangeApplier
import com.delve.pos.data.sync.EntityKind
import com.delve.pos.ui.home.clockErrorRes
import com.delve.pos.ui.home.visibleModules
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.IOException

class RoleAndAttendanceTest {
    private fun staffJson(role: String) = """{"id":"s1","name":"A","username":"a","role":"$role","active":true}"""

    @Test fun `every known role round-trips by its wire name`() {
        Role.entries.forEach { r ->
            val json = PosJson.encodeToString(Role.serializer(), r)
            assertEquals("\"${r.wire}\"", json)
            assertEquals(r, PosJson.decodeFromString(Role.serializer(), json))
        }
        assertEquals(Role.Accountant, PosJson.decodeFromString(Staff.serializer(), staffJson("accountant")).role)
    }

    @Test fun `an unknown role decodes to Unknown with no powers instead of throwing`() {
        val staff = PosJson.decodeFromString(Staff.serializer(), staffJson("auditor"))
        assertEquals(Role.Unknown, staff.role)
        assertFalse(staff.role.isManagerOrOwner)
        assertFalse(staff.role.canPay)
        // A strict Json (no ignoreUnknownKeys) also accepts it: the fallback lives in the serializer.
        assertEquals(Role.Unknown, Json.decodeFromString(Staff.serializer(), staffJson("supervisor")).role)
    }

    @Test fun `accountant and unknown roles see no modules`() {
        val biz = Fixtures.business
        assertTrue(visibleModules(Role.Accountant, biz).isEmpty())
        assertTrue(visibleModules(Role.Unknown, biz).isEmpty())
        assertEquals(listOf(Role.Owner, Role.Manager, Role.Cashier), Role.entries.filter { it.canPay })
    }

    @Test fun `snapshot and staff event with an unknown role still apply`() = runBlocking {
        val snapshotJson = """{"seq":5,"business":${PosJson.encodeToString(Business.serializer(), Fixtures.business)},
            "staff":[${staffJson("owner")},${staffJson("auditor").replace("\"s1\"", "\"s2\"")}]}"""
        val snapshot = PosJson.decodeFromString(Snapshot.serializer(), snapshotJson)
        assertEquals(listOf(Role.Owner, Role.Unknown), snapshot.staff.map { it.role })

        val store = FakeStore()
        val applier = ChangeApplier(store)
        applier.applySnapshot(snapshot)
        val data = buildJsonObject { put("id", "s3"); put("name", "B"); put("username", "b"); put("role", JsonPrimitive("new_role")) }
        assertTrue(applier.applyEvent(ChangeEvent(6, "staff.upserted", "staff", "s3", data = data)))
        assertEquals(6L, store.seq)
        assertEquals(Role.Unknown, PosJson.decodeFromString(Staff.serializer(), store.getEntity(EntityKind.Staff, "s3")!!).role)
    }

    @Test fun `login with an unknown role succeeds`() = runBlocking {
        val server = MockWebServer().apply { start() }
        try {
            server.enqueue(MockResponse().setBody("""{"token":"t","staff":${staffJson("auditor")},"business":${PosJson.encodeToString(Business.serializer(), Fixtures.business)}}"""))
            val api = ApiClient(OkHttpClient(), baseUrl = { server.url("/").toString() }, token = { null })
            val r = api.login("B", "a", "1234")
            assertTrue(r is ApiResult.Ok)
            assertEquals(Role.Unknown, (r as ApiResult.Ok).value.staff.role)
        } finally { server.shutdown() }
    }

    @Test fun `attendance calls send the documented requests and decode the replies`() = runBlocking {
        val server = MockWebServer().apply { start() }
        try {
            val api = ApiClient(OkHttpClient(), baseUrl = { server.url("/").toString() }, token = { "tok" })
            val rec = """{"id":"r1","employeeId":"e1","date":"2026-12-14","inAt":1765688520000,"source":"clock"}"""
            server.enqueue(MockResponse().setBody("""{"linked":true,"name":"Asha","open":$rec,"today":[$rec],"extra":1}"""))
            val me = (api.attendanceMe() as ApiResult.Ok).value
            assertTrue(me.linked); assertEquals("Asha", me.name); assertNotNull(me.open)
            assertEquals("/api/v1/attendance/me", server.takeRequest().path)

            server.enqueue(MockResponse().setBody("""{"record":${rec.replace("}", ",\"outAt\":1765720800000}")}}"""))
            val out = (api.clock("uuid-1", clockIn = false) as ApiResult.Ok).value
            assertNull(out.open); assertEquals(1765720800000, out.record.outAt)
            val req = server.takeRequest()
            assertEquals("POST", req.method); assertEquals("/api/v1/attendance/clock", req.path)
            assertEquals("""{"id":"uuid-1","action":"out"}""", req.body.readUtf8())
            assertEquals("Bearer tok", req.getHeader("Authorization"))

            server.enqueue(MockResponse().setResponseCode(409).setBody("""{"error":"not_linked","message":"no employee"}"""))
            val failed = api.clock("uuid-2", clockIn = true)
            assertEquals(R.string.clock_err_not_linked, clockErrorRes(failed))
        } finally { server.shutdown() }
    }

    @Test fun `clock errors map to plain messages`() {
        assertEquals(R.string.clock_err_offline, clockErrorRes(ApiResult.NetworkError(IOException("down"))))
        assertEquals(R.string.clock_err_already_in, clockErrorRes(ApiResult.Failure(409, "already_in", "")))
        assertEquals(R.string.clock_err_not_in, clockErrorRes(ApiResult.Failure(409, "not_in", "")))
        assertEquals(R.string.clock_err_generic, clockErrorRes(ApiResult.Failure(500, "http_500", "")))
    }

    @Test fun `clock shows East Africa Time`() {
        // 2025-12-14T05:02:00Z = 08:02 EAT
        assertEquals("08:02", Eat.clock(1765688520000))
        assertEquals("00:00", Eat.clock(Eat.startOfDay(1765688520000)))
        assertEquals("02:59", Eat.clock(-60_000)) // before the epoch, still well-formed
    }
}
