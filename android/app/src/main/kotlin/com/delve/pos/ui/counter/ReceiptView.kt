package com.delve.pos.ui.counter

import android.content.Context
import android.content.Intent
import android.content.res.Resources
import android.util.Log
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Share
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalResources
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.delve.pos.BuildConfig
import com.delve.pos.R
import com.delve.pos.domain.Business
import com.delve.pos.domain.Order
import com.delve.pos.domain.PaymentMethod
import com.delve.pos.domain.methodsUsed
import com.delve.pos.ui.common.BusyButton
import com.delve.pos.ui.common.Pill
import com.delve.pos.ui.print.PrintReceiptButton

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
        methods.forEach { m -> Pill(business.methodLabel(m) { stringResource(it) }, c.surfaceContainerHighest, c.onSurface) }
    }
}

fun receiptStrings(business: Business, res: Resources): ReceiptStrings {
    val g = { id: Int -> res.getString(id) }
    return ReceiptStrings(
        receipt = g(R.string.receipt_receipt), bill = g(R.string.receipt_bill), pending = g(R.string.receipt_pending), order = g(R.string.receipt_order),
        table = g(R.string.receipt_table), takeaway = g(R.string.takeaway), counterSale = g(R.string.counter_sale),
        customer = g(R.string.receipt_customer), servedBy = g(R.string.receipt_served_by),
        tin = g(R.string.receipt_tin), vrn = g(R.string.receipt_vrn), tel = g(R.string.receipt_tel), months = g(R.string.receipt_months),
        qty = g(R.string.receipt_qty), item = g(R.string.receipt_item), amount = g(R.string.pay_amount), noteLabel = g(R.string.note_label),
        subtotal = g(R.string.subtotal), discount = g(R.string.discount), total = g(R.string.total).uppercase(), vat = { rate -> res.getString(R.string.receipt_vat, rate) },
        method = { m -> business.methodLabel(m, g) }, reference = { ref -> res.getString(R.string.receipt_ref, ref) },
        change = g(R.string.receipt_change), balance = g(R.string.receipt_balance), paid = g(R.string.receipt_paid), notFiscal = g(R.string.receipt_not_fiscal),
    )
}

/** The receipt of [order] in the device language. Built from local data, so it works offline; the number shows "pending" until the server assigns it. */
@Composable
fun rememberReceipt(business: Business, order: Order, tableName: String?, staffName: String?): ReceiptModel {
    val res = LocalResources.current
    val config = LocalConfiguration.current // new instance on a language change; the Resources object is updated in place
    return remember(business, order, tableName, staffName, config) { ReceiptText.model(business, order, tableName, staffName, receiptStrings(business, res)) }
}

/** The paper on the screen: black on white in every theme (SPEC section 9). The web draws the same in components/receipt-paper.tsx. */
@Composable
fun ReceiptPaper(r: ReceiptModel, modifier: Modifier = Modifier) {
    val plain = MaterialTheme.typography.bodyMedium.copy(color = Color.Black, fontSize = 13.sp, lineHeight = 18.sp, letterSpacing = 0.sp, fontFeatureSettings = "tnum")
    val bold = plain.copy(fontWeight = FontWeight.SemiBold)
    val large = bold.copy(fontSize = 20.sp, lineHeight = 26.sp)
    val small = plain.copy(fontSize = 11.sp, lineHeight = 15.sp)
    val qtyWidth = with(LocalDensity.current) { 44.sp.toDp() }
    val line = Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}

    @Composable fun Centered(text: String, style: TextStyle) = Text(text, Modifier.fillMaxWidth(), style = style, textAlign = TextAlign.Center)
    @Composable fun Rule() = HorizontalDivider(Modifier.padding(vertical = 10.dp), color = Color.Black)
    @Composable fun Sides(left: String?, right: String?, style: TextStyle) = Row(line, horizontalArrangement = Arrangement.SpaceBetween) {
        left?.let { Text(it, Modifier.weight(1f, fill = false).padding(end = 12.dp), style = style) }
        right?.let { Text(it, style = style) }
    }
    @Composable fun Amount(row: ReceiptRow, style: TextStyle) = Row(line, horizontalArrangement = Arrangement.SpaceBetween) {
        Text(listOfNotNull(row.label, row.detail?.let { "($it)" }).joinToString(" "), Modifier.weight(1f).padding(end = 12.dp), style = style)
        Text(row.amount, style = style, softWrap = false)
    }
    @Composable fun Item(i: ReceiptItem, style: TextStyle) = Row(line) {
        Text(i.qty, Modifier.width(qtyWidth), style = style, softWrap = false)
        Column(Modifier.weight(1f).padding(end = 12.dp)) {
            Text(i.name, style = style)
            listOfNotNull(i.unit, i.note).forEach { Text(it, style = small) }
        }
        Text(i.amount, style = style, softWrap = false)
    }

    Column(
        modifier.widthIn(max = 380.dp).fillMaxWidth().background(Color.White, MaterialTheme.shapes.small)
            .border(1.dp, MaterialTheme.colorScheme.outlineVariant, MaterialTheme.shapes.small).padding(horizontal = 20.dp, vertical = 22.dp),
    ) {
        Centered(r.name, large)
        Spacer(Modifier.height(4.dp))
        r.about.forEach { Centered(it, plain) }
        if (r.ids.isNotEmpty()) Centered(r.ids.joinToString("   "), plain)
        Rule()
        Sides(r.title, r.order, bold.copy(fontSize = 14.sp, lineHeight = 20.sp))
        Sides(r.place, r.date, plain)
        r.people.forEach { Text(it, style = plain) }
        Rule()
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Item(r.head, small)
            r.items.forEach { Item(it, plain) }
        }
        Rule()
        r.sums.forEach { Amount(it, plain) }
        Amount(r.total, large)
        r.vat?.let { Amount(it, plain) }
        Rule()
        if (r.payments.isNotEmpty() || r.due != null) {
            r.payments.forEach { Amount(it, plain) }
            r.due?.let { Amount(it, large) }
            Rule()
        }
        r.paid?.let { Centered(it, bold.copy(fontSize = 15.sp, lineHeight = 22.sp)) }
        if (r.footer.isNotEmpty()) Centered(r.footer.joinToString("\n"), plain)
        Centered(r.notice, small)
    }
}

/** Print (when this device prints) and Share (Android share sheet), and the receipt as the guest gets it. */
@Composable
fun ReceiptCard(business: Business, order: Order, tableName: String?, staffName: String?, modifier: Modifier = Modifier) {
    val ctx = LocalContext.current
    val res = LocalResources.current
    val receipt = rememberReceipt(business, order, tableName, staffName)
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        MethodChips(business, order)
        PrintReceiptButton(business, order, tableName, staffName)
        BusyButton(
            stringResource(R.string.action_share_receipt), { shareText(ctx, ReceiptText.text(receipt), res.getString(R.string.receipt_share_subject, business.name)) },
            Modifier.fillMaxWidth(), icon = Icons.Filled.Share,
        )
        ReceiptPaper(receipt, Modifier.align(Alignment.CenterHorizontally))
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
