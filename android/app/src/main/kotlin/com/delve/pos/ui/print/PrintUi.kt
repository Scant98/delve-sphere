package com.delve.pos.ui.print

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.DialogWindowProvider
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.delve.pos.R
import com.delve.pos.data.PosRepository
import com.delve.pos.domain.Business
import com.delve.pos.domain.Category
import com.delve.pos.domain.ItemStatus
import com.delve.pos.domain.Order
import com.delve.pos.domain.Vertical
import com.delve.pos.print.BlePrinterLink
import com.delve.pos.print.EscPos
import com.delve.pos.print.FoundPrinter
import com.delve.pos.print.PrintCenter
import com.delve.pos.print.PrintFailure
import com.delve.pos.print.PrintJob
import com.delve.pos.print.PrintProblem
import com.delve.pos.print.PrintRole
import com.delve.pos.print.PrintSettings
import com.delve.pos.print.PrintTexts
import com.delve.pos.print.Printer
import com.delve.pos.print.SlipStrings
import com.delve.pos.ui.common.BusyButton
import com.delve.pos.ui.common.ChoiceChip
import com.delve.pos.ui.common.PosCard
import com.delve.pos.ui.common.SecondaryButton
import com.delve.pos.ui.common.StatusDot
import com.delve.pos.ui.counter.ReceiptText
import com.delve.pos.ui.counter.receiptStrings
import com.delve.pos.ui.theme.LocalPalette
import com.delve.pos.ui.theme.accentFill
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.launch

/** Printing on this device; null in tests and previews. */
val LocalPrinting = staticCompositionLocalOf<PrintCenter?> { null }
/** Opens the Printers screen: a print button without a printer leads there. */
val LocalOpenPrinters = staticCompositionLocalOf<() -> Unit> { {} }

fun PrintRole.labelRes() = when (this) { PrintRole.Receipt -> R.string.print_role_receipt; PrintRole.Kitchen -> R.string.print_role_kitchen; PrintRole.Bar -> R.string.print_role_bar }
private fun PrintRole.descRes() = when (this) { PrintRole.Receipt -> R.string.print_role_receipt_desc; PrintRole.Kitchen -> R.string.print_role_kitchen_desc; PrintRole.Bar -> R.string.print_role_bar_desc }
fun PrintProblem.textRes() = when (this) {
    PrintProblem.Permission -> R.string.print_err_permission; PrintProblem.BluetoothOff -> R.string.print_err_off; PrintProblem.NotFound -> R.string.print_err_not_found
    PrintProblem.NoPaper -> R.string.print_err_paper; PrintProblem.CoverOpen -> R.string.print_err_cover; PrintProblem.NotAPrinter -> R.string.print_err_not_printer
    PrintProblem.Broken -> R.string.print_err_broken; PrintProblem.Old -> R.string.print_err_old
}
private fun problemRes(name: String) = (PrintProblem.entries.firstOrNull { it.name == name } ?: PrintProblem.Broken).textRes()

/** What goes on paper, in the language of the device. */
class AndroidPrintTexts(private val context: Context) : PrintTexts {
    private fun g(id: Int, vararg a: Any) = context.resources.getString(id, *a)
    override val slips get() = SlipStrings(
        kitchen = g(R.string.slip_kitchen), bar = g(R.string.slip_bar), table = g(R.string.receipt_table), takeaway = g(R.string.takeaway), counter = g(R.string.counter_sale),
        order = g(R.string.receipt_order), waiter = g(R.string.slip_waiter), customer = g(R.string.receipt_customer), note = g(R.string.note_label),
        changed = g(R.string.slip_changed), cancelled = g(R.string.slip_cancelled), again = g(R.string.slip_again),
    )
    override val total get() = g(R.string.total).uppercase()
    override val copy get() = g(R.string.slip_copy)
    override val testTitle get() = g(R.string.print_test_title)
    override fun receipt(business: Business, order: Order, table: String?, staff: String?, columns: Int) =
        ReceiptText.lines(ReceiptText.model(business, order, table, staff, receiptStrings(business, context.resources)), columns, EscPos::plain)
    override fun title(role: PrintRole, slip: Boolean, order: Order, table: String?) =
        listOfNotNull(g(if (slip && role == PrintRole.Receipt) R.string.receipt_order else role.labelRes()), table, if (order.number > 0) "#${order.number}" else null).joinToString(" · ")
    override fun test(role: PrintRole, printer: Printer) = "DELVE\n" + g(R.string.print_test_body, g(role.labelRes()), printer.label)
}

