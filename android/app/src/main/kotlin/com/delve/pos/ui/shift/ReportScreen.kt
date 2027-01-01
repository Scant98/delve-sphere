package com.delve.pos.ui.shift

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material3.FilledTonalIconButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.delve.pos.R
import com.delve.pos.data.PosRepository
import com.delve.pos.domain.Business
import com.delve.pos.domain.Eat
import com.delve.pos.domain.Money
import com.delve.pos.domain.ShiftKind
import com.delve.pos.domain.ShiftStatus
import com.delve.pos.domain.TillReport
import com.delve.pos.ui.common.BigAmount
import com.delve.pos.ui.common.EmptyState
import com.delve.pos.ui.common.PosCard
import com.delve.pos.ui.common.rememberNowMs
import com.delve.pos.ui.counter.DaySummaryText
import com.delve.pos.ui.theme.LocalPalette
import com.delve.pos.ui.theme.accentFill
import java.time.LocalDate
import java.time.format.DateTimeFormatter

/** The cashier's day: what was sold, how it was paid, by whom, and which shifts were closed. The server adds it up, as in the back office. */
@Composable
fun ReportScreen(repo: PosRepository, biz: Business) {
    val now by rememberNowMs()
    val today = DaySummaryText.eatDate(now)
    var picked by rememberSaveable { mutableStateOf<String?>(null) } // null: today, also after midnight
    val day = picked ?: today
    val f = rememberFresh(repo, day) { repo.tillReport(day) }
    fun move(by: Long) { val d = LocalDate.parse(day).plusDays(by).toString(); picked = d.takeIf { it < today } }
    val name = LocalDate.parse(day).format(DateTimeFormatter.ofPattern("EEEE d MMMM", LocalConfiguration.current.locales[0]))
    Page(760) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Column(Modifier.weight(1f)) {
                Text(stringResource(R.string.tab_report), style = MaterialTheme.typography.headlineMedium)
                Text(if (day == today) "${stringResource(R.string.tab_today)} · $name" else name, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            FilledTonalIconButton({ move(-1) }) { Icon(Icons.AutoMirrored.Filled.KeyboardArrowLeft, stringResource(R.string.report_previous)) }
            FilledTonalIconButton({ move(1) }, enabled = day < today) { Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, stringResource(R.string.report_next)) }
        }
        Loaded(f) { Figures(biz, it) }
    }
}

@Composable
private fun Figures(biz: Business, d: TillReport) = Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
    val c = MaterialTheme.colorScheme
    val t = MaterialTheme.typography
    Column(Modifier.fillMaxWidth().background(LocalPalette.current.accentBrush, MaterialTheme.shapes.medium).padding(20.dp)) {
        Text(stringResource(R.string.report_sales), color = c.onPrimary)
        BigAmount(d.gross, t.displaySmall, color = c.onPrimary)
        Text(pluralStringResource(R.plurals.bills_n, d.orders, d.orders), style = t.titleMedium, color = c.onPrimary)
    }
    PosCard(Modifier.fillMaxWidth(), padding = 18.dp, arrangement = Arrangement.spacedBy(14.dp)) {
        Row { Tile(R.string.report_average, if (d.orders > 0) Math.round(d.gross.toDouble() / d.orders) else 0); Tile(R.string.summary_discounts, d.discounts) }
        Row { Tile(R.string.report_cancelled, d.cancelled.total, d.cancelled.orders); Tile(R.string.report_open, d.open.total, d.open.orders) }
    }
    if (d.orders == 0) EmptyState(stringResource(R.string.report_none))
    val money = d.byMethod.filterValues { it != 0L }.entries.sortedByDescending { it.value }
    if (money.isNotEmpty() || d.unfinished.isNotEmpty()) Section(R.string.report_money) {
        Text(stringResource(R.string.report_money_hint), style = t.bodyMedium, color = c.onSurfaceVariant)
        money.forEach { (m, n) ->
            val share = if (d.gross > 0) (n.toFloat() / d.gross).coerceIn(0f, 1f) else 0f
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Line(methodName(biz, m), "${Math.round(share * 100)}%", n)
                Box(Modifier.fillMaxWidth().height(8.dp).background(c.surfaceContainerHighest, CircleShape)) { Box(Modifier.fillMaxWidth(share.coerceAtLeast(0.02f)).height(8.dp).background(c.accentFill, CircleShape)) }
            }
        }
        if (d.unfinished.isNotEmpty()) {
            val parts = d.unfinished.map { (m, n) -> "${methodName(biz, m)} ${Money.format(n)}" }
            Text(stringResource(R.string.report_unfinished, parts.joinToString(", ")), style = t.bodyMedium, color = c.tertiary)
        }
    }
    if (d.closes.isNotEmpty()) Section(R.string.report_closes) {
        d.closes.forEach { s ->
            Column {
                Line(s.staffName, stringResource(if (s.kind == ShiftKind.Waiter) R.string.role_waiter else R.string.role_cashier) + " · " + listOfNotNull(s.since, s.at).joinToString(" – ") { Eat.clock(it) }, s.total)
                if (s.kind == ShiftKind.Cashier) Differences(biz, s.off) else if (s.status == ShiftStatus.Waiting) Text(stringResource(R.string.shift_waiting), style = t.bodyMedium, color = c.tertiary)
                s.note?.let { Text(it, style = t.bodyMedium, color = c.onSurfaceVariant) }
            }
        }
    }
    if (d.byStaff.isNotEmpty()) Section(R.string.report_staff) { d.byStaff.forEach { Line(it.name, pluralStringResource(R.plurals.bills_n, it.orders, it.orders), it.gross) } }
    if (d.topProducts.isNotEmpty()) Section(R.string.report_items) { d.topProducts.forEach { Line("${it.qty}× ${it.name}", null, it.amount) } }
}

@Composable
private fun androidx.compose.foundation.layout.RowScope.Tile(label: Int, amount: Long, bills: Int? = null) = Column(Modifier.weight(1f)) {
    Text(stringResource(label), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
    BigAmount(amount, MaterialTheme.typography.titleLarge)
    if (bills != null) Text(pluralStringResource(R.plurals.bills_n, bills, bills), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
}

@Composable
private fun Section(title: Int, content: @Composable ColumnScope.() -> Unit) = PosCard(Modifier.fillMaxWidth(), padding = 18.dp, arrangement = Arrangement.spacedBy(12.dp)) {
    Text(stringResource(title), style = MaterialTheme.typography.titleLarge)
    content()
}

@Composable
private fun Line(name: String, note: String?, amount: Long) = Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
    Column(Modifier.weight(1f)) {
        Text(name, style = MaterialTheme.typography.titleMedium)
        if (note != null) Text(note, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
    Text(Money.format(amount), style = MaterialTheme.typography.titleMedium)
}
