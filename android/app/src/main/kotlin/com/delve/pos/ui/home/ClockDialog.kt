package com.delve.pos.ui.home

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.delve.pos.R
import com.delve.pos.data.PosRepository
import com.delve.pos.data.api.ApiResult
import com.delve.pos.domain.AttendanceMe
import com.delve.pos.domain.Eat
import com.delve.pos.ui.common.BusyButton
import com.delve.pos.ui.common.TouchTarget
import kotlinx.coroutines.launch

/** Plain-words message for a failed attendance call (SPEC section 12 error codes). */
fun clockErrorRes(result: ApiResult<*>): Int = when (result) {
    is ApiResult.NetworkError -> R.string.clock_err_offline
    is ApiResult.Failure -> when (result.code) {
        "suspended" -> R.string.access_paused
        "not_linked" -> R.string.clock_err_not_linked
        "already_in" -> R.string.clock_err_already_in
        "not_in" -> R.string.clock_err_not_in
        else -> R.string.clock_err_generic
    }
    is ApiResult.Ok -> R.string.clock_err_generic
}

/**
 * Online-only clock in / out for the signed-in login's linked employee: loads `GET /attendance/me`, shows the state
 * ("clocked out" / "in since 08:02") and one big button; the confirmation or a plain error shows in place.
 */
@Composable
fun ClockDialog(repo: PosRepository, onDismiss: () -> Unit) {
    val scope = rememberCoroutineScope()
    var me by remember { mutableStateOf<AttendanceMe?>(null) }
    var loading by remember { mutableStateOf(true) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<Int?>(null) }
    var done by remember { mutableStateOf<Pair<Int, String>?>(null) } // confirmation text res + "HH:mm"
    var attempt by remember { mutableIntStateOf(0) }

    LaunchedEffect(attempt) {
        loading = true
        when (val r = repo.attendanceMe()) {
            is ApiResult.Ok -> { me = r.value; error = if (r.value.linked) null else R.string.clock_err_not_linked }
            else -> error = clockErrorRes(r)
        }
        loading = false
    }

    val clockedIn = me?.open != null

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.clock_title)) },
        text = {
            Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                val m = me
                when {
                    loading && m == null -> Box(Modifier.fillMaxWidth().padding(16.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
                    m != null && m.linked -> {
                        m.name?.let { Text(it, style = MaterialTheme.typography.titleMedium) }
                        val open = m.open
                        Text(
                            if (open != null) stringResource(R.string.clock_in_since, Eat.clock(open.inAt)) else stringResource(R.string.clock_out_now),
                            style = MaterialTheme.typography.headlineSmall,
                            color = if (open != null) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface,
                        )
                    }
                }
                done?.let { (res, time) -> Text(stringResource(res, time), style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.primary) }
                error?.let { Text(stringResource(it), style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.error) }
                val m2 = me
                if (m2 != null && m2.linked) {
                    BusyButton(
                        text = stringResource(if (clockedIn) R.string.action_clock_out else R.string.action_clock_in),
                        busy = busy || loading, modifier = Modifier.fillMaxWidth(),
                        onClick = {
                            busy = true; error = null; done = null
                            scope.launch {
                                val goingIn = !clockedIn
                                when (val r = repo.clock(goingIn)) {
                                    is ApiResult.Ok -> {
                                        me = m2.copy(open = r.value.open)
                                        val at = if (goingIn) r.value.record.inAt else r.value.record.outAt ?: r.value.record.inAt
                                        done = (if (goingIn) R.string.clock_done_in else R.string.clock_done_out) to Eat.clock(at)
                                    }
                                    else -> {
                                        error = clockErrorRes(r)
                                        // Someone clocked this person elsewhere: show the real state.
                                        if (r is ApiResult.Failure && (r.code == "already_in" || r.code == "not_in")) attempt++
                                    }
                                }
                                busy = false
                            }
                        },
                    )
                } else if (!loading && error != null && error != R.string.clock_err_not_linked) {
                    BusyButton(text = stringResource(R.string.action_try_again), onClick = { error = null; attempt++ }, modifier = Modifier.fillMaxWidth())
                }
            }
        },
        confirmButton = {
            TextButton(onClick = onDismiss, modifier = Modifier.heightIn(min = TouchTarget)) { Text(stringResource(R.string.action_close)) }
        },
    )
}