/** The device that prints by itself must stay awake: orders only arrive while the app runs. */
@Composable
fun KeepAwakeWhilePrinting() {
    val s = LocalPrinting.current?.settings?.collectAsStateWithLifecycle()?.value ?: return
    val view = LocalView.current
    val context = LocalContext.current
    // One that only prints on request stays awake while it is plugged in: beside the printers it is, in a waiter's pocket it is not.
    var plugged by remember { mutableStateOf(false) }
    DisposableEffect(context) {
        val power = object : BroadcastReceiver() { override fun onReceive(c: Context, i: Intent) { plugged = i.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) != 0 } }
        ContextCompat.registerReceiver(context, power, IntentFilter(Intent.ACTION_BATTERY_CHANGED), ContextCompat.RECEIVER_NOT_EXPORTED)
        onDispose { context.unregisterReceiver(power) }
    }
    val awake = s.auto || (s.helps && (s.forOthers == true || plugged))
    DisposableEffect(awake) { view.keepScreenOn = awake; onDispose { view.keepScreenOn = false } }
}

@Composable
fun PrintProblemBanner(onOpen: () -> Unit) {
    val printing = LocalPrinting.current ?: return
    val jobs by printing.jobs.collectAsStateWithLifecycle(emptyList())
    val stuck = jobs.filter { it.error != null }
    if (stuck.isEmpty()) return
    val c = MaterialTheme.colorScheme
    Row(Modifier.fillMaxWidth().background(c.errorContainer).padding(start = 16.dp, end = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f).padding(vertical = 8.dp)) {
            Text(stringResource(R.string.print_banner, jobs.size), color = c.onErrorContainer, style = MaterialTheme.typography.bodyMedium)
            Text(stringResource(problemRes(stuck.first().error!!)), color = c.onErrorContainer, style = MaterialTheme.typography.bodySmall)
        }
        TextButton(onClick = onOpen) { Text(stringResource(R.string.print_open), color = c.onErrorContainer) }
    }
}

