package com.delve.pos.ui.counter

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.delve.pos.R
import com.delve.pos.domain.Category
import com.delve.pos.domain.Product
import com.delve.pos.ui.common.BusyButton
import com.delve.pos.ui.common.CustomItemDialog
import com.delve.pos.ui.common.ProductPicker

/** The cashier's add at the end: each tap adds one product to the order and sends it to the kitchen at once (drinks are served). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AddItemSheet(categories: List<Category>, products: List<Product>, onAdd: (Product) -> Unit, onCustom: (String, Long) -> Unit, onDone: () -> Unit) {
    var typing by rememberSaveable { mutableStateOf(false) }
    if (typing) CustomItemDialog(onSave = { n, p -> typing = false; onCustom(n, p) }, onDismiss = { typing = false })
    ModalBottomSheet(onDismissRequest = onDone, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true), sheetMaxWidth = 640.dp) {
        Column(Modifier.fillMaxWidth().fillMaxHeight(0.85f).padding(bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(stringResource(R.string.add_items_title), Modifier.padding(horizontal = 16.dp), style = MaterialTheme.typography.headlineSmall)
            Text(stringResource(R.string.add_items_hint), Modifier.padding(horizontal = 16.dp), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            ProductPicker(
                categories = categories, products = products.filter { it.available }, qtyOf = emptyMap(), showPrepHint = false,
                onAdd = onAdd, modifier = Modifier.weight(1f), onCustom = { typing = true },
            )
            BusyButton(stringResource(R.string.add_items_done), onDone, Modifier.padding(horizontal = 16.dp).fillMaxWidth())
        }
    }
}
