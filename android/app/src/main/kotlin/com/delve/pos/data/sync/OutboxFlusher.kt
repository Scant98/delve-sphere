package com.delve.pos.data.sync

import com.delve.pos.data.api.ApiClient
import com.delve.pos.data.api.ApiResult
import com.delve.pos.domain.Op
import com.delve.pos.domain.Order
import com.delve.pos.domain.PosJson

/**
 * Replays the outbox in order (SPEC section 6).
 *  - 2xx: apply the returned order, remove the entry.
 *  - network error / 5xx / 408 / 429 / temporary suspension: keep it, stop the pass (ordering is preserved) -> [Status.Retry].
 *  - 401: stop -> [Status.Unauthorized]; the outbox is kept for after re-login.
 *  - 409 on a *retry* of a non-idempotent command (send/bill/void/status): an earlier attempt most likely reached the
 *    server and only the response was lost (or the process died), so the state it wanted already holds -> done.
 *  - any other 4xx: mark Failed (shown in the banner, user may discard) and continue with the next entry. When it changes the bill, what
 *    follows for that order fails with it: a payment must never land on another bill than the customer saw, nor half of a split be taken.
 * All creates carry client UUIDs, so re-sending after a lost response never duplicates an order or payment.
 */
/** 409 codes that mean "the state this command wanted already holds"; anything else (has_payments, forbidden...) is a real rejection. */
private val ALREADY_APPLIED = setOf("nothing_to_send", "invalid_transition", "order_closed")

private const val HELD = "An earlier change to this order was refused"
private fun changesBill(e: OutboxEntry): Boolean = e.orderId != null && when (runCatching { PosJson.decodeFromString(Op.serializer(), e.op) }.getOrNull()) {
    is Op.CreateOrder, is Op.AddItems, is Op.UpdateItem, is Op.SetDiscount, is Op.Pay, is Op.VoidOrder -> true
    else -> false
}

class OutboxFlusher(
    private val api: ApiClient,
    private val outbox: OutboxStore,
    private val applier: ChangeApplier? = null,
    private val accessPaused: () -> Boolean = { false },
) {
    enum class Status { Drained, Retry, Unauthorized }
    data class Result(val status: Status, val newlyFailed: Int)

    suspend fun flushOnce(): Result {
        var failed = 0
        while (true) {
            if (accessPaused()) {
                // A stream opened before suspension may still be live. Probe without sending a sale.
                val probe = api.attendanceMe()
                if (probe is ApiResult.Failure && probe.status == 401) return Result(Status.Unauthorized, failed)
                if (accessPaused()) return Result(Status.Retry, failed)
            }
            val entry = outbox.nextPending() ?: return Result(Status.Drained, failed)
            outbox.beginAttempt(entry.id)
            when (val r = api.execute(entry.method, entry.path, entry.body)) {
                is ApiResult.Ok -> {
                    applier?.let { a ->
                        runCatching { PosJson.decodeFromString(Order.serializer(), r.value) }.getOrNull()?.let { a.applyOrderResponse(it) }
                    }
                    outbox.remove(entry.id)
                }
                is ApiResult.NetworkError -> {
                    outbox.recordError(entry.id, r.cause.message ?: r.cause.javaClass.simpleName)
                    return Result(Status.Retry, failed)
                }
                is ApiResult.Failure -> when {
                    r.status == 401 -> return Result(Status.Unauthorized, failed)
                    r.status >= 500 || r.status == 408 || r.status == 429 || (r.status == 403 && r.code == "suspended") -> {
                        outbox.recordError(entry.id, "${r.status} ${r.code}")
                        return Result(Status.Retry, failed)
                    }
                    r.status == 409 && entry.conflictMeansDone && entry.attempts > 0 && r.code in ALREADY_APPLIED -> outbox.remove(entry.id)
                    else -> {
                        // The ones that wait first: if the app stops in between, this one is refused again.
                        if (changesBill(entry)) for (later in outbox.pendingEntries(entry.orderId)) if (later.id != entry.id) { outbox.markFailed(later.id, "409 earlier: $HELD"); failed++ }
                        outbox.markFailed(entry.id, "${r.status} ${r.code}: ${r.message}")
                        failed++
                    }
                }
            }
        }
    }
}
