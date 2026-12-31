package com.delve.pos.ui.counter

import android.content.Context
import android.content.Intent
import android.content.res.Resources
import android.util.Log
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Share
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalResources
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.delve.pos.BuildConfig
import com.delve.pos.R
import com.delve.pos.domain.Business
import com.delve.pos.domain.Order
import com.delve.pos.domain.PaymentMethod
import com.delve.pos.domain.methodsUsed
import com.delve.pos.ui.common.Pill
import com.delve.pos.ui.print.PrintReceiptButton
import com.delve.pos.ui.theme.accentButtonColors

/** What the business calls [m]. A standard method it has not renamed follows the device language ([text] reads the resource). */
inline fun Business.methodLabel(m: PaymentMethod, text: (Int) -> String): String = nameOf(m) ?: m.labelRes()?.let { text(it) } ?: m.id

fun PaymentMethod.labelRes(): Int? = when (this) {
    PaymentMethod.Cash -> R.string.method_cash; PaymentMethod.MPesa -> R.string.method_mpesa; PaymentMethod.TigoPesa -> R.string.method_tigopesa
    PaymentMethod.AirtelMoney -> R.string.method_airtelmoney; PaymentMethod.HaloPesa -> R.string.method_halopesa; PaymentMethod.Card -> R.string.method_card
    else -> null
}

/** Mode(s) of payment of [order] as compact chips ("Paid by" + one chip per method; several on split payments). Nothing when unpaid. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun MethodChips(business: Business, order: Order, modifier: Modifier = Modifier, showLabel: Boolean = true) {
    val methods = order.methodsUsed
    if (methods.isEmpty()) return
    val c = MaterialTheme.colorScheme
    val paidBy = stringResource(R.string.paid_by)
    val spoken = "$paidBy ${methods.map { m -> business.methodLabel(m) { stringResource(it) } }.joinToString(", ")}"
    FlowRow(
        modifier.clearAndSetSemantics { contentDescription = spoken },
        horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(4.dp), itemVerticalAlignment = Alignment.CenterVertically,
    ) {
        if (showLabel) Text(paidBy, style = MaterialTheme.typography.labelMedium, color = c.onSurfaceVariant)
        methods.forEach { m -> Pill(business.methodLabel(m) { stringResource(it) }, c.surfaceContainerHighest, c.onSurface, outlined = false) }
    }
}

fun receiptStrings(business: Business, res: Resources): ReceiptStrings {
    val g = { id: Int -> res.getString(id) }
    return ReceiptStrings(
        receipt = g(R.string.receipt_receipt), pending = g(R.string.receipt_pending), order = g(R.string.receipt_order),
        table = g(R.string.receipt_table), takeaway = g(R.string.takeaway), counterSale = g(R.string.counter_sale),
        customer = g(R.string.receipt_customer), servedBy = g(R.string.receipt_served_by), tin = g(R.string.receipt_tin),
        vrn = g(R.string.receipt_vrn), tel = g(R.string.receipt_tel), total = g(R.string.total).uppercase(),
        vat = { rate -> res.getString(R.string.vat_incl, rate) }, paid = g(R.string.receipt_paid), change = g(R.string.receipt_change),
        balance = g(R.string.receipt_balance), noteLabel = g(R.string.note_label), notFiscal = g(R.string.receipt_not_fiscal),
        method = { m -> business.methodLabel(m, g) },
        subtotal = g(R.string.subtotal), discount = g(R.string.discount),
    )
}

/** Receipt text of [order] in the device language. Built from local data, so it works offline; the number shows "pending" until the server assigns it. */
@Composable
fun rememberReceiptText(business: Business, order: Order, tableName: String?, staffName: String?): String {
    val res = LocalResources.current
    val config = LocalConfiguration.current // new instance on a language change; the Resources object is updated in place
    return remember(business, order, tableName, staffName, config) {
        ReceiptText.build(
            business, order, tableName, staffName,
            receiptStrings(business, res),
        )
    }
}

/** Receipt number, the text preview exactly as it will be shared, and the Share button (Android share sheet); Print when this device has a receipt printer. */
@Composable
fun ReceiptCard(business: Business, order: Order, tableName: String?, staffName: String?, modifier: Modifier = Modifier) {
    val ctx = LocalContext.current
    val res = LocalResources.current
    val text = rememberReceiptText(business, order, tableName, staffName)
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(
            stringResource(R.string.receipt_no_label, ReceiptText.receiptNumber(order.receiptNo) ?: stringResource(R.string.receipt_pending)),
            style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.primary,
        )
        MethodChips(business, order)
        // Paper: black on white in every theme (SPEC section 9).
        Card(
            Modifier.fillMaxWidth(), colors = CardDefaults.cardColors(containerColor = Color.White, contentColor = Color.Black), shape = MaterialTheme.shapes.medium,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
        ) {
            Text(
                text, Modifier.padding(14.dp).horizontalScroll(rememberScrollState()),
                fontFamily = FontFamily.Monospace, fontSize = 12.sp, lineHeight = 16.sp, softWrap = false,
            )
        }
        PrintReceiptButton(business, order, tableName, staffName)
        Button(
            onClick = { shareText(ctx, text, res.getString(R.string.receipt_share_subject, business.name)) },
            modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp), colors = accentButtonColors(), shape = MaterialTheme.shapes.medium,
        ) {
            Icon(Icons.Filled.Share, null, Modifier.size(20.dp))
            Text(stringResource(R.string.action_share_receipt), Modifier.padding(start = 8.dp), style = MaterialTheme.typography.titleMedium)
        }
    }
}

fun shareText(context: Context, text: String, subject: String) {
    if (BuildConfig.DEBUG) Log.i("DELVE_RECEIPT", "\n$text") // debug builds only: lets a developer verify the exact share text
    val send = Intent(Intent.ACTION_SEND).apply {
        type = "text/plain"
        putExtra(Intent.EXTRA_TEXT, text)
        putExtra(Intent.EXTRA_SUBJECT, subject)
    }
    val chooser = Intent.createChooser(send, subject).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    runCatching { context.startActivity(chooser) }.onFailure { Log.w("Receipt", "no app can share text", it) }
}
