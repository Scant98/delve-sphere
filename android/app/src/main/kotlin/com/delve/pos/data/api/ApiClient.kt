package com.delve.pos.data.api

import com.delve.pos.BuildConfig
import com.delve.pos.domain.AnswerShift
import com.delve.pos.domain.AttendanceMe
import com.delve.pos.domain.ChangeEvent
import com.delve.pos.domain.ClockResult
import com.delve.pos.domain.CloseShift
import com.delve.pos.domain.Mate
import com.delve.pos.domain.PosJson
import com.delve.pos.domain.PrintAsk
import com.delve.pos.domain.Receipt
import com.delve.pos.domain.ShiftClose
import com.delve.pos.domain.ShiftView
import com.delve.pos.domain.Snapshot
import com.delve.pos.domain.TillReport
import com.delve.pos.domain.Staff
import com.delve.pos.domain.Business
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.withContext
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import okhttp3.Call
import okhttp3.Callback
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.sse.EventSource
import okhttp3.sse.EventSourceListener
import okhttp3.sse.EventSources
import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

sealed interface ApiResult<out T> {
    data class Ok<T>(val value: T, val status: Int) : ApiResult<T>
    /** The server answered with an error status. [code]/[message] come from `{error, message}` (or are synthesized). */
    data class Failure(val status: Int, val code: String, val message: String) : ApiResult<Nothing>
    /** No usable HTTP response (offline, DNS, timeout, TLS, bad URL...). */
    data class NetworkError(val cause: Throwable) : ApiResult<Nothing>
}

sealed interface StreamEvent {
    data object Open : StreamEvent
    data class Change(val event: ChangeEvent) : StreamEvent
}

/** The SSE connection ended abnormally. [status] is the HTTP status if the server answered (401 / 410 are meaningful). */
class StreamFailure(val status: Int?, cause: Throwable?) : IOException("event stream failed (status=$status)", cause)

@Serializable private data class ApiErrorBody(val error: String = "", val message: String = "")
@Serializable private data class LoginRequest(val businessCode: String, val username: String, val pin: String)
@Serializable private data class ClockRequest(val id: String, val action: String)
@Serializable private data class StationRequest(val device: String, val kinds: List<String>)
@Serializable private data class TakeRequest(val device: String)
@Serializable data class LoginResponse(val token: String, val staff: Staff, val business: Business, val team: List<Mate>? = null)

/**
 * Thin OkHttp wrapper for `/api/v1` (SPEC section 5). Pure JVM, no Android types, so it is unit-tested with MockWebServer.
 * [baseUrl] is read on every call (the server URL is editable at runtime); [token] likewise.
 */
