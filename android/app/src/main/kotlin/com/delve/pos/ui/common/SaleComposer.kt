package com.delve.pos.ui.common

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material3.Button
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.delve.pos.R
import com.delve.pos.domain.Category
import com.delve.pos.domain.ItemStatus
import com.delve.pos.domain.Money
import com.delve.pos.domain.Product
import com.delve.pos.ui.theme.LocalPalette

class ComposerActions(
    val onAdd: (Product) -> Unit,
    val onSetQty: (LineUi, Int) -> Unit,
    val onRemove: (LineUi) -> Unit,
    val onNote: (LineUi, String?) -> Unit,
    /** Waiter only: mark a ready item (or all of them) as served. */
    val onServe: ((LineUi) -> Unit)? = null,
    val onServeAll: (() -> Unit)? = null,
    /** Kitchen bell only (no kitchen screen): the waiter also marks new and preparing food served when it comes back. */
    val bellServe: Boolean = false,
    /** Waiter only: a line typed in (name, price) for something not on the menu. Null when the order cannot take lines. */
    val onCustom: ((String, Long) -> Unit)? = null,
)

/**
 * Menu + order lines, shared by the waiter's order screen and the counter's quick sale / retail sale.
 * Wide (>= 600 dp): menu and order side by side. Phone: the menu with a bottom bar, and the order as its own page.
 * [footer] holds the context actions (Send to kitchen, Request bill, Charge ...); [header] the order meta (table, customer name).
 */