/** The order slip for the kitchen, once something was sent. */
@Composable
fun PrintOrderButton(order: Order) {
    val printing = LocalPrinting.current ?: return
    if (order.items.none { !it.voided && it.status != ItemStatus.Draft }) return
    val settings by printing.settings.collectAsStateWithLifecycle()
    val openPrinters = LocalOpenPrinters.current
    val scope = rememberCoroutineScope()
    var sent by remember(order.id, order.updatedAt) { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    SecondaryButton(
        stringResource(R.string.action_print_order), modifier = Modifier.fillMaxWidth(), enabled = !busy,
        onClick = {
            if (settings.printers.isEmpty()) openPrinters()
            else { busy = true; scope.launch { try { if (printing.printOrder(order.id)) sent = true } finally { busy = false } } }
        },
    )
    if (sent) Text(stringResource(R.string.print_sent), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
}

/** Print / Print again. Without a receipt printer it leads to the Printers screen. */
@Composable
fun PrintReceiptButton(business: Business, order: Order, tableName: String?, staffName: String?) {
    val printing = LocalPrinting.current ?: return
    val settings by printing.settings.collectAsStateWithLifecycle()
    val openPrinters = LocalOpenPrinters.current
    val scope = rememberCoroutineScope()
    var sent by remember(order.id) { mutableStateOf(false) }
    // With automatic receipts on, this one is already on its way: another is a second copy.
    val again = sent || settings.autoReceipts
    SecondaryButton(
        stringResource(if (again) R.string.action_print_again else R.string.action_print_receipt), modifier = Modifier.fillMaxWidth(),
        onClick = { scope.launch { if (printing.printReceipt(business, order, tableName, staffName)) sent = true else openPrinters() } },
    )
    if (sent) Text(stringResource(R.string.print_sent), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
}

@Composable
fun PrintersScreen(repo: PosRepository, onDismiss: () -> Unit) {
    val printing = LocalPrinting.current ?: return
    val settings by printing.settings.collectAsStateWithLifecycle()
    val jobs by printing.jobs.collectAsStateWithLifecycle(emptyList())
    val business by repo.business.collectAsStateWithLifecycle(null)
    val categories by repo.categories.collectAsStateWithLifecycle(emptyList())
    val scope = rememberCoroutineScope()
    var choosing by remember { mutableStateOf<PrintRole?>(null) }
    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        // A dialog is a window of its own: without this the system buttons are white on the light page.
        val view = LocalView.current
        val dark = LocalPalette.current.dark
        SideEffect { (view.parent as? DialogWindowProvider)?.window?.let { WindowCompat.getInsetsController(it, view).run { isAppearanceLightStatusBars = !dark; isAppearanceLightNavigationBars = !dark } } }
        Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
            PrintersContent(
                // Automatic printing belongs to one business: signed in to another, it is off.
                settings.let { if (it.businessId == business?.id) it else it.copy(autoSlips = false, autoReceipts = false, ownSlips = false, forOthers = false) },
                jobs, categories, printing.barOf(categories, settings), kitchen = business?.vertical == Vertical.Restaurant, // also without a kitchen screen: then the paper is all the kitchen has
                onDismiss = onDismiss, onChoose = { choosing = it }, onRemove = { printing.setPrinter(it, null) },
                onColumns = { r, n -> settings.printers[r]?.let { printing.setPrinter(r, it.copy(columns = n)) } },
                onTest = { scope.launch { printing.printTest(it) } }, onAuto = { s, r, own -> scope.launch { printing.setAuto(s, r, own) } }, onForOthers = { scope.launch { printing.setForOthers(it) } },
                onBar = printing::setBar, onRetry = printing::retry, onRemoveJob = { scope.launch { printing.remove(it) } },
            )
        }
    }
    choosing?.let { role ->
        ScanDialog(printing, onDismiss = { choosing = null }) { f ->
            printing.setPrinter(role, Printer(f.address, f.name, settings.printers[role]?.columns ?: Printer.WIDE)); choosing = null
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun PrintersContent(
    settings: PrintSettings, jobs: List<PrintJob>, categories: List<Category>, bar: Set<String>, kitchen: Boolean,
    onDismiss: () -> Unit, onChoose: (PrintRole) -> Unit, onRemove: (PrintRole) -> Unit, onColumns: (PrintRole, Int) -> Unit, onTest: (PrintRole) -> Unit,
    onAuto: (slips: Boolean, receipts: Boolean, own: Boolean) -> Unit, onForOthers: (Boolean) -> Unit, onBar: (Set<String>) -> Unit, onRetry: () -> Unit, onRemoveJob: (Long) -> Unit,
) {
    val c = MaterialTheme.colorScheme
    val t = MaterialTheme.typography
    Column(Modifier.safeDrawingPadding().fillMaxSize(), horizontalAlignment = Alignment.CenterHorizontally) {
        Row(Modifier.widthIn(max = 640.dp).fillMaxWidth().padding(start = 16.dp, end = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(stringResource(R.string.print_title), Modifier.weight(1f), style = t.headlineMedium)
            IconButton(onClick = onDismiss) { Icon(Icons.Filled.Close, stringResource(R.string.action_close)) }
        }
        Column(Modifier.widthIn(max = 640.dp).fillMaxWidth().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(stringResource(R.string.print_intro), color = c.onSurfaceVariant)
            if (jobs.isNotEmpty()) PosCard(Modifier.fillMaxWidth(), padding = 16.dp) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(stringResource(R.string.print_waiting), Modifier.weight(1f), style = t.titleLarge)
                    SecondaryButton(stringResource(R.string.print_retry), onRetry)
                }
                jobs.forEach { j ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(j.title, style = t.bodyLarge)
                            j.error?.let { Text(stringResource(problemRes(it)), style = t.bodySmall, color = c.error) }
                        }
                        IconButton(onClick = { onRemoveJob(j.id) }) { Icon(Icons.Filled.Close, stringResource(R.string.action_remove) + " " + j.title, tint = c.onSurfaceVariant) }
                    }
                }
            }
            (if (kitchen) PrintRole.entries else listOf(PrintRole.Receipt)).forEach { role ->
                val p = settings.printers[role]
                PosCard(Modifier.fillMaxWidth(), padding = 16.dp, arrangement = Arrangement.spacedBy(8.dp)) {
                    Column {
                        Text(stringResource(role.labelRes()), style = t.titleLarge)
                        Text(stringResource(role.descRes()), style = t.bodyMedium, color = c.onSurfaceVariant)
                    }
                    if (p == null) StatusDot(stringResource(R.string.print_none), c.outline) else StatusDot(p.label, c.accentFill, color = c.onSurface)
                    if (p != null) FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        ChoiceChip(stringResource(R.string.print_paper_80), p.columns == Printer.WIDE, { onColumns(role, Printer.WIDE) })
                        ChoiceChip(stringResource(R.string.print_paper_58), p.columns == Printer.NARROW, { onColumns(role, Printer.NARROW) })
                    }
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (p == null) BusyButton(stringResource(R.string.print_choose), { onChoose(role) })
                        else {
                            SecondaryButton(stringResource(R.string.print_change), { onChoose(role) })
                            SecondaryButton(stringResource(R.string.print_test), { onTest(role) })
                            SecondaryButton(stringResource(R.string.action_remove), { onRemove(role) }, danger = true)
                        }
                    }
                }
            }
            val any = settings.printers.isNotEmpty()
            if (kitchen) PosCard(Modifier.fillMaxWidth(), padding = 16.dp) {
                Text(stringResource(R.string.print_own_title), style = t.titleLarge)
                SwitchRow(stringResource(R.string.print_own_slips), settings.ownSlips || settings.autoSlips, !settings.autoSlips && (settings.ownSlips || any)) { onAuto(false, settings.autoReceipts, it) }
            }
            PosCard(Modifier.fillMaxWidth(), padding = 16.dp) {
                Text(stringResource(R.string.print_auto_title), style = t.titleLarge)
                Text(stringResource(R.string.print_auto_warning), Modifier.padding(vertical = 4.dp), style = t.bodyMedium, color = c.onSurfaceVariant)
                if (kitchen) SwitchRow(stringResource(R.string.print_auto_slips), settings.autoSlips, settings.autoSlips || any) { onAuto(it, settings.autoReceipts, false) }
                SwitchRow(stringResource(R.string.print_auto_receipts), settings.autoReceipts, settings.autoReceipts || PrintRole.Receipt in settings.printers) { onAuto(settings.autoSlips, it, settings.ownSlips) }
                SwitchRow(stringResource(R.string.print_for_others), settings.helps, settings.helps || any, onForOthers)
                Text(stringResource(R.string.print_for_others_desc), style = t.bodyMedium, color = c.onSurfaceVariant)
            }
            if (kitchen && PrintRole.Bar in settings.printers) PosCard(Modifier.fillMaxWidth(), padding = 16.dp) {
                Text(stringResource(R.string.print_bar_categories), style = t.titleLarge)
                Text(stringResource(R.string.print_bar_categories_desc), Modifier.padding(bottom = 10.dp), style = t.bodyMedium, color = c.onSurfaceVariant)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    categories.forEach { k -> ChoiceChip(k.name, k.id in bar, { onBar(if (k.id in bar) bar - k.id else bar + k.id) }) }
                }
            }
        }
    }
}

