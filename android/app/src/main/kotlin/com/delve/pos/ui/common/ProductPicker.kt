package com.delve.pos.ui.common

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.delve.pos.R
import com.delve.pos.domain.Category
import com.delve.pos.domain.Money
import com.delve.pos.domain.Product
import com.delve.pos.ui.theme.accentFill

/** Which products match the category chip and the search text (case-insensitive). */
fun filterProducts(products: List<Product>, categoryId: String?, query: String): List<Product> {
    val q = query.trim().lowercase()
    return products.filter { (categoryId == null || it.categoryId == categoryId) && (q.isEmpty() || it.name.lowercase().contains(q)) }
}

/** Search + category chips + product grid. Unavailable products are shown but disabled; [qtyOf] drives the quantity badge. */
@Composable
fun ProductPicker(
    categories: List<Category>, products: List<Product>, qtyOf: Map<String, Int>, showPrepHint: Boolean,
    onAdd: (Product) -> Unit, modifier: Modifier = Modifier, onCustom: (() -> Unit)? = null,
) {
    var categoryId by rememberSaveable { mutableStateOf<String?>(null) }
    var query by rememberSaveable { mutableStateOf("") }
    val shown = remember(products, categoryId, query) { filterProducts(products, categoryId, query) }

    Column(modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (onCustom != null) androidx.compose.material3.OutlinedButton(
            onClick = onCustom, modifier = Modifier.fillMaxWidth().heightIn(min = TouchTarget), shape = MaterialTheme.shapes.medium,
        ) { Text(stringResource(R.string.action_custom_item)) }
        OutlinedTextField(
            value = query, onValueChange = { query = it }, singleLine = true,
            placeholder = { Text(stringResource(R.string.search_products)) },
            leadingIcon = { Icon(Icons.Filled.Search, null) },
            trailingIcon = { if (query.isNotEmpty()) IconButton(onClick = { query = "" }) { Icon(Icons.Filled.Close, stringResource(R.string.action_clear)) } },
            modifier = Modifier.fillMaxWidth(), shape = MaterialTheme.shapes.medium,
        )
        LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp), contentPadding = PaddingValues(horizontal = 2.dp)) {
            item { FilterChip(selected = categoryId == null, onClick = { categoryId = null }, label = { Text(stringResource(R.string.category_all)) }, modifier = Modifier.heightIn(min = TouchTarget)) }
            items(categories, key = { it.id }) { c ->
                FilterChip(selected = categoryId == c.id, onClick = { categoryId = c.id }, label = { Text(c.name) }, modifier = Modifier.heightIn(min = TouchTarget))
            }
        }
        if (products.isEmpty()) EmptyState(stringResource(R.string.menu_empty))
        else if (shown.isEmpty()) EmptyState(stringResource(R.string.products_none_found))
        else LazyVerticalGrid(
            columns = GridCells.Adaptive(140.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp),
            contentPadding = PaddingValues(bottom = 8.dp), modifier = Modifier.fillMaxWidth().weight(1f),
        ) {
            items(shown, key = { it.id }) { p -> ProductCard(p, qtyOf[p.id] ?: 0, showPrepHint, onAdd) }
        }
    }
}

@Composable
private fun ProductCard(p: Product, qty: Int, showPrepHint: Boolean, onAdd: (Product) -> Unit) {
    val c = MaterialTheme.colorScheme
    Card(
        modifier = Modifier.fillMaxWidth().heightIn(min = 92.dp).alpha(if (p.available) 1f else 0.45f)
            .then(if (p.available) Modifier.clickable { onAdd(p) } else Modifier),
        shape = MaterialTheme.shapes.medium,
        colors = CardDefaults.cardColors(containerColor = if (qty > 0) c.primaryContainer else c.surfaceContainer),
    ) {
        Column(Modifier.padding(12.dp).fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.Top) {
                Text(p.name, Modifier.weight(1f), style = MaterialTheme.typography.titleMedium, maxLines = 2)
                if (qty > 0) Pill(qty.toString(), c.accentFill, c.onPrimary, Modifier.padding(start = 6.dp))
            }
            Text(Money.format(p.price), style = MaterialTheme.typography.bodyLarge, color = c.primary)
            when {
                !p.available -> Text(stringResource(R.string.product_unavailable), style = MaterialTheme.typography.labelMedium, color = c.error)
                showPrepHint && p.needsPrep -> Text(stringResource(R.string.product_needs_prep), style = MaterialTheme.typography.labelMedium, color = c.onSurfaceVariant)
                else -> Box {}
            }
        }
    }
}
