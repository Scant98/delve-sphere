package com.delve.pos.ui.home

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.delve.pos.R
import com.delve.pos.data.OutboxStatus
import com.delve.pos.data.PosRepository
import com.delve.pos.data.sync.Connection
import com.delve.pos.domain.Role
import com.delve.pos.domain.Staff
import com.delve.pos.ui.common.ConfirmDialog
import com.delve.pos.ui.common.Initials
import com.delve.pos.ui.common.StatusDot
import com.delve.pos.ui.common.TouchTarget
import com.delve.pos.ui.common.errorRes
import com.delve.pos.ui.common.failureCode
import com.delve.pos.ui.print.LocalOpenPrinters
import com.delve.pos.ui.print.PrintProblemBanner
import com.delve.pos.ui.print.PrintersScreen
import com.delve.pos.ui.theme.LocalPalette
import com.delve.pos.ui.theme.ThemePickerDialog
import com.delve.pos.ui.theme.accentFill
import kotlinx.coroutines.launch

/**
 * The frame of every screen after login: DELVE, the business and the connection on top, and the round button with the person's
 * initials. It opens the menu: clock in / out, printers, theme and sign out (two taps, because several people share one device).
 */
@Composable
fun PosChrome(repo: PosRepository, title: String, onBack: (() -> Unit)? = null, content: @Composable () -> Unit) {
    val session by repo.session.collectAsStateWithLifecycle()
    val connection by repo.connection.collectAsStateWithLifecycle()
    val outbox by repo.outbox.collectAsStateWithLifecycle(initialValue = OutboxStatus(0, 0, null))
    val scope = rememberCoroutineScope()
    var confirmLogout by remember { mutableStateOf(false) }
    var pickTheme by remember { mutableStateOf(false) }
    var clock by remember { mutableStateOf(false) }
    var printers by remember { mutableStateOf(false) }
    val paused = session?.accessPaused == true

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        topBar = {
            Row(
                Modifier.fillMaxWidth().windowInsetsPadding(TopAppBarDefaults.windowInsets).heightIn(min = 60.dp).padding(start = if (onBack == null) 16.dp else 4.dp, end = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (onBack != null) IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, stringResource(R.string.action_back)) }
                Wordmark(13.dp)
                Column(Modifier.weight(1f).padding(horizontal = 14.dp)) {
                    Text(title, style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    if (!paused) ConnectionState(connection, outbox.pending)
                }
                session?.staff?.let { me ->
                    AccountMenu(
                        me, paused, onClock = { clock = true }, onPrinters = { printers = true }, onTheme = { pickTheme = true },
                        onLogout = { if (outbox.pending > 0) confirmLogout = true else scope.launch { repo.logout() } },
                    )
                }
            }
        },
    ) { inner ->
        Column(Modifier.padding(inner)) {
            if (!paused && outbox.failed > 0) FailedBanner(outbox, onDiscard = { scope.launch { repo.discardFailed() } })
            if (!paused) PrintProblemBanner(onOpen = { printers = true })
            Box(Modifier.weight(1f)) { CompositionLocalProvider(LocalOpenPrinters provides { printers = true }) { content() } }
        }
    }

    if (pickTheme) ThemePickerDialog(onDismiss = { pickTheme = false })
    if (printers) PrintersScreen(repo, onDismiss = { printers = false })
    if (clock) ClockDialog(repo, onDismiss = { clock = false })
    if (confirmLogout) ConfirmDialog(
        title = stringResource(R.string.logout_confirm_title), text = stringResource(R.string.logout_confirm_pending, outbox.pending),
        confirmLabel = stringResource(R.string.action_logout), onDismiss = { confirmLogout = false },
        onConfirm = { confirmLogout = false; scope.launch { repo.logout() } },
    )
}

