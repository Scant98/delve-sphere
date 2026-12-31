package com.delve.pos.ui.common

import android.util.Log
import androidx.annotation.StringRes
import com.delve.pos.R
import com.delve.pos.data.CommandRejected
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/** A snackbar text: a string resource plus format args (resolved in the UI so it follows the device language). */
data class UiMessage(@StringRes val res: Int, val args: List<Any> = emptyList())

/** SPEC / [CommandRejected] error codes -> user text. Unknown codes fall back to a generic message; never throws. */
@StringRes
fun errorRes(code: String): Int = when (code) {
    "invalid" -> R.string.err_cmd_invalid
    "not_found" -> R.string.err_cmd_not_found
    "order_closed" -> R.string.err_cmd_order_closed
    "overpay" -> R.string.err_cmd_overpay
    "forbidden" -> R.string.err_cmd_forbidden
    "nothing_to_send" -> R.string.err_cmd_nothing_to_send
    "product_unavailable" -> R.string.err_cmd_product_unavailable
    "has_payments" -> R.string.err_cmd_has_payments
    "empty_order" -> R.string.err_cmd_empty_order
    "unauthorized" -> R.string.err_cmd_unauthorized
    "method_disabled" -> R.string.err_cmd_method_disabled
    "earlier" -> R.string.err_cmd_earlier
    else -> R.string.err_cmd_generic
}

val KNOWN_ERROR_CODES = listOf(
    "invalid", "not_found", "order_closed", "overpay", "forbidden", "nothing_to_send",
    "product_unavailable", "has_payments", "empty_order", "unauthorized", "method_disabled", "earlier",
)

/** Error code of a failed outbox entry ("409 method_disabled: ..." as stored by OutboxFlusher), or null. */
fun failureCode(lastError: String?): String? = lastError?.let { Regex("""^\d{3} ([a-z_]+):""").find(it)?.groupValues?.get(1) }

/**
 * Runs repository commands for a ViewModel. Failures never crash and are never swallowed: they become [messages]
 * (snackbars). Two modes:
 *  - [run]: single flight. A second call while one is in flight is ignored (double-tap on Send / Pay / Create), [busy] is true meanwhile.
 *    Call it from the main thread (the flag is set synchronously).
 *  - [queue]: for rapid additive taps (+ buttons): serialized, never dropped, no busy flag.
 * Runs in the ViewModel scope so a command already started completes even if the user leaves the screen.
 */
class CommandRunner(private val scope: CoroutineScope) {
    private val _busy = MutableStateFlow(false)
    val busy: StateFlow<Boolean> = _busy
    private val _messages = Channel<UiMessage>(Channel.BUFFERED)
    val messages: Flow<UiMessage> = _messages.receiveAsFlow()
    private val mutex = Mutex()

    fun run(success: UiMessage? = null, onSuccess: () -> Unit = {}, block: suspend () -> Unit): Boolean {
        if (!_busy.compareAndSet(false, true)) return false
        scope.launch {
            try {
                mutex.withLock { block() }
                success?.let { _messages.trySend(it) }
                onSuccess()
            } catch (e: Exception) {
                report(e)
            } finally {
                _busy.value = false
            }
        }
        return true
    }

    fun queue(block: suspend () -> Unit) {
        scope.launch {
            try {
                mutex.withLock { block() }
            } catch (e: Exception) {
                report(e)
            }
        }
    }

    fun tell(message: UiMessage) { _messages.trySend(message) }

    private fun report(e: Exception) {
        if (e is CancellationException) throw e
        if (e !is CommandRejected) Log.w("CommandRunner", "command failed", e)
        _messages.trySend(UiMessage(if (e is CommandRejected) errorRes(e.code) else R.string.err_cmd_generic))
    }
}
