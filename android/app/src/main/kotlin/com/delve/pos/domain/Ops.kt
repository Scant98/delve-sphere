package com.delve.pos.domain

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/**
 * A line as submitted by the UI: the repository adds the item id and snapshots name/price. productId null = a line typed at the till,
 * priced by [customName] and [customPrice].
 */
data class NewItem(
    val productId: String?, val qty: Int = 1, val note: String? = null, val customName: String? = null, val customPrice: Long? = null,
)

/** An item to add, with the snapshot (name, price) used for the optimistic local order. */
@Serializable
data class OpItem(
    val id: String, val productId: String?, val name: String, val unitPrice: Long,
    val qty: Int, val note: String? = null,
)

/**
 * One user command, recorded in the outbox. It serves two purposes, both pure:
 *  - [request]: the HTTP call that is replayed against the server (client UUIDs make it idempotent);
 *  - [Optimistic.apply]: its effect on local state, which is re-applied on top of every server update
 *    until the outbox row is acknowledged ("rebase"), so unsynced work never disappears from the screen.
 */
@Serializable
sealed interface Op {
    val orderId: String

    @Serializable @SerialName("create")
    data class CreateOrder(
        override val orderId: String, val orderType: OrderType, val tableId: String?, val customerName: String?,
        val note: String?, val staffId: String, val createdAt: Long, val items: List<OpItem>,
    ) : Op

    @Serializable @SerialName("add")
    data class AddItems(override val orderId: String, val items: List<OpItem>, val send: SendNow? = null) : Op

    @Serializable @SerialName("update")
    data class UpdateItem(
        override val orderId: String, val itemId: String,
        val qty: Int? = null, val note: String? = null, val voided: Boolean? = null,
    ) : Op

    /** [skipKitchenProductIds]: products with needsPrep=false, captured at command time (they go straight to served). */
    @Serializable @SerialName("send")
    data class Send(override val orderId: String, val at: Long, val skipKitchenProductIds: Set<String>) : Op

    @Serializable @SerialName("bill")
    data class Bill(override val orderId: String) : Op

    @Serializable @SerialName("pay")
    data class Pay(
        override val orderId: String, val paymentId: String, val method: PaymentMethod, val amount: Long,
        val reference: String?, val staffId: String, val at: Long, val skipKitchenProductIds: Set<String>,
    ) : Op

    @Serializable @SerialName("void")
    data class VoidOrder(override val orderId: String, val reason: String?, val at: Long) : Op

    /** Replaces the order-level discount (SPEC section 3); `amount = 0` clears it. Only before the first payment. */
    @Serializable @SerialName("discount")
    data class SetDiscount(override val orderId: String, val amount: Long, val reason: String? = null) : Op

    @Serializable @SerialName("status")
    data class SetItemStatus(override val orderId: String, val itemId: String, val status: ItemStatus) : Op
}

/** The HTTP request replayed by the outbox flusher. [conflictMeansDone]: see OutboxFlusher (409 on a retry). */
data class OpRequest(val method: String, val path: String, val body: String, val conflictMeansDone: Boolean)

fun Op.request(): OpRequest {
    fun itemsJson(list: List<OpItem>) = JsonArray(list.map {
        buildJsonObject {
            put("id", it.id)
            // A typed line goes as custom {name, price}; a catalogue line as productId.
            if (it.productId != null) put("productId", it.productId)
            else put("custom", buildJsonObject { put("name", it.name); put("price", it.unitPrice) })
            put("qty", it.qty)
            it.note?.let { n -> put("note", n) }
        }
    })
    return when (this) {
        is Op.CreateOrder -> OpRequest("POST", "/orders", buildJsonObject {
            put("id", orderId); put("type", orderType.wire)
            tableId?.let { put("tableId", it) }; customerName?.let { put("customerName", it) }; note?.let { put("note", it) }
            put("items", itemsJson(items))
        }.toString(), false)
        is Op.AddItems -> OpRequest("POST", "/orders/$orderId/items", buildJsonObject { put("items", itemsJson(items)); if (send != null) put("send", true) }.toString(), false)
        is Op.UpdateItem -> OpRequest("PATCH", "/orders/$orderId/items/$itemId", buildJsonObject {
            qty?.let { put("qty", it) }; note?.let { put("note", it) }; voided?.let { put("voided", it) }
        }.toString(), false)
        is Op.Send -> OpRequest("POST", "/orders/$orderId/send", "{}", true)
        is Op.Bill -> OpRequest("POST", "/orders/$orderId/bill", "{}", true)
        is Op.Pay -> OpRequest("POST", "/orders/$orderId/payments", buildJsonObject {
            put("id", paymentId); put("method", method.id); put("amount", amount); reference?.let { put("reference", it) }
        }.toString(), false)
        is Op.VoidOrder -> OpRequest("POST", "/orders/$orderId/void", buildJsonObject { reason?.let { put("reason", it) } }.toString(), true)
        // Replacing the discount is idempotent by itself, so a retry simply re-sends; a 409 (has_payments / order_closed) is a real rejection.
        is Op.SetDiscount -> OpRequest("POST", "/orders/$orderId/discount", buildJsonObject { put("amount", amount); reason?.let { put("reason", it) } }.toString(), false)
        is Op.SetItemStatus -> OpRequest("POST", "/orders/$orderId/items/$itemId/status", buildJsonObject { put("status", status.wire) }.toString(), true)
    }
}

