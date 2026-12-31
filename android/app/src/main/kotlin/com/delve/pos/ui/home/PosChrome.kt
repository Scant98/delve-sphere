package com.delve.pos.ui.home

import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.ExitToApp
import androidx.compose.material.icons.filled.DateRange
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.delve.pos.R
import com.delve.pos.data.OutboxStatus
import com.delve.pos.data.PosRepository
import com.delve.pos.data.sync.Connection
import com.delve.pos.domain.Role
import com.delve.pos.ui.common.errorRes
import com.delve.pos.ui.common.failureCode
import com.delve.pos.ui.print.LocalOpenPrinters
import com.delve.pos.ui.print.PrintProblemBanner
import com.delve.pos.ui.print.PrintersScreen
import com.delve.pos.ui.theme.ThemePickerDialog
import kotlinx.coroutines.launch

/**
 * App bar + status banner shared by every screen after login: business name, connection indicator
 * (live / offline / syncing N), clock in / out, theme, failed-sync banner with discard, sign out.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PosChrome(repo: PosRepository, title: String, onBack: (() -> Unit)? = null, content: @Composable () -> Unit) {
    val session by repo.session.collectAsStateWithLifecycle()
    val connection by repo.connection.collectAsStateWithLifecycle()
    val outbox by repo.outbox.collectAsStateWithLifecycle(initialValue = OutboxStatus(0, 0, null))
    val scope = rememberCoroutineScope()
    var confirmLogout by remember { mutableStateOf(false) }
    var pickTheme by remember { mutableStateOf(false) }
    var clock by remember { mutableStateOf(false) }
    var menu by remember { mutableStateOf(false) }
    var printers by remember { mutableStateOf(false) }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text(title, style = MaterialTheme.typography.titleLarge, maxLines = 1)
                        session?.staff?.let { Text(stringResource(R.string.signed_in_as, it.name, stringResource(it.role.labelRes())), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1) }
                    }
                },
                navigationIcon = {
                    if (onBack != null) IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, stringResource(R.string.action_back)) }
                },
                actions = {
                    if (session?.accessPaused != true) {
                        ConnectionIndicator(connection, outbox.pending)
                        IconButton(onClick = { clock = true }) { Icon(Icons.Filled.DateRange, stringResource(R.string.clock_title)) }
                        Box {
                            IconButton(onClick = { menu = true }) { Icon(Icons.Filled.Settings, stringResource(R.string.settings_title)) }
                            DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                                DropdownMenuItem(text = { Text(stringResource(R.string.print_title)) }, onClick = { menu = false; printers = true })
                                DropdownMenuItem(text = { Text(stringResource(R.string.theme_title)) }, onClick = { menu = false; pickTheme = true })
                            }
                        }
                    }
                    IconButton(onClick = { if (outbox.pending > 0) confirmLogout = true else scope.launch { repo.logout() } }) {
                        Icon(Icons.AutoMirrored.Filled.ExitToApp, stringResource(R.string.action_logout))
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = MaterialTheme.colorScheme.surface),
            )
        },
    ) { inner ->
        Column(Modifier.padding(inner)) {
            if (session?.accessPaused != true && outbox.failed > 0) FailedBanner(outbox, onDiscard = { scope.launch { repo.discardFailed() } })
            if (session?.accessPaused != true) PrintProblemBanner(onOpen = { printers = true })
            Box(Modifier.weight(1f)) { CompositionLocalProvider(LocalOpenPrinters provides { printers = true }) { content() } }
        }
    }

    if (pickTheme) ThemePickerDialog(onDismiss = { pickTheme = false })
    if (printers) PrintersScreen(repo, onDismiss = { printers = false })
    if (clock) ClockDialog(repo, onDismiss = { clock = false })
    if (confirmLogout) {
        AlertDialog(
            onDismissRequest = { confirmLogout = false },
            title = { Text(stringResource(R.string.logout_confirm_title)) },
            text = { Text(stringResource(R.string.logout_confirm_pending, outbox.pending)) },
            confirmButton = { TextButton(onClick = { confirmLogout = false; scope.launch { repo.logout() } }) { Text(stringResource(R.string.action_logout)) } },
            dismissButton = { TextButton(onClick = { confirmLogout = false }) { Text(stringResource(R.string.action_cancel)) } },
        )
    }
}

@Composable
fun ConnectionIndicator(connection: Connection, pending: Int) {
    val (color, text) = when {
        connection == Connection.Offline ->
            MaterialTheme.colorScheme.tertiary to (if (pending > 0) stringResource(R.string.conn_offline_pending, pending) else stringResource(R.string.conn_offline))
        connection == Connection.Connecting -> MaterialTheme.colorScheme.secondary to stringResource(R.string.conn_connecting)
        pending > 0 -> MaterialTheme.colorScheme.primary to stringResource(R.string.conn_syncing, pending)
        else -> MaterialTheme.colorScheme.primary to stringResource(R.string.conn_live)
    }
    Row(Modifier.padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        Box(Modifier.size(10.dp).background(color, CircleShape))
        Text(text, style = MaterialTheme.typography.labelLarge, color = color, maxLines = 1)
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
                Text(known?.let { stringResource(it) } ?: raw, color = MaterialTheme.colorScheme.onErrorContainer.copy(alpha = 0.7f), style = MaterialTheme.typography.bodySmall, maxLines = 2)
            }
        }
        TextButton(onClick = onDiscard, modifier = Modifier.padding(4.dp)) {
            Text(stringResource(R.string.action_discard), color = MaterialTheme.colorScheme.onErrorContainer)
        }
    }
}

private fun Role.labelRes() = when (this) {
    Role.Owner -> R.string.role_owner; Role.Manager -> R.string.role_manager; Role.Cashier -> R.string.role_cashier
    Role.Waiter -> R.string.role_waiter; Role.Kitchen -> R.string.role_kitchen
    Role.Accountant -> R.string.role_accountant; Role.Unknown -> R.string.role_unknown
}
