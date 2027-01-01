package com.delve.pos.data.sync

import com.delve.pos.domain.Snapshot
import android.util.Log
import com.delve.pos.data.api.ApiClient
import com.delve.pos.data.api.ApiResult
import com.delve.pos.data.api.StreamEvent
import com.delve.pos.data.api.StreamFailure
import com.delve.pos.domain.ChangeEvent
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import java.util.concurrent.atomic.AtomicBoolean

enum class Connection { Offline, Connecting, Live }

/**
 * SPEC section 6 orchestration. Two independent loops while started:
 *  1. sync loop: snapshot (when there is no seq: first run, or after 410) -> SSE `events?since=seq` -> apply in order;
 *     exponential backoff 1s..30s on failure; resets once connected.
 *  2. flush loop: replays the outbox via [OutboxFlusher]; backoff while the server/network is down;
 *     any local enqueue / network change calls [kick].
 * The persisted seq + outbox make it safe to kill the process at any point: on restart it resumes from `seq`.
 * [onUnauthorized] is called once on 401 (token revoked/expired); the engine then stops; the outbox is kept.
 */
class SyncEngine(
    private val api: ApiClient,
    private val store: LocalStore,
    private val applier: ChangeApplier,
    private val flusher: OutboxFlusher,
    private val scope: CoroutineScope,
    private val onUnauthorized: () -> Unit,
    private val initialBackoffMs: Long = 1_000,
    private val maxBackoffMs: Long = 30_000,
    private val onOpen: () -> Unit = {},
    /** Each change once, after it was applied. */
    private val onChange: (ChangeEvent) -> Unit = {},
    private val onSnapshot: (Snapshot) -> Unit = {},
) {
    private val _connection = MutableStateFlow(Connection.Offline)
    val connection: StateFlow<Connection> = _connection

    private val flushWake = Channel<Unit>(Channel.CONFLATED)
    private val syncWake = Channel<Unit>(Channel.CONFLATED)
    private val reportedUnauthorized = AtomicBoolean(false)
    private var syncJob: Job? = null
    private var flushJob: Job? = null

    @Synchronized
    fun start() {
        if (syncJob?.isActive == true) return
        reportedUnauthorized.set(false)
        syncJob = scope.launch { syncLoop() }
        flushJob = scope.launch { flushLoop() }
        flushWake.trySend(Unit)
    }

    @Synchronized
    fun stop() {
        syncJob?.cancel(); flushJob?.cancel(); syncJob = null; flushJob = null
        _connection.value = Connection.Offline
    }

    /** Something changed (command enqueued, network came back): retry now instead of waiting for the backoff. */
    fun kick() {
        flushWake.trySend(Unit)
        if (_connection.value != Connection.Live) syncWake.trySend(Unit)
    }

    /** Forget the stream position: the next connect starts with a fresh snapshot (also used to correct local state). */
    fun resnapshot() {
        scope.launch {
            val job = syncJob
            job?.cancelAndJoin() // stop applying events first, otherwise one could re-set seq after we reset it
            store.setSeq(NO_SEQ)
            if (job != null) synchronized(this@SyncEngine) { if (syncJob === job) syncJob = scope.launch { syncLoop() } }
        }
    }

    private suspend fun syncLoop() {
        var backoff = initialBackoffMs
        while (true) {
            try {
                if (_connection.value != Connection.Live) _connection.value = Connection.Connecting
                if (store.seq() == NO_SEQ && !snapshot()) return
                api.events(store.seq()).collect { ev ->
                    when (ev) {
                        StreamEvent.Open -> { _connection.value = Connection.Live; backoff = initialBackoffMs; Log.i(TAG, "event stream connected (since=${store.seq()})"); onOpen() }
                        is StreamEvent.Change -> {
                            val applied = applier.applyEvent(ev.event)
                            Log.i(TAG, "event seq=${ev.event.seq} ${ev.event.type} ${ev.event.action.orEmpty()} id=${ev.event.id} applied=$applied")
                            if (applied) onChange(ev.event)
                        }
                    }
                }
                Log.i(TAG, "event stream closed by server; reconnecting")
            } catch (e: CancellationException) {
                throw e
            } catch (e: StreamFailure) {
                when (e.status) {
                    401 -> { unauthorized(); return }
                    410 -> { Log.i(TAG, "since too old (410): re-snapshot"); store.setSeq(NO_SEQ); continue }
                    else -> Log.i(TAG, "event stream failed: ${e.message}")
                }
            } catch (e: Exception) {
                Log.w(TAG, "sync error", e)
            }
            _connection.value = Connection.Offline
            withTimeoutOrNull(backoff) { syncWake.receive() }
            backoff = minOf(backoff * 2, maxBackoffMs)
        }
    }

    /** @return false if the engine must stop (401). Throws on retryable failures so the loop backs off. */
    private suspend fun snapshot(): Boolean {
        when (val r = api.snapshot()) {
            is ApiResult.Ok -> { applier.applySnapshot(r.value); onSnapshot(r.value); Log.i(TAG, "snapshot applied seq=${r.value.seq} orders=${r.value.orders.size}") }
            is ApiResult.Failure -> if (r.status == 401) { unauthorized(); return false } else error("snapshot failed: ${r.status} ${r.code}")
            is ApiResult.NetworkError -> throw r.cause
        }
        return true
    }

    private suspend fun flushLoop() {
        var backoff = initialBackoffMs
        while (true) {
            val result = try { flusher.flushOnce() } catch (e: CancellationException) { throw e } catch (e: Exception) {
                Log.w(TAG, "flush error", e); FlushRetry
            }
            if (result.newlyFailed > 0) resnapshot() // server wins: roll back local effects of rejected commands
            when (result.status) {
                OutboxFlusher.Status.Drained -> { backoff = initialBackoffMs; flushWake.receive() }
                OutboxFlusher.Status.Retry -> { withTimeoutOrNull(backoff) { flushWake.receive() }; backoff = minOf(backoff * 2, maxBackoffMs) }
                OutboxFlusher.Status.Unauthorized -> { unauthorized(); return }
            }
        }
    }

    private fun unauthorized() {
        if (!reportedUnauthorized.compareAndSet(false, true)) return // both loops can see the 401
        Log.w(TAG, "401: session no longer valid")
        stop()
        onUnauthorized()
    }

    private companion object {
        const val TAG = "SyncEngine"
        val FlushRetry = OutboxFlusher.Result(OutboxFlusher.Status.Retry, 0)
    }
}
