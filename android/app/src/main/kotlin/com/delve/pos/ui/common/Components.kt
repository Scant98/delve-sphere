package com.delve.pos.ui.common

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.TextAutoSize
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextField
import androidx.compose.material3.TextFieldDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import com.delve.pos.R
import com.delve.pos.domain.ItemStatus
import com.delve.pos.domain.Money
import com.delve.pos.ui.theme.LocalPalette
import com.delve.pos.ui.theme.accentFill

/** Minimum touch target (SPEC section 9). */
val TouchTarget = 48.dp

// ---- buttons ----

/**
 * The one main button: dark teal with a slight gradient. Shows a spinner and ignores taps while [busy] (second line of defence
 * against double submit). [danger]: for what cannot be undone.
 */
@Composable
fun BusyButton(
    text: String, onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true, busy: Boolean = false,
    icon: ImageVector? = null, danger: Boolean = false,
) {
    val c = MaterialTheme.colorScheme
    val fill = if (danger) SolidColor(c.error) else LocalPalette.current.accentBrush
    Button(
        onClick = onClick, enabled = enabled && !busy, shape = MaterialTheme.shapes.small,
        modifier = modifier.heightIn(min = 54.dp).then(if (enabled) Modifier.background(fill, MaterialTheme.shapes.small) else Modifier),
        colors = ButtonDefaults.buttonColors(
            containerColor = Color.Transparent, contentColor = c.onPrimary,
            disabledContainerColor = Color.Transparent, disabledContentColor = if (enabled) c.onPrimary else c.onSurfaceVariant,
        ),
        border = if (enabled) null else BorderStroke(1.dp, c.outlineVariant), // empty, so that it is not taken for a SecondaryButton
        contentPadding = PaddingValues(horizontal = 18.dp, vertical = 8.dp),
    ) {
        if (busy) CircularProgressIndicator(Modifier.padding(end = 10.dp).size(20.dp), strokeWidth = 2.dp, color = c.onPrimary)
        else if (icon != null) Icon(icon, null, Modifier.padding(end = 8.dp).size(20.dp))
        Text(text, style = MaterialTheme.typography.labelLarge, textAlign = TextAlign.Center)
    }
}

/** Every other button: a light fill, no border. [danger]: takes something away. */
@Composable
fun SecondaryButton(
    text: String, onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true, icon: ImageVector? = null, danger: Boolean = false,
) {
    val c = MaterialTheme.colorScheme
    Button(
        onClick = onClick, enabled = enabled, modifier = modifier.heightIn(min = 50.dp), shape = MaterialTheme.shapes.small,
        colors = ButtonDefaults.buttonColors(
            containerColor = c.surfaceContainerHighest, contentColor = if (danger) c.error else c.onSurface,
            disabledContainerColor = c.surfaceContainerHighest.copy(alpha = 0.6f), disabledContentColor = c.onSurfaceVariant.copy(alpha = 0.7f),
        ),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
    ) {
        if (icon != null) Icon(icon, null, Modifier.padding(end = 8.dp).size(20.dp))
        Text(text, style = MaterialTheme.typography.labelLarge, textAlign = TextAlign.Center)
    }
}

/** Big number keys, for a PIN or an amount. [left]: the key beside 0, if there is one. */
@Composable
fun Keypad(onKey: (String) -> Unit, onBackspace: () -> Unit, modifier: Modifier = Modifier, left: String? = null) {
    Column(modifier.widthIn(max = 420.dp).fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        listOf("1", "2", "3", "4", "5", "6", "7", "8", "9", left, "0", "").chunked(3).forEach { row ->
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                row.forEach { key ->
                    if (key == null) Spacer(Modifier.weight(1f))
                    else Surface(
                        onClick = { if (key.isEmpty()) onBackspace() else onKey(key) }, modifier = Modifier.weight(1f).heightIn(min = 56.dp),
                        shape = MaterialTheme.shapes.small, color = MaterialTheme.colorScheme.surfaceContainerHighest,
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            if (key.isEmpty()) Icon(painterResource(R.drawable.ic_backspace), stringResource(R.string.pin_delete), Modifier.size(24.dp))
                            else Text(key, style = MaterialTheme.typography.headlineSmall)
                        }
                    }
                }
            }
        }
    }
}

