package com.delve.pos.ui.waiter

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.delve.pos.R
import com.delve.pos.data.TableState
import com.delve.pos.data.TableStatus
import com.delve.pos.domain.Money
import com.delve.pos.domain.Order
import com.delve.pos.domain.OrderStatus
import com.delve.pos.ui.common.EmptyState
import com.delve.pos.ui.common.Pill
import com.delve.pos.ui.common.elapsedText
import com.delve.pos.ui.theme.accentFill

/** Table grid grouped by zone + the takeaway checks that have no table. Colours: free = quiet, occupied = teal, billing = amber. */
@Composable
fun FloorScreen(
    states: List<TableState>, loose: List<Order>, now: Long,
    onTable: (TableState) -> Unit, onOrder: (Order) -> Unit, onTakeaway: () -> Unit, newTakeawayEnabled: Boolean,
) {
    val zones = groupByZone(states)
    val readyNames = states.filter { it.summary().ready > 0 }.map { it.table.name } +
        loose.filter { it.readyCount() > 0 }.map { stringResource(R.string.order_short, it.number.takeIf { n -> n > 0 }?.toString() ?: "-") }

    Column(Modifier.fillMaxSize().padding(horizontal = 12.dp)) {
        Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(stringResource(R.string.floor_title), style = MaterialTheme.typography.headlineSmall)
                Legend()
            }
            FilledTonalButton(onClick = onTakeaway, enabled = newTakeawayEnabled, modifier = Modifier.heightIn(min = 52.dp), shape = MaterialTheme.shapes.medium) {
                Icon(Icons.Filled.Add, null)
                Text(stringResource(R.string.action_new_takeaway), Modifier.padding(start = 6.dp))
            }
        }
        if (readyNames.isNotEmpty()) {
            Row(
                Modifier.fillMaxWidth().padding(bottom = 8.dp).background(MaterialTheme.colorScheme.accentFill, MaterialTheme.shapes.medium).padding(14.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    stringResource(R.string.floor_ready_banner, readyNames.joinToString(", ")),
                    style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onPrimary,
                )
            }
        }
        if (states.isEmpty() && loose.isEmpty()) {
            EmptyState(stringResource(R.string.floor_no_tables))
        }
        LazyVerticalGrid(
            columns = GridCells.Adaptive(150.dp), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp),
            contentPadding = PaddingValues(bottom = 16.dp), modifier = Modifier.fillMaxSize(),
        ) {
            zones.forEach { (zone, tables) ->
                item(key = "z-${zone ?: "-"}", span = { GridItemSpan(maxLineSpan) }) {
                    Text(zone ?: stringResource(R.string.zone_other), style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 6.dp))
                }
                items(tables, key = { it.table.id }) { TableCard(it, now) { onTable(it) } }
            }
            if (loose.isNotEmpty()) {
                item(key = "z-takeaway", span = { GridItemSpan(maxLineSpan) }) {
                    Text(stringResource(R.string.zone_takeaway), style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 6.dp))
                }
                items(loose, key = { "o-${it.id}" }) { LooseOrderCard(it, now) { onOrder(it) } }
            }
        }
    }
}

@Composable
private fun Legend() {
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(top = 4.dp)) {
        StatusPill(TableStatus.Free); StatusPill(TableStatus.Occupied); StatusPill(TableStatus.Billing)
    }
}

@Composable
private fun StatusPill(status: TableStatus) {
    val c = MaterialTheme.colorScheme
    val (container, content) = when (status) {
        TableStatus.Free -> c.surfaceContainer to c.onSurfaceVariant
        TableStatus.Occupied -> c.primaryContainer to c.onPrimaryContainer
        TableStatus.Billing -> c.tertiaryContainer to c.onTertiaryContainer
    }
    Pill(stringResource(status.labelRes()), container, content, outlined = status == TableStatus.Free)
}

private fun TableStatus.labelRes() = when (this) {
    TableStatus.Free -> R.string.table_free; TableStatus.Occupied -> R.string.table_occupied; TableStatus.Billing -> R.string.table_billing
}

@Composable
private fun TableCard(state: TableState, now: Long, onClick: () -> Unit) {
    val c = MaterialTheme.colorScheme
    val sum = state.summary()
    val (container, content) = when (state.status) {
        TableStatus.Free -> c.surfaceContainer to c.onSurface
        TableStatus.Occupied -> c.primaryContainer to c.onPrimaryContainer
        TableStatus.Billing -> c.tertiaryContainer to c.onTertiaryContainer
    }
    Card(
        onClick = onClick, modifier = Modifier.fillMaxWidth().heightIn(min = 124.dp), shape = MaterialTheme.shapes.large,
        colors = CardDefaults.cardColors(containerColor = container, contentColor = content),
        border = if (state.status == TableStatus.Free) BorderStroke(1.dp, c.outlineVariant) else null,
    ) {
        Column(Modifier.padding(14.dp).fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text(state.table.name, Modifier.weight(1f), style = MaterialTheme.typography.headlineSmall)
                if (sum.ready > 0) Pill(stringResource(R.string.badge_ready, sum.ready), c.accentFill, c.onPrimary)
            }
            if (state.table.seats > 0) Text(pluralStringResource(R.plurals.seats, state.table.seats, state.table.seats), style = MaterialTheme.typography.bodySmall, color = content.copy(alpha = 0.7f))
            sum.waiter?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = content.copy(alpha = 0.7f)) }
            Text(stringResource(state.status.labelRes()), style = MaterialTheme.typography.titleSmall)
            if (state.status != TableStatus.Free) {
                Text(Money.format(sum.total), style = MaterialTheme.typography.titleMedium)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    sum.since?.let { Text(elapsedText(now, it), style = MaterialTheme.typography.bodySmall) }
                    if (sum.checks > 1) Text(pluralStringResource(R.plurals.checks, sum.checks, sum.checks), style = MaterialTheme.typography.bodySmall)
                }
            }
        }
    }
}

@Composable
private fun LooseOrderCard(o: Order, now: Long, onClick: () -> Unit) {
    val c = MaterialTheme.colorScheme
    val billing = o.status == OrderStatus.Billing
    Card(
        onClick = onClick, modifier = Modifier.fillMaxWidth().heightIn(min = 108.dp), shape = MaterialTheme.shapes.large,
        colors = CardDefaults.cardColors(
            containerColor = if (billing) c.tertiaryContainer else c.primaryContainer,
            contentColor = if (billing) c.onTertiaryContainer else c.onPrimaryContainer,
        ),
    ) {
        Column(Modifier.padding(14.dp).fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text(stringResource(R.string.order_short, o.number.takeIf { it > 0 }?.toString() ?: "-"), Modifier.weight(1f), style = MaterialTheme.typography.titleLarge)
                if (o.readyCount() > 0) Pill(stringResource(R.string.badge_ready, o.readyCount()), c.accentFill, c.onPrimary)
            }
            o.customerName?.let { Text(it, style = MaterialTheme.typography.bodyMedium, maxLines = 1) }
            Text(stringResource(if (billing) R.string.table_billing else R.string.table_occupied), style = MaterialTheme.typography.titleSmall)
            Text(Money.format(o.total), style = MaterialTheme.typography.titleMedium)
            Text(elapsedText(now, o.createdAt), style = MaterialTheme.typography.bodySmall)
        }
    }
}