class ApiClient(
    http: OkHttpClient,
    private val baseUrl: () -> String,
    private val token: () -> String?,
    private val streamReadTimeoutSeconds: Long = 45, // server heartbeats every 15 s
    onAccessChanged: (String, Boolean) -> Unit = { _, _ -> },
) {
    // Both ordinary calls and the SSE handshake use this client. Attribute late responses to the
    // bearer used for the request, even if someone else has since signed in.
    private val tenantHttp = http.newBuilder().addInterceptor { chain ->
        // The server simplifies what it sends to apps before 0.5.0, which sent OkHttp's own User-Agent (web/src/server/old-app.ts).
        val request = chain.request().newBuilder().header("User-Agent", "DELVE-POS/${BuildConfig.VERSION_NAME}").build()
        val response = chain.proceed(request)
        val bearer = request.header("Authorization")?.removePrefix("Bearer ")
        if (bearer != null) {
            if (response.isSuccessful) {
                onAccessChanged(bearer, false)
            } else if (response.code == 403 && parseError(403, response.peekBody(65_536).string()).code == "suspended") {
                onAccessChanged(bearer, true)
            }
        }
        response
    }.build()

    suspend fun login(businessCode: String, username: String, pin: String): ApiResult<LoginResponse> =
        call("POST", "/auth/login", PosJson.encodeToString(LoginRequest.serializer(), LoginRequest(businessCode, username, pin)), auth = false)
            .decode(LoginResponse.serializer())

    suspend fun logout(): ApiResult<String> = call("POST", "/auth/logout", "{}")

    suspend fun snapshot(): ApiResult<Snapshot> = call("GET", "/snapshot", null).decode(Snapshot.serializer())

    suspend fun receipt(orderId: String): ApiResult<Receipt> = call("GET", "/orders/$orderId/receipt", null).decode(Receipt.serializer())

    /** SPEC section 12: the caller's attendance state (online only). */
    suspend fun attendanceMe(): ApiResult<AttendanceMe> = call("GET", "/attendance/me", null).decode(AttendanceMe.serializer())

    /** SPEC section 12: clock the caller's linked employee in or out. [id] is a client UUID (idempotent for `in`). */
    suspend fun clock(id: String, clockIn: Boolean): ApiResult<ClockResult> =
        call("POST", "/attendance/clock", PosJson.encodeToString(ClockRequest.serializer(), ClockRequest(id, if (clockIn) "in" else "out")))
            .decode(ClockResult.serializer())

    /** SPEC section 15 (online only): this person's shift so far, closing it, the cashier's answer to a waiter, and the day report. */
    suspend fun shift(): ApiResult<ShiftView> = call("GET", "/shift", null).decode(ShiftView.serializer())
    suspend fun closeShift(b: CloseShift): ApiResult<ShiftClose> = call("POST", "/shift", PosJson.encodeToString(CloseShift.serializer(), b)).decode(ShiftClose.serializer())
    suspend fun answerShift(id: String, b: AnswerShift): ApiResult<ShiftClose> =
        call("POST", "/shift/$id", PosJson.encodeToString(AnswerShift.serializer(), b)).decode(ShiftClose.serializer())
    suspend fun tillReport(day: String): ApiResult<TillReport> = call("GET", "/reports/till?day=$day", null).decode(TillReport.serializer())

    /** Tells the server what this device prints for iPads and computers ("order", "receipt"). */
    suspend fun printStation(device: String, kinds: List<String>): ApiResult<String> =
        call("PUT", "/printer", PosJson.encodeToString(StationRequest.serializer(), StationRequest(device, kinds)))

    /** Takes a print request for this device; the server gives it to one device only. */
    suspend fun takePrint(id: String, device: String): ApiResult<PrintAsk> =
        call("POST", "/prints/$id/take", PosJson.encodeToString(TakeRequest.serializer(), TakeRequest(device))).decode(PrintAsk.serializer())

    /** The request is in this device's queue: whoever asked for it hears so. */
    suspend fun printQueued(id: String, device: String): ApiResult<String> =
        call("POST", "/prints/$id/queued", PosJson.encodeToString(TakeRequest.serializer(), TakeRequest(device)))

    /** Raw call used by the outbox flusher; the body of a 2xx is returned as text. */
    suspend fun execute(method: String, path: String, body: String?): ApiResult<String> = call(method, path, body)

    /**
     * SSE stream of changes after [since]. Emits [StreamEvent.Open] when connected, then one [StreamEvent.Change] per event.
     * Completes when the server closes the stream; throws [StreamFailure] on errors. Cancel the collector to disconnect.
     * Sends both `?since=` and `Last-Event-ID` (the server honors either).
     */
    fun events(since: Long): Flow<StreamEvent> = callbackFlow {
        val url = url("/events")?.newBuilder()?.addQueryParameter("since", since.toString())?.build()
        if (url == null) { close(StreamFailure(null, IllegalArgumentException("invalid server URL"))); return@callbackFlow }
        val request = Request.Builder().url(url).header("Last-Event-ID", since.toString())
            .apply { token()?.let { header("Authorization", "Bearer $it") } }.build()
        val client = tenantHttp.newBuilder().readTimeout(streamReadTimeoutSeconds, TimeUnit.SECONDS).build()
        val source = EventSources.createFactory(client).newEventSource(request, object : EventSourceListener() {
            override fun onOpen(eventSource: EventSource, response: Response) { trySend(StreamEvent.Open) }
            override fun onEvent(eventSource: EventSource, id: String?, type: String?, data: String) {
                if (type != null && type != "change") return
                val event = runCatching { PosJson.decodeFromString(ChangeEvent.serializer(), data) }.getOrNull() ?: return
                trySend(StreamEvent.Change(event))
            }
            override fun onClosed(eventSource: EventSource) { close() }
            override fun onFailure(eventSource: EventSource, t: Throwable?, response: Response?) {
                close(StreamFailure(response?.code, t))
            }
        })
        awaitClose { source.cancel() }
    }

    private fun url(path: String) = (baseUrl().trimEnd('/') + "/api/v1" + path).toHttpUrlOrNull()

    private suspend fun call(method: String, path: String, body: String?, auth: Boolean = true): ApiResult<String> {
        val url = url(path) ?: return ApiResult.NetworkError(IllegalArgumentException("invalid server URL"))
        val request = Request.Builder().url(url).header("Accept", "application/json")
            .method(method, body?.toRequestBody(JSON) ?: if (method == "GET") null else "".toRequestBody(JSON))
            .apply { if (auth) token()?.let { header("Authorization", "Bearer $it") } }
            .build()
        return try {
            tenantHttp.newCall(request).await().use { resp ->
                // The callback resumes us on the caller's dispatcher (often Main); a chunked body is still read from the socket here.
                val text = withContext(Dispatchers.IO) { resp.body.string() }
                if (resp.isSuccessful) ApiResult.Ok(text, resp.code) else parseError(resp.code, text)
            }
        } catch (e: IOException) {
            ApiResult.NetworkError(e)
        }
    }

    private fun parseError(status: Int, text: String): ApiResult.Failure {
        val parsed = runCatching { PosJson.decodeFromString(ApiErrorBody.serializer(), text) }.getOrNull()
        return ApiResult.Failure(status, parsed?.error?.ifEmpty { null } ?: "http_$status", parsed?.message?.ifEmpty { null } ?: "HTTP $status")
    }

    private fun <T> ApiResult<String>.decode(serializer: KSerializer<T>): ApiResult<T> = when (this) {
        is ApiResult.Ok -> try {
            ApiResult.Ok(PosJson.decodeFromString(serializer, value), status)
        } catch (e: kotlinx.serialization.SerializationException) {
            ApiResult.Failure(status, "bad_response", e.message ?: "unreadable response")
        }
        is ApiResult.Failure -> this
        is ApiResult.NetworkError -> this
    }

    private companion object {
        val JSON = "application/json; charset=utf-8".toMediaType()
    }
}

private suspend fun Call.await(): Response = suspendCancellableCoroutine { cont ->
    enqueue(object : Callback {
        override fun onResponse(call: Call, response: Response) { cont.resume(response) { _, _, _ -> response.close() } }
        override fun onFailure(call: Call, e: IOException) { if (!cont.isCancelled) cont.resumeWithException(e) }
    })
    cont.invokeOnCancellation { cancel() }
}
