package com.delve.pos.ui.waiter

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.createSavedStateHandle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.delve.pos.R
import com.delve.pos.data.PosRepository
import com.delve.pos.data.TableStatus
import com.delve.pos.domain.Money
import com.delve.pos.domain.OrderStatus
import com.delve.pos.domain.OrderType
import com.delve.pos.domain.Role
import com.delve.pos.ui.common.CollectMessages
import com.delve.pos.ui.common.ConfirmDialog
import com.delve.pos.ui.common.PosCard
import com.delve.pos.ui.common.SecondaryButton
import com.delve.pos.ui.common.StatusDot
import com.delve.pos.ui.common.rememberNowMs
import com.delve.pos.ui.print.labelRes
import com.delve.pos.ui.shift.WaiterShiftScreen

/** Waiter module: floor (tables by zone) <-> order. Back from an order returns to the floor (asks first if unsent lines would be lost). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun WaiterScreen(repo: PosRepository) {
    // One per person: on a shared device nobody must find the unsent lines of the waiter before them.
    val vm = viewModel(key = remember { "waiter-${repo.session.value?.staff?.id}" }) { WaiterViewModel(repo, createSavedStateHandle()) }
    val dest by vm.dest.collectAsStateWithLifecycle()
    val states by repo.tableStates.collectAsStateWithLifecycle(initialValue = emptyList())
    val open by repo.ordersOpen.collectAsStateWithLifecycle(initialValue = emptyList())
    val billing by repo.ordersBilling.collectAsStateWithLifecycle(initialValue = emptyList())
    val now by rememberNowMs()
    val snackbar = remember { SnackbarHostState() }
    val busy by vm.runner.busy.collectAsStateWithLifecycle()
    var pickTable by rememberSaveable { mutableStateOf<String?>(null) }
    var closing by rememberSaveable { mutableStateOf(false) }
    var confirmLeave by rememberSaveable { mutableStateOf(false) }
    CollectMessages(vm.runner, snackbar)

    val d = dest
    fun leave() { if (vm.hasUnsavedCart()) confirmLeave = true else vm.openFloor() }
    BackHandler(enabled = d is WaiterDest.Order) { leave() }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background, contentWindowInsets = WindowInsets(0),
        snackbarHost = { SnackbarHost(snackbar) },
    ) { inner ->
        Column(Modifier.padding(inner)) {
            when (d) {
                WaiterDest.Floor -> if (closing) WaiterShiftScreen(repo, onBack = { closing = false }, onOrder = { o, table -> closing = false; vm.openOrder(o.id, table, o.type) })
                else FloorScreen(
                    onClose = if (repo.session.value?.staff?.role == Role.Waiter) ({ closing = true }) else null,
                    states = states, loose = looseOrders(open, billing), now = now, newTakeawayEnabled = !busy,
                    onTable = { t ->
                        when {
                            t.status == TableStatus.Free -> vm.newOrder(t.table.id, OrderType.DineIn)
                            t.orders.size == 1 -> vm.openOrder(t.orders.single().id, t.table.id, OrderType.DineIn)
                            else -> pickTable = t.table.id
                        }
                    },
                    onOrder = { vm.openOrder(it.id, null, it.type) },
                    onTakeaway = { vm.newOrder(null, OrderType.Takeaway) },
                )
                is WaiterDest.Order -> OrderScreen(repo, vm, d, onBack = ::leave)
            }
        }
    }

    // Several checks on one table: pick one, or add another.
    val picked = pickTable?.let { id -> states.firstOrNull { it.table.id == id } }
    if (pickTable != null && picked == null) pickTable = null
    if (picked != null && d is WaiterDest.Floor) {
        ModalBottomSheet(onDismissRequest = { pickTable = null }, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
            Column(Modifier.padding(horizontal = 16.dp).padding(bottom = 24.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(stringResource(R.string.table_checks_title, picked.table.name), style = MaterialTheme.typography.titleLarge)
                picked.orders.sortedBy { it.createdAt }.forEach { o ->
                    val status = if (o.status == OrderStatus.Billing) TableStatus.Billing else TableStatus.Occupied
                    PosCard(Modifier.fillMaxWidth(), onClick = { pickTable = null; vm.openOrder(o.id, picked.table.id, OrderType.DineIn) }, arrangement = Arrangement.spacedBy(4.dp)) {
                        Text(stringResource(R.string.order_short, o.number.takeIf { it > 0 }?.toString() ?: "-") + " · " + Money.format(o.total), style = MaterialTheme.typography.titleMedium)
                        StatusDot(stringResource(status.labelRes()), status.dot())
                    }
                }
                SecondaryButton(stringResource(R.string.action_another_check), { pickTable = null; vm.newOrder(picked.table.id, OrderType.DineIn) }, Modifier.fillMaxWidth())
            }
        }
    }

    if (confirmLeave) ConfirmDialog(
        title = stringResource(R.string.discard_cart_title), text = stringResource(R.string.discard_cart_text),
        confirmLabel = stringResource(R.string.action_discard), danger = true, onDismiss = { confirmLeave = false },
        onConfirm = { confirmLeave = false; vm.openFloor() },
    )
}
