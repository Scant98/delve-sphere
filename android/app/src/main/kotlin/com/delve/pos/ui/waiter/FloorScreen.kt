package com.delve.pos.ui.waiter

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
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
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.delve.pos.R
import com.delve.pos.data.TableState
import com.delve.pos.data.TableStatus
import com.delve.pos.domain.Money
import com.delve.pos.domain.Order
import com.delve.pos.domain.OrderStatus
import com.delve.pos.ui.common.BusyButton
import com.delve.pos.ui.common.EmptyState
import com.delve.pos.ui.common.Pill
import com.delve.pos.ui.common.PosCard
import com.delve.pos.ui.common.SecondaryButton
import com.delve.pos.ui.common.StatusDot
import com.delve.pos.ui.common.elapsedText
import com.delve.pos.ui.theme.accentFill

/** Table grid grouped by zone + the takeaway checks that have no table. Dots: free = quiet, occupied = teal, billing = amber. */
@Composable
fun FloorScreen(
    states: List<TableState>, loose: List<Order>, now: Long,
    onTable: (TableState) -> Unit, onOrder: (Order) -> Unit, onTakeaway: () -> Unit, newTakeawayEnabled: Boolean,
    /** Closing the shift; null for who does not wait on tables. */
    onClose: (() -> Unit)? = null,
) {
    val zones = groupByZone(states)
    val readyNames = states.filter { it.summary().ready > 0 }.map { it.table.name } + loose.filter { it.readyCount() > 0 }.map { it.shortNumber() }

    Column(Modifier.fillMaxSize()) {
        // On a phone the buttons stand below the title.
        FlowRow(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(6.dp), itemVerticalAlignment = Alignment.CenterVertically) {
            Text(stringResource(R.string.floor_title), Modifier.weight(1f), style = MaterialTheme.typography.headlineMedium)
            if (onClose != null) SecondaryButton(stringResource(R.string.tab_shift), onClose, Modifier.heightIn(min = 54.dp))
            BusyButton(stringResource(R.string.action_new_takeaway), onTakeaway, enabled = newTakeawayEnabled, icon = Icons.Filled.Add)
        }
        Row(Modifier.padding(start = 16.dp, end = 16.dp, bottom = 10.dp), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            TableStatus.entries.forEach { s -> StatusDot("${stringResource(s.labelRes())} ${states.count { it.status == s }}", s.dot()) }
        }
        if (readyNames.isNotEmpty()) Text(
            stringResource(R.string.floor_ready_banner, readyNames.joinToString(", ")),
            Modifier.padding(start = 16.dp, end = 16.dp, bottom = 10.dp).fillMaxWidth().background(MaterialTheme.colorScheme.accentFill, MaterialTheme.shapes.small).padding(14.dp),
            style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onPrimary,
        )
        if (states.isEmpty() && loose.isEmpty()) EmptyState(stringResource(R.string.floor_no_tables))
        LazyVerticalGrid(
            columns = GridCells.Adaptive(150.dp), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalArrangement = Arrangement.spacedBy(12.dp),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 2.dp, bottom = 20.dp), modifier = Modifier.fillMaxSize(),
        ) {
            zones.forEach { (zone, tables) ->
                item(key = zone?.let { "z-$it" } ?: "no-zone", span = { GridItemSpan(maxLineSpan) }) { ZoneTitle(zone ?: stringResource(R.string.zone_other)) }
                items(tables, key = { it.table.id }) { t ->
                    val sum = t.summary()
                    CheckCard(
                        title = t.table.name,
                        corner = sum.since?.let { elapsedText(now, it) } ?: t.table.seats.takeIf { it > 0 }?.let { pluralStringResource(R.plurals.seats, it, it) },
                        line = listOfNotNull(sum.waiter, if (sum.checks > 1) pluralStringResource(R.plurals.checks, sum.checks, sum.checks) else null).joinToString(" · "),
                        amount = sum.total.takeIf { t.status != TableStatus.Free }, status = t.status, ready = sum.ready,
                    ) { onTable(t) }
                }
            }
            if (loose.isNotEmpty()) {
                item(key = "takeaway", span = { GridItemSpan(maxLineSpan) }) { ZoneTitle(stringResource(R.string.zone_takeaway)) }
                items(loose, key = { "o-${it.id}" }) { o ->
                    CheckCard(
                        title = o.shortNumber(), corner = elapsedText(now, o.createdAt), line = o.customerName.orEmpty(), amount = o.total,
                        status = if (o.status == OrderStatus.Billing) TableStatus.Billing else TableStatus.Occupied, ready = o.readyCount(),
                    ) { onOrder(o) }
                }
            }
        }
    }
}

@Composable
private fun Order.shortNumber() = stringResource(R.string.order_short, number.takeIf { it > 0 }?.toString() ?: "-")

@Composable
private fun ZoneTitle(text: String) = Text(text, Modifier.padding(top = 4.dp), style = MaterialTheme.typography.titleMedium)

fun TableStatus.labelRes() = when (this) {
    TableStatus.Free -> R.string.table_free; TableStatus.Occupied -> R.string.table_occupied; TableStatus.Billing -> R.string.table_billing
}

@Composable
fun TableStatus.dot(): Color = when (this) {
    TableStatus.Free -> MaterialTheme.colorScheme.outline; TableStatus.Occupied -> MaterialTheme.colorScheme.accentFill; TableStatus.Billing -> MaterialTheme.colorScheme.tertiary
}

/** A table or a takeaway: name and time on top, who and how much below. Free ones step back. */
@Composable
private fun CheckCard(title: String, corner: String?, line: String, amount: Long?, status: TableStatus, ready: Int, onClick: () -> Unit) {
    val c = MaterialTheme.colorScheme
    val t = MaterialTheme.typography
    PosCard(Modifier.fillMaxWidth().heightIn(min = 128.dp), onClick = onClick, arrangement = Arrangement.SpaceBetween) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(title, Modifier.weight(1f).alignByBaseline(), style = t.titleLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (corner != null) Text(corner, Modifier.alignByBaseline(), style = t.bodySmall, color = c.onSurfaceVariant)
        }
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            if (line.isNotEmpty()) Text(line, style = t.bodyMedium, color = c.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (amount != null) Text(Money.format(amount), style = t.titleMedium)
            FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, itemVerticalAlignment = Alignment.CenterVertically) { // below each other on a narrow card
                StatusDot(stringResource(status.labelRes()), status.dot(), color = if (status == TableStatus.Billing) c.tertiary else c.onSurfaceVariant)
                if (ready > 0) Pill(stringResource(R.string.badge_ready, ready), c.accentFill, c.onPrimary)
            }
        }
    }
}
