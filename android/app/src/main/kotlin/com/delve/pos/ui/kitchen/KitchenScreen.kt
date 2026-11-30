package com.delve.pos.ui.kitchen

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Tab
import androidx.compose.material3.PrimaryTabRow
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.delve.pos.R
import com.delve.pos.data.KitchenItem
import com.delve.pos.data.PosRepository
import com.delve.pos.domain.ItemStatus
import com.delve.pos.domain.OrderType
import com.delve.pos.ui.common.CollectMessages
import com.delve.pos.ui.common.EmptyState
import com.delve.pos.ui.common.Pill
import com.delve.pos.ui.common.TouchTarget
import com.delve.pos.ui.common.elapsedText
import com.delve.pos.ui.common.rememberNowMs
import com.delve.pos.ui.theme.accentFill
import com.delve.pos.ui.theme.accentButtonColors

private val COLUMNS = listOf(ItemStatus.New, ItemStatus.Preparing, ItemStatus.Ready)

/** Live ticket board: New / Preparing / Ready. Tabs on a phone, three columns from 720 dp. The screen stays awake while shown. */
@Composable
fun KitchenScreen(repo: PosRepository) {
    val vm = viewModel { KitchenViewModel(repo) }
    // null until Room has answered once: that first real list is the baseline for "new ticket" highlighting.
    val loaded by repo.kitchenItems.collectAsStateWithLifecycle(initialValue = null)
    val items = loaded.orEmpty()
    val now by rememberNowMs(5_000)
    val snackbar = remember { SnackbarHostState() }
    val tickets = remember(items) { buildTickets(items) }
    val tracker = remember { FreshTracker(highlightMs = 15_000) }
    var fresh by remember { mutableStateOf(emptySet<String>()) }
    var tab by rememberSaveable { mutableIntStateOf(0) }
    val soundOn by repo.kitchenSound.collectAsStateWithLifecycle()
    // Ids in `new` at the last list; null until the first list (the snapshot shown on opening never beeps). Reset with the screen.
    var knownNew by remember { mutableStateOf<Set<String>?>(null) }
    CollectMessages(vm.runner, snackbar)
    KeepScreenOn()
    LaunchedEffect(tickets, now, loaded != null) {
        if (loaded != null) fresh = tracker.update(items.map { it.item.id }.toSet(), now) // by item id: moving to Preparing/Ready is not "new"
    }
    LaunchedEffect(loaded) {
        val list = loaded ?: return@LaunchedEffect
        val current = newItemIds(list)
        val entered = newlyNew(knownNew, current)
        knownNew = current
        if (entered.isNotEmpty() && soundOn) playNewTicketTone() // one tone per batch, however many items a ticket has
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background, contentWindowInsets = WindowInsets(0),
        snackbarHost = { SnackbarHost(snackbar) },
    ) { inner ->
        BoxWithConstraints(Modifier.padding(inner).fillMaxSize()) {
            val wide = maxWidth >= 720.dp
            Column(Modifier.fillMaxSize()) {
                Row(Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surface), verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.weight(1f)) {
                        if (!wide) PrimaryTabRow(selectedTabIndex = tab, containerColor = MaterialTheme.colorScheme.surface) {
                            COLUMNS.forEachIndexed { i, status ->
                                Tab(
                                    selected = tab == i, onClick = { tab = i }, modifier = Modifier.heightIn(min = 56.dp),
                                    text = { Text("${stringResource(status.columnRes())} (${tickets[status].orEmpty().size})", style = MaterialTheme.typography.titleSmall) },
                                )
                            }
                        }
                    }
                    SoundToggle(soundOn, onToggle = { repo.setKitchenSound(!soundOn) })
                }
                if (wide) {
                    Row(Modifier.fillMaxSize().padding(horizontal = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        COLUMNS.forEach { status ->
                            Column(Modifier.weight(1f)) {
                                Text(
                                    "${stringResource(status.columnRes())} (${tickets[status].orEmpty().size})",
                                    Modifier.padding(horizontal = 8.dp, vertical = 10.dp), style = MaterialTheme.typography.titleLarge,
                                )
                                TicketList(status, tickets[status].orEmpty(), now, fresh, vm)
                            }
                        }
                    }
                } else {
                    TicketList(COLUMNS[tab], tickets[COLUMNS[tab]].orEmpty(), now, fresh, vm)
                }
            }
        }
    }
}

