package com.delve.pos.ui.common

import androidx.compose.runtime.Composable
import androidx.compose.runtime.State
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.res.stringResource
import com.delve.pos.R
import kotlinx.coroutines.delay

/** Age of something started at [since], split for display. Negative ages (clock skew between devices) count as 0. */
data class ElapsedParts(val hours: Long, val minutes: Long) {
    val isUnderMinute get() = hours == 0L && minutes == 0L
}

fun elapsedParts(now: Long, since: Long): ElapsedParts {
    val totalMin = maxOf(0L, now - since) / 60_000
    return ElapsedParts(totalMin / 60, totalMin % 60)
}

/** Ticks every [intervalMs] so ages on screen stay current without per-item timers. Cheap: one coroutine per screen. */
@Composable
fun rememberNowMs(intervalMs: Long = 15_000): State<Long> = produceState(System.currentTimeMillis()) {
    while (true) {
        delay(intervalMs)
        value = System.currentTimeMillis()
    }
}

@Composable
fun elapsedText(now: Long, since: Long): String {
    val e = elapsedParts(now, since)
    return when {
        e.isUnderMinute -> stringResource(R.string.elapsed_now)
        e.hours == 0L -> stringResource(R.string.elapsed_min, e.minutes)
        else -> stringResource(R.string.elapsed_h_min, e.hours, e.minutes)
    }
}