/** Who is signed in, and everything that is theirs. A paused business leaves only the way out. */
@Composable
private fun AccountMenu(me: Staff, paused: Boolean, onClock: () -> Unit, onPrinters: () -> Unit, onTheme: () -> Unit, onLogout: () -> Unit) {
    val c = MaterialTheme.colorScheme
    val t = MaterialTheme.typography
    var open by remember { mutableStateOf(false) }
    if (LocalConfiguration.current.screenWidthDp >= 600) Column(Modifier.padding(end = 4.dp), horizontalAlignment = Alignment.End) {
        Text(me.name, style = t.titleSmall, maxLines = 1)
        Text(stringResource(me.role.labelRes()), style = t.bodySmall, color = c.onSurfaceVariant)
    }
    Box {
        val label = stringResource(R.string.account_menu)
        IconButton(onClick = { open = true }, modifier = Modifier.size(TouchTarget).semantics { contentDescription = label }) { Initials(me.name, 38.dp, strong = true) }
        DropdownMenu(
            expanded = open, onDismissRequest = { open = false }, modifier = Modifier.widthIn(min = 248.dp), shape = MaterialTheme.shapes.medium,
            border = if (LocalPalette.current.dark) BorderStroke(1.dp, c.outlineVariant) else null,
        ) {
            Row(Modifier.padding(horizontal = 14.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Initials(me.name, 42.dp)
                Column {
                    Text(me.name, style = t.titleMedium)
                    Text(stringResource(me.role.labelRes()), style = t.bodyMedium, color = c.onSurfaceVariant)
                }
            }
            @Composable
            fun entry(text: Int, onClick: () -> Unit) =
                DropdownMenuItem(text = { Text(stringResource(text), style = t.labelLarge) }, onClick = { open = false; onClick() }, modifier = Modifier.heightIn(min = 52.dp))
            if (!paused) {
                entry(R.string.clock_title, onClock)
                entry(R.string.print_title, onPrinters)
                entry(R.string.theme_title, onTheme)
            }
            HorizontalDivider(color = c.outlineVariant)
            entry(R.string.action_logout, onLogout)
        }
    }
}

/** The DELVE letters, dark or light as the theme needs. */
@Composable
fun Wordmark(height: Dp, modifier: Modifier = Modifier) =
    Image(painterResource(if (LocalPalette.current.dark) R.drawable.logo_light else R.drawable.logo_ink), "DELVE", modifier.height(height))

@Composable
private fun ConnectionState(connection: Connection, pending: Int) {
    val c = MaterialTheme.colorScheme
    when {
        connection == Connection.Offline ->
            StatusDot(if (pending > 0) stringResource(R.string.conn_offline_pending, pending) else stringResource(R.string.conn_offline), c.tertiary, color = c.tertiary)
        connection == Connection.Connecting -> StatusDot(stringResource(R.string.conn_connecting), c.outline)
        else -> StatusDot(if (pending > 0) stringResource(R.string.conn_syncing, pending) else stringResource(R.string.conn_live), c.accentFill)
    }
}

@Composable
private fun FailedBanner(outbox: OutboxStatus, onDiscard: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.errorContainer).padding(start = 16.dp, end = 8.dp, top = 4.dp, bottom = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f).padding(vertical = 6.dp)) {
            Text(stringResource(R.string.failed_banner, outbox.failed), color = MaterialTheme.colorScheme.onErrorContainer, style = MaterialTheme.typography.bodyMedium)
            outbox.lastError?.let { raw ->
                // A code we have a translated text for (e.g. method_disabled) beats the raw server message.
                val known = failureCode(raw)?.let(::errorRes)?.takeIf { it != R.string.err_cmd_generic }
                Text(known?.let { stringResource(it) } ?: raw, color = MaterialTheme.colorScheme.onErrorContainer, style = MaterialTheme.typography.bodySmall, maxLines = 2)
            }
        }
        TextButton(onClick = onDiscard, modifier = Modifier.padding(4.dp)) {
            Text(stringResource(R.string.action_discard), color = MaterialTheme.colorScheme.onErrorContainer)
        }
    }
}

fun Role.labelRes() = when (this) {
    Role.Owner -> R.string.role_owner; Role.Manager -> R.string.role_manager; Role.Cashier -> R.string.role_cashier
    Role.Waiter -> R.string.role_waiter; Role.Kitchen -> R.string.role_kitchen
    Role.Accountant -> R.string.role_accountant; Role.Unknown -> R.string.role_unknown
}