@Composable
fun SaleComposer(
    categories: List<Category>, products: List<Product>, lines: List<LineUi>, totals: Totals, vatRatePercent: Int,
    showPrepHint: Boolean, canVoidSent: Boolean, startOnCart: Boolean, actions: ComposerActions,
    header: @Composable () -> Unit, footer: @Composable ColumnScope.() -> Unit, modifier: Modifier = Modifier,
) {
    var showCart by rememberSaveable { mutableStateOf(startOnCart) }
    val qtyOf = remember(lines) { lines.filter { it.isDraft && it.productId != null }.groupBy { it.productId!! }.mapValues { (_, l) -> l.sumOf { it.qty } } }
    var typing by rememberSaveable { mutableStateOf(false) }
    val customHere = actions.onCustom?.let { { typing = true } }
    if (typing && actions.onCustom != null) CustomItemDialog(
        onSave = { n, p -> typing = false; actions.onCustom.invoke(n, p) }, onDismiss = { typing = false },
    )
    val itemCount = lines.sumOf { it.qty }

    BoxWithConstraints(modifier.fillMaxSize()) {
        if (maxWidth >= 600.dp) {
            Row(Modifier.fillMaxSize()) {
                ProductPicker(categories, products, qtyOf, showPrepHint, actions.onAdd, Modifier.weight(1.4f).fillMaxHeight().padding(top = 8.dp), onCustom = customHere)
                CartPanel(lines, totals, vatRatePercent, canVoidSent, actions, header, footer, Modifier.weight(1f).fillMaxHeight().padding(end = 16.dp, top = 8.dp, bottom = 16.dp))
            }
        } else if (showCart) {
            Column(Modifier.fillMaxSize().padding(start = 12.dp, end = 12.dp, bottom = 12.dp)) {
                TextButton(onClick = { showCart = false }, modifier = Modifier.heightIn(min = TouchTarget)) { Text(stringResource(R.string.back_to_menu)) }
                CartPanel(lines, totals, vatRatePercent, canVoidSent, actions, header, footer, Modifier.weight(1f))
            }
        } else {
            Column(Modifier.fillMaxSize()) {
                ProductPicker(categories, products, qtyOf, showPrepHint, actions.onAdd, Modifier.weight(1f).fillMaxWidth().padding(top = 8.dp), onCustom = customHere)
                val c = MaterialTheme.colorScheme
                val ink = if (itemCount == 0) c.onSurfaceVariant else c.onPrimary // quiet until there is something in it
                Row(
                    Modifier.fillMaxWidth().padding(start = 12.dp, end = 12.dp, bottom = 12.dp).heightIn(min = 60.dp).clip(MaterialTheme.shapes.medium)
                        .background(if (itemCount == 0) SolidColor(c.surfaceContainerHighest) else LocalPalette.current.accentBrush).clickable(role = Role.Button) { showCart = true }.padding(horizontal = 18.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Text(pluralStringResource(R.plurals.view_order, itemCount, itemCount), Modifier.weight(1f), style = MaterialTheme.typography.titleMedium, color = ink)
                    BigAmount(totals.total, MaterialTheme.typography.titleLarge, color = ink)
                }
            }
        }
    }
}

@Composable
private fun CartPanel(
    lines: List<LineUi>, totals: Totals, vatRatePercent: Int, canVoidSent: Boolean, actions: ComposerActions,
    header: @Composable () -> Unit, footer: @Composable ColumnScope.() -> Unit, modifier: Modifier,
) {
    val drafts = lines.filter { it.isDraft }
    val sent = lines.filter { !it.isDraft }.sortedBy { sentRank(it.status) }
    val ready = sent.count { it.status == ItemStatus.Ready }
    var noteFor by rememberSaveable { mutableStateOf<String?>(null) }
    var voidKey by rememberSaveable { mutableStateOf<String?>(null) }

    PosCard(modifier) {
        header()
        LazyColumn(Modifier.weight(1f).fillMaxWidth()) {
            if (ready > 0 && actions.onServeAll != null) item(key = "ready-banner") {
                ReadyBanner(ready, actions.onServeAll)
            }
            if (lines.isEmpty()) item(key = "empty") { EmptyState(stringResource(R.string.cart_empty)) }
            if (drafts.isNotEmpty()) {
                item(key = "h-draft") { SectionLabel(stringResource(R.string.section_draft), stringResource(R.string.section_draft_hint)) }
                items(drafts, key = { it.key }) { l ->
                    LineRow(l, actions, canVoidSent, onNote = { noteFor = l.key }, onVoid = { voidKey = l.key })
                }
            }
            if (sent.isNotEmpty()) {
                item(key = "h-sent") {
                    SectionLabel(stringResource(R.string.section_sent), if (canVoidSent) null else stringResource(R.string.sent_locked_hint))
                }
                items(sent, key = { it.key }) { l ->
                    LineRow(l, actions, canVoidSent, onNote = {}, onVoid = { voidKey = l.key })
                }
            }
        }
        HorizontalDivider(Modifier.padding(vertical = 8.dp), color = MaterialTheme.colorScheme.outlineVariant)
        TotalsBlock(totals, vatRatePercent)
        Column(Modifier.padding(top = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp), content = footer)
    }

    noteFor?.let { key ->
        val line = lines.firstOrNull { it.key == key }
        if (line == null) noteFor = null else TextPromptDialog(
            title = line.name, label = stringResource(R.string.note_label), initial = line.note.orEmpty(),
            confirmLabel = stringResource(R.string.action_save), required = false,
            onConfirm = { actions.onNote(line, it.ifBlank { null }); noteFor = null }, onDismiss = { noteFor = null },
        )
    }
    voidKey?.let { key ->
        val line = lines.firstOrNull { it.key == key }
        if (line == null) voidKey = null else ConfirmDialog(
            title = stringResource(R.string.void_item_title, line.name),
            text = stringResource(if (line.isDraft) R.string.remove_item_text else R.string.void_item_text),
            confirmLabel = stringResource(if (line.isDraft) R.string.action_remove else R.string.action_void), danger = true,
            onConfirm = { actions.onRemove(line); voidKey = null }, onDismiss = { voidKey = null },
        )
    }
}

/** Ready items first (they need action), then still cooking, served last. */
private fun sentRank(s: ItemStatus) = when (s) {
    ItemStatus.Ready -> 0; ItemStatus.Preparing -> 1; ItemStatus.New -> 2; ItemStatus.Served -> 3; ItemStatus.Draft -> 4
}

@Composable
private fun SectionLabel(title: String, hint: String?) {
    Column(Modifier.padding(top = 8.dp, bottom = 2.dp)) {
        Text(title, style = MaterialTheme.typography.titleSmall)
        if (hint != null) Text(hint, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
private fun ReadyBanner(count: Int, onServeAll: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Row(
        Modifier.fillMaxWidth().padding(bottom = 6.dp).background(c.primaryContainer, MaterialTheme.shapes.small).padding(start = 14.dp, end = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(pluralStringResource(R.plurals.ready_to_serve_n, count, count), Modifier.weight(1f), style = MaterialTheme.typography.titleSmall, color = c.onPrimaryContainer)
        TextButton(onClick = onServeAll, modifier = Modifier.heightIn(min = TouchTarget)) { Text(stringResource(R.string.action_serve_all)) }
    }
}

@Composable
private fun LineRow(l: LineUi, a: ComposerActions, canVoidSent: Boolean, onNote: () -> Unit, onVoid: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Column(Modifier.fillMaxWidth().padding(vertical = 8.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(l.name, style = MaterialTheme.typography.titleMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Text("${Money.format(l.unitPrice)} × ${l.qty}", style = MaterialTheme.typography.bodySmall, color = c.onSurfaceVariant)
            }
            if (l.isDraft) {
                QtyStepper(l.qty, onChange = { a.onSetQty(l, it) })
                IconButton(onClick = onVoid, modifier = Modifier.size(TouchTarget)) { Icon(Icons.Filled.Close, stringResource(R.string.action_remove), tint = c.onSurfaceVariant) }
            } else {
                Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(Money.format(l.lineTotal), style = MaterialTheme.typography.titleMedium)
                    ItemStatusLabel(l.status)
                }
                if (canVoidSent && l.status != ItemStatus.Served) {
                    IconButton(onClick = onVoid, modifier = Modifier.size(TouchTarget)) { Icon(Icons.Filled.Delete, stringResource(R.string.action_void), tint = c.onSurfaceVariant) }
                } else {
                    Box(Modifier.width(if (canVoidSent) TouchTarget else 28.dp), contentAlignment = Alignment.Center) { Icon(Icons.Filled.Lock, stringResource(R.string.item_locked), Modifier.size(16.dp), tint = c.onSurfaceVariant) }
                }
            }
        }
        if (l.isDraft) Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.weight(1f).heightIn(min = 40.dp).clickable(onClick = onNote), contentAlignment = Alignment.CenterStart) {
                Text(
                    if (l.note == null) stringResource(R.string.note_add) else stringResource(R.string.note_prefix, l.note),
                    style = MaterialTheme.typography.labelMedium, color = if (l.note == null) c.primary else c.tertiary,
                )
            }
            Text(Money.format(l.lineTotal), style = MaterialTheme.typography.titleMedium)
        } else if (l.note != null) {
            Text(stringResource(R.string.note_prefix, l.note), style = MaterialTheme.typography.labelMedium, color = c.tertiary)
        }
        if ((l.status == ItemStatus.Ready || (a.bellServe && (l.status == ItemStatus.New || l.status == ItemStatus.Preparing))) && a.onServe != null) {
            BusyButton(stringResource(R.string.action_mark_served), { a.onServe.invoke(l) }, Modifier.fillMaxWidth().padding(top = 6.dp))
        }
    }
}