/**
 * Optimistic local effect of an [Op] on an order. Pure and idempotent (applying an op to a state that already
 * contains its effect is a no-op), because it is re-applied on top of server state until the server acknowledges it.
 * Returns null only for a non-create op whose order is unknown.
 */
object Optimistic {
    fun apply(order: Order?, op: Op, vatRatePercent: Int): Order? {
        if (op is Op.CreateOrder) {
            return order ?: Order(
                id = op.orderId, type = op.orderType, tableId = op.tableId, staffId = op.staffId,
                customerName = op.customerName, note = op.note,
                items = op.items.map { it.toDraft() }, createdAt = op.createdAt, updatedAt = op.createdAt,
            ).withTotals(vatRatePercent)
        }
        val o = order ?: return null
        return when (op) {
            is Op.CreateOrder -> o
            is Op.AddItems -> {
                if (o.status.isClosed) return o
                val send = op.send
                val fresh = op.items.filter { n -> o.items.none { it.id == n.id } }.map { it.toDraft() }
                if (fresh.isEmpty()) return o
                // With send, only these new lines go to the kitchen now; the rest of the order stays as it was.
                val added = if (send == null) fresh else fresh.map {
                    it.copy(status = if (it.productId != null && it.productId in send.skipKitchen) ItemStatus.Served else ItemStatus.New, sentAt = send.at)
                }
                o.copy(items = o.items + added, status = OrderStatus.Open).withTotals(vatRatePercent)
            }
            is Op.UpdateItem -> o.copy(items = o.items.map {
                if (it.id != op.itemId || it.status == ItemStatus.Served) it
                else it.copy(qty = op.qty?.coerceAtLeast(1) ?: it.qty, note = op.note ?: it.note, voided = op.voided ?: it.voided)
            }).withTotals(vatRatePercent)
            is Op.Send -> if (o.status.isClosed) o else o.sendDrafts(op.at, op.skipKitchenProductIds)
            is Op.Bill -> if (o.status == OrderStatus.Open) o.copy(status = OrderStatus.Billing) else o
            is Op.Pay -> {
                if (o.status.isClosed || o.payments.any { it.id == op.paymentId }) return o
                val sent = o.sendDrafts(op.at, op.skipKitchenProductIds)
                val withPayment = sent.copy(
                    payments = sent.payments + Payment(op.paymentId, op.method, op.amount, op.reference, op.staffId, op.at),
                ).withTotals(vatRatePercent)
                if (withPayment.total > 0 && withPayment.paid >= withPayment.total) {
                    withPayment.copy(status = OrderStatus.Paid, closedAt = op.at)
                } else withPayment
            }
            is Op.VoidOrder ->
                if (o.status.isClosed || o.payments.isNotEmpty()) o
                else o.copy(status = OrderStatus.Void, voidReason = op.reason, closedAt = op.at)
            is Op.SetDiscount ->
                if (o.status.isClosed || o.payments.isNotEmpty()) o
                else o.copy(discount = op.amount, discountReason = op.reason?.takeIf { op.amount > 0 }).withTotals(vatRatePercent)
            is Op.SetItemStatus -> o.copy(items = o.items.map {
                if (it.id == op.itemId && !it.voided && op.status.isForwardOf(it.status)) it.copy(status = op.status) else it
            })
        }
    }

    private fun OpItem.toDraft() = OrderItem(id = id, productId = productId, name = name, unitPrice = unitPrice, qty = qty, note = note)

    private fun Order.sendDrafts(at: Long, skipKitchen: Set<String>): Order = copy(items = items.map {
        if (it.status == ItemStatus.Draft && !it.voided) {
            it.copy(status = if (it.productId != null && it.productId in skipKitchen) ItemStatus.Served else ItemStatus.New, sentAt = at)
        } else it
    })
}

/** Sent with an add: these new lines go to the kitchen in the same step (the cashier's drink at the end). */
@Serializable
data class SendNow(val at: Long, val skipKitchen: Set<String>)
