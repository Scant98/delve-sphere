package com.delve.pos.ui.counter

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.delve.pos.R
import com.delve.pos.domain.Category
import com.delve.pos.domain.Product
import com.delve.pos.ui.common.ProductPicker

/** The cashier's add at the end: each tap adds one product to the order and sends it to the kitchen at once (drinks are served). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AddItemSheet(categories: List<Category>, products: List<Product>, onAdd: (Product) -> Unit, onDone: () -> Unit) {
    ModalBottomSheet(onDismissRequest = onDone, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true), sheetMaxWidth = 640.dp) {
        Column(Modifier.fillMaxWidth().fillMaxHeight(0.85f).padding(horizontal = 16.dp).padding(bottom = 16.dp), verticalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(10.dp)) {
            Text(stringResource(R.string.add_items_title), style = MaterialTheme.typography.titleLarge)
            Text(stringResource(R.string.add_items_hint), style = MaterialTheme.typography.bodyMedium)
            ProductPicker(
                categories = categories, products = products.filter { it.available }, qtyOf = emptyMap(), showPrepHint = false,
                onAdd = onAdd, modifier = Modifier.weight(1f),
            )
            OutlinedButton(onClick = onDone, modifier = Modifier.fillMaxWidth()) { Text(stringResource(R.string.add_items_done)) }
        }
    }
}