/** Mute / unmute the new-ticket tone (persisted per device, SPEC section 9). */
@Composable
private fun SoundToggle(on: Boolean, onToggle: () -> Unit) {
    IconButton(onClick = onToggle, modifier = Modifier.padding(horizontal = 4.dp).size(TouchTarget)) {
        Icon(
            painterResource(if (on) R.drawable.ic_volume_up else R.drawable.ic_volume_off),
            stringResource(if (on) R.string.kitchen_sound_on else R.string.kitchen_sound_off),
            tint = if (on) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@Composable
private fun TicketList(status: ItemStatus, list: List<Ticket>, now: Long, fresh: Set<String>, vm: KitchenViewModel) {
    if (list.isEmpty()) {
        EmptyState(stringResource(status.emptyRes()))
        return
    }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(8.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        items(list, key = { it.key }) { t -> TicketCard(t, now, t.items.any { it.item.id in fresh }, vm) }
    }
}

@Composable
private fun TicketCard(t: Ticket, now: Long, fresh: Boolean, vm: KitchenViewModel) {
    val c = MaterialTheme.colorScheme
    val age = if (t.status == ItemStatus.Ready) Age.Normal else t.sentAt?.let { ageBucket(now - it) } ?: Age.Normal
    val (container, accent) = when (age) {
        Age.Normal -> c.surfaceContainer to c.onSurface
        Age.Warn -> c.tertiaryContainer to c.tertiary
        Age.Critical -> c.errorContainer to c.error
    }
    Card(
        modifier = Modifier.fillMaxWidth().widthIn(max = 640.dp), shape = MaterialTheme.shapes.large,
        colors = CardDefaults.cardColors(containerColor = container),
        border = if (fresh) BorderStroke(3.dp, c.primary) else null,
    ) {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(t.title(), style = MaterialTheme.typography.headlineSmall)
                        if (fresh) Pill(stringResource(R.string.ticket_new), c.accentFill, c.onPrimary)
                    }
                    Text(
                        stringResource(R.string.order_short, t.orderNumber.takeIf { it > 0 }?.toString() ?: "-") + (t.customerName?.let { " · $it" } ?: ""),
                        style = MaterialTheme.typography.bodyMedium, color = c.onSurfaceVariant,
                    )
                }
                t.sentAt?.let { Text(elapsedText(now, it), style = MaterialTheme.typography.titleLarge, color = accent, fontWeight = FontWeight.Bold) }
            }
            t.orderNote?.takeIf { it.isNotBlank() }?.let {
                Text(stringResource(R.string.ticket_order_note, it), style = MaterialTheme.typography.titleSmall, color = c.tertiary)
            }
            t.items.forEach { ItemRow(it, t.status, vm) }
            when (t.status) {
                ItemStatus.New -> Button(
                    onClick = { vm.advanceTicket(t, ItemStatus.Preparing) }, modifier = Modifier.fillMaxWidth().heightIn(min = 60.dp),
                    colors = accentButtonColors(), shape = MaterialTheme.shapes.medium,
                ) { Text(stringResource(R.string.action_start_all), style = MaterialTheme.typography.titleMedium) }
                ItemStatus.Preparing -> Button(
                    onClick = { vm.advanceTicket(t, ItemStatus.Ready) }, modifier = Modifier.fillMaxWidth().heightIn(min = 60.dp),
                    colors = accentButtonColors(), shape = MaterialTheme.shapes.medium,
                ) { Text(stringResource(R.string.action_all_ready), style = MaterialTheme.typography.titleMedium) }
                else -> Text(stringResource(R.string.ticket_waiting_waiter), style = MaterialTheme.typography.bodyMedium, color = c.primary)
            }
        }
    }
}

@Composable
private fun ItemRow(k: KitchenItem, status: ItemStatus, vm: KitchenViewModel) {
    val c = MaterialTheme.colorScheme
    val next = nextStatus(status)
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text("${k.item.qty}×", Modifier.widthIn(min = 44.dp), style = MaterialTheme.typography.headlineSmall, color = c.primary)
        Column(Modifier.weight(1f)) {
            Text(k.item.name, style = MaterialTheme.typography.titleLarge)
            k.item.note?.takeIf { it.isNotBlank() }?.let {
                Text(stringResource(R.string.ticket_item_note, it), style = MaterialTheme.typography.titleMedium, color = c.tertiary, fontWeight = FontWeight.Bold)
            }
        }
        if (next != null) FilledTonalButton(
            onClick = { vm.advance(k.orderId, k.item.id, next) }, modifier = Modifier.heightIn(min = 52.dp).padding(start = 8.dp),
            shape = MaterialTheme.shapes.medium,
        ) { Text(stringResource(if (next == ItemStatus.Preparing) R.string.action_start else R.string.action_ready)) }
    }
}

@Composable
private fun Ticket.title(): String = when (orderType) {
    OrderType.DineIn -> tableName ?: "?"
    OrderType.Takeaway -> stringResource(R.string.takeaway)
    OrderType.Counter -> stringResource(R.string.counter_sale)
}

private fun ItemStatus.columnRes() = when (this) {
    ItemStatus.New -> R.string.kitchen_col_new; ItemStatus.Preparing -> R.string.kitchen_col_preparing; else -> R.string.kitchen_col_ready
}

private fun ItemStatus.emptyRes() = when (this) {
    ItemStatus.New -> R.string.kitchen_empty_new; ItemStatus.Preparing -> R.string.kitchen_empty_preparing; else -> R.string.kitchen_empty_ready
}

@Composable
private fun KeepScreenOn() {
    val view = LocalView.current
    DisposableEffect(view) {
        view.keepScreenOn = true
        onDispose { view.keepScreenOn = false }
    }
}