// ---- fields, chips, tabs ----

/** Text field with a light fill and no border; a ring shows where the typing goes, or that something is wrong. */
@Composable
fun Field(
    value: String, onValueChange: (String) -> Unit, label: String, modifier: Modifier = Modifier, placeholder: String? = null,
    leading: (@Composable () -> Unit)? = null, trailing: (@Composable () -> Unit)? = null, note: String? = null, isError: Boolean = false,
    singleLine: Boolean = true, keyboardOptions: KeyboardOptions = KeyboardOptions.Default, keyboardActions: KeyboardActions = KeyboardActions.Default,
) {
    val c = MaterialTheme.colorScheme
    val interaction = remember { MutableInteractionSource() }
    val focused by interaction.collectIsFocusedAsState()
    val shape = MaterialTheme.shapes.small
    Column(modifier, verticalArrangement = Arrangement.spacedBy(4.dp)) {
        TextField(
            value = value, onValueChange = onValueChange, singleLine = singleLine, isError = isError, shape = shape, interactionSource = interaction,
            label = { Text(label) }, placeholder = placeholder?.let { { Text(it) } }, leadingIcon = leading, trailingIcon = trailing,
            keyboardOptions = keyboardOptions, keyboardActions = keyboardActions,
            modifier = Modifier.fillMaxWidth().then(if (focused || isError) Modifier.border(2.dp, if (isError) c.error else c.primary, shape) else Modifier),
            colors = TextFieldDefaults.colors(
                focusedIndicatorColor = Color.Transparent, unfocusedIndicatorColor = Color.Transparent, errorIndicatorColor = Color.Transparent, disabledIndicatorColor = Color.Transparent,
                errorContainerColor = c.surfaceContainerHighest,
            ),
        )
        if (note != null) Text(note, Modifier.padding(horizontal = 4.dp), style = MaterialTheme.typography.bodySmall, color = if (isError) c.error else c.onSurfaceVariant)
    }
}

/** One of several choices; the chosen one is tinted. */
@Composable
fun ChoiceChip(text: String, selected: Boolean, onClick: () -> Unit, modifier: Modifier = Modifier, side: Dp = 14.dp) {
    val c = MaterialTheme.colorScheme
    Surface(
        selected = selected, onClick = onClick, modifier = modifier.heightIn(min = TouchTarget), shape = MaterialTheme.shapes.small,
        color = if (selected) c.primaryContainer else c.surfaceContainerHighest, contentColor = if (selected) c.onPrimaryContainer else c.onSurface,
    ) {
        Box(Modifier.padding(horizontal = side, vertical = 8.dp), contentAlignment = Alignment.Center) {
            Text(text, style = MaterialTheme.typography.labelLarge, fontWeight = if (selected) FontWeight.SemiBold else null, textAlign = TextAlign.Center)
        }
    }
}

/** Side by side in one strip, all the same width. */
@Composable
fun Tabs(labels: List<String>, selected: Int, onSelect: (Int) -> Unit, modifier: Modifier = Modifier) {
    // Large letters break a label in two: then every tab is as high as that one.
    Row(modifier.fillMaxWidth().height(IntrinsicSize.Min).background(MaterialTheme.colorScheme.surfaceContainerHighest, MaterialTheme.shapes.small).selectableGroup()) {
        labels.forEachIndexed { i, text -> ChoiceChip(text, i == selected, { onSelect(i) }, Modifier.weight(1f).fillMaxHeight(), side = 4.dp) }
    }
}

// ---- cards and what is on them ----