@Composable
private fun SwitchRow(text: String, on: Boolean, enabled: Boolean, onChange: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth().heightIn(min = 56.dp).toggleable(on, enabled = enabled, role = Role.Switch, onValueChange = onChange), verticalAlignment = Alignment.CenterVertically) {
        Text(text, Modifier.weight(1f).padding(end = 12.dp), style = MaterialTheme.typography.bodyLarge)
        Switch(on, null, enabled = enabled)
    }
}

@Composable
private fun ScanDialog(printing: PrintCenter, onDismiss: () -> Unit, onPick: (FoundPrinter) -> Unit) {
    val context = LocalContext.current
    val found = remember { mutableStateMapOf<String, FoundPrinter>() }
    var problem by remember { mutableStateOf<PrintProblem?>(null) }
    var round by remember { mutableStateOf(0) }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { round++ }
    LaunchedEffect(Unit) { if (!BlePrinterLink.allowed(context)) ask.launch(BlePrinterLink.permissions.toTypedArray()) }
    LaunchedEffect(round) {
        problem = null
        printing.scan().catch { problem = (it as? PrintFailure)?.problem ?: PrintProblem.Broken }.collect { found[it.address] = it }
    }
    AlertDialog(
        onDismissRequest = onDismiss, title = { Text(stringResource(R.string.print_scan_title)) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                val p = problem
                if (p != null) Text(stringResource(p.textRes()), color = MaterialTheme.colorScheme.error)
                else {
                    Text(stringResource(R.string.print_scan_hint))
                    if (Build.VERSION.SDK_INT < 31) Text(stringResource(R.string.print_scan_location), style = MaterialTheme.typography.bodySmall)
                    if (found.isEmpty()) Text(stringResource(R.string.print_scan_none), color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                found.values.sortedByDescending { it.rssi }.forEach { f ->
                    Column(Modifier.fillMaxWidth().heightIn(min = 56.dp).clickable { onPick(f) }.padding(vertical = 8.dp)) {
                        Text(Printer(f.address, f.name).label, style = MaterialTheme.typography.titleMedium)
                        Text(stringResource(if (f.rssi > -65) R.string.print_scan_near else R.string.print_scan_far), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
        },
        confirmButton = {
            if (problem != null) BusyButton(
                stringResource(if (problem == PrintProblem.Permission) R.string.print_allow else R.string.print_retry),
                { if (BlePrinterLink.allowed(context)) round++ else ask.launch(BlePrinterLink.permissions.toTypedArray()) },
            )
        },
        dismissButton = { SecondaryButton(stringResource(R.string.action_cancel), onDismiss, Modifier.heightIn(min = 54.dp)) },
    )
}