/** White card on a soft shadow; in the dark themes a shadow does not show, so there it has a line. Chosen: tinted. */
@Composable
fun PosCard(
    modifier: Modifier = Modifier, onClick: (() -> Unit)? = null, enabled: Boolean = true, selected: Boolean = false, padding: Dp = 14.dp,
    arrangement: Arrangement.Vertical = Arrangement.Top, content: @Composable ColumnScope.() -> Unit,
) {
    val p = LocalPalette.current
    val shape = MaterialTheme.shapes.medium
    val edge = if (p.dark) Modifier.border(1.dp, p.line, shape) else Modifier.shadow(5.dp, shape, ambientColor = p.nav, spotColor = p.nav)
    Column(
        modifier.then(edge).clip(shape).background(if (selected) p.tint else p.surface)
            .then(if (onClick != null) Modifier.clickable(enabled, role = Role.Button, onClick = onClick) else Modifier).padding(padding),
        verticalArrangement = arrangement,
    ) { CompositionLocalProvider(LocalContentColor provides p.text) { content() } }
}

/** A short word or number on a fill: ready items, quantities, order numbers. */
@Composable
fun Pill(text: String, container: Color, content: Color, modifier: Modifier = Modifier) {
    Surface(modifier = modifier, shape = CircleShape, color = container, contentColor = content) {
        Text(text, Modifier.padding(horizontal = 9.dp, vertical = 2.dp), style = MaterialTheme.typography.labelMedium, maxLines = 1)
    }
}

/** A status is a small dot and its word, never the colour alone. */
@Composable
fun StatusDot(text: String, dot: Color, modifier: Modifier = Modifier, color: Color = MaterialTheme.colorScheme.onSurfaceVariant) {
    Row(modifier, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        Box(Modifier.size(8.dp).background(dot, CircleShape))
        Text(text, style = MaterialTheme.typography.labelMedium, color = color, maxLines = 2, overflow = TextOverflow.Ellipsis)
    }
}

/** Ready waits for the waiter, so it stands out; the others are quiet. */
@Composable
fun ItemStatusLabel(status: ItemStatus, modifier: Modifier = Modifier) {
    val c = MaterialTheme.colorScheme
    when (status) {
        ItemStatus.Ready -> Pill(stringResource(R.string.item_status_ready), c.accentFill, c.onPrimary, modifier)
        ItemStatus.Preparing -> StatusDot(stringResource(R.string.item_status_preparing), c.accentFill, modifier)
        ItemStatus.Draft -> StatusDot(stringResource(R.string.item_status_draft), c.outline, modifier)
        ItemStatus.New -> StatusDot(stringResource(R.string.item_status_new), c.outline, modifier)
        ItemStatus.Served -> StatusDot(stringResource(R.string.item_status_served), c.outline, modifier)
    }
}

/** "Asha Juma" -> "AJ", "Juma" -> "J". */
fun initials(name: String): String =
    name.trim().split(Regex("\\s+")).filter { it.isNotEmpty() }.let { w -> if (w.size > 1) listOf(w.first(), w.last()) else w }
        .joinToString("") { it.take(1).uppercase() }.ifEmpty { "?" }

/** The person's initials in a round badge. [strong]: on the accent, for who is signed in. */
@Composable
fun Initials(name: String, size: Dp, modifier: Modifier = Modifier, strong: Boolean = false) {
    val p = LocalPalette.current
    Box(modifier.size(size).clip(CircleShape).background(if (strong) p.accentBrush else SolidColor(p.tint)).clearAndSetSemantics {}, contentAlignment = Alignment.Center) {
        val style = if (size > 56.dp) MaterialTheme.typography.headlineSmall else MaterialTheme.typography.titleMedium
        Text(initials(name), style = style, color = if (strong) p.onAccent else p.accentHi, maxLines = 1)
    }
}

/** A large amount with a small "TZS" in front. */
@Composable
fun BigAmount(amount: Long, style: TextStyle, modifier: Modifier = Modifier, color: Color = MaterialTheme.colorScheme.onSurface) {
    Text(
        buildAnnotatedString {
            withStyle(SpanStyle(fontSize = 0.55.em, fontWeight = FontWeight.Medium)) { append("TZS ") }
            append(Money.format(amount).removePrefix("TZS "))
        },
        modifier, style = style, color = color, maxLines = 1,
        autoSize = TextAutoSize.StepBased(minFontSize = 14.sp, maxFontSize = style.fontSize), // never cut off, however large
    )
}

/** What it is on the left, how much on the right. */
@Composable
fun AmountRow(label: String, amount: Long, style: TextStyle = MaterialTheme.typography.bodyMedium, color: Color = MaterialTheme.colorScheme.onSurfaceVariant) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(label, Modifier.weight(1f), color = color, style = style)
        Text(Money.format(amount), color = color, style = style)
    }
}

@Composable
fun QtyStepper(qty: Int, onChange: (Int) -> Unit, modifier: Modifier = Modifier) {
    Row(modifier, verticalAlignment = Alignment.CenterVertically) {
        StepButton("−", stringResource(R.string.qty_decrease)) { onChange(qty - 1) }
        Text(qty.toString(), Modifier.widthIn(min = 36.dp), style = MaterialTheme.typography.titleMedium, textAlign = TextAlign.Center)
        StepButton("+", stringResource(R.string.qty_increase)) { onChange(qty + 1) }
    }
}

@Composable
private fun StepButton(sign: String, label: String, onClick: () -> Unit) {
    Surface(onClick, Modifier.size(TouchTarget).semantics { contentDescription = label }, shape = MaterialTheme.shapes.small, color = MaterialTheme.colorScheme.surfaceContainerHighest) {
        Box(contentAlignment = Alignment.Center) { Text(sign, Modifier.clearAndSetSemantics {}, style = MaterialTheme.typography.headlineSmall) }
    }
}

/** Subtotal and discount, only when there is a discount (SPEC section 3). */
@Composable
fun DiscountRows(totals: Totals) {
    if (totals.discount <= 0) return
    AmountRow(stringResource(R.string.subtotal), totals.subtotal)
    AmountRow(totals.discountReason?.let { stringResource(R.string.discount_with_reason, it) } ?: stringResource(R.string.discount), -totals.discount)
}

/** Total / VAT block: prices are VAT-inclusive, so VAT is informational (SPEC section 3). */
@Composable
fun TotalsBlock(totals: Totals, vatRatePercent: Int, modifier: Modifier = Modifier) {
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(2.dp)) {
        DiscountRows(totals)
        if (vatRatePercent > 0) AmountRow(stringResource(R.string.vat_incl, vatRatePercent), totals.vat)
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Text(stringResource(R.string.total), style = MaterialTheme.typography.titleMedium)
            BigAmount(totals.total, MaterialTheme.typography.headlineMedium)
        }
    }
}

// ---- dialogs ----

@Composable
fun ConfirmDialog(title: String, text: String, confirmLabel: String, onConfirm: () -> Unit, onDismiss: () -> Unit, danger: Boolean = false) {
    AlertDialog(
        onDismissRequest = onDismiss, title = { Text(title) }, text = { Text(text, style = MaterialTheme.typography.bodyLarge) },
        confirmButton = { BusyButton(confirmLabel, onConfirm, danger = danger) },
        dismissButton = { SecondaryButton(stringResource(R.string.action_cancel), onDismiss, Modifier.heightIn(min = 54.dp)) },
    )
}

/** Dialog with one text field (item note, void reason, customer name). [required]: confirm stays disabled while blank. */
@Composable
fun TextPromptDialog(
    title: String, label: String, initial: String, confirmLabel: String, required: Boolean,
    onConfirm: (String) -> Unit, onDismiss: () -> Unit, maxLength: Int = 200, danger: Boolean = false,
) {
    var value by rememberSaveable { mutableStateOf(initial) }
    AlertDialog(
        onDismissRequest = onDismiss, title = { Text(title) },
        text = { Field(value, { value = it.take(maxLength) }, label, Modifier.fillMaxWidth(), singleLine = false) },
        confirmButton = { BusyButton(confirmLabel, { onConfirm(value.trim()) }, enabled = !required || value.isNotBlank(), danger = danger) },
        dismissButton = { SecondaryButton(stringResource(R.string.action_cancel), onDismiss, Modifier.heightIn(min = 54.dp)) },
    )
}

@Composable
fun EmptyState(text: String, modifier: Modifier = Modifier) {
    Box(modifier.fillMaxWidth().padding(32.dp), contentAlignment = Alignment.Center) {
        Text(text, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center, style = MaterialTheme.typography.bodyLarge)
    }
}
