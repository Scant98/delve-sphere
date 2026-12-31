package com.delve.pos.data

import com.delve.pos.data.sync.LocalStore
import com.delve.pos.data.sync.OutboxEntry
import com.delve.pos.data.sync.enabledMethods
import com.delve.pos.data.sync.product
import com.delve.pos.data.sync.skipKitchenProductIds
import com.delve.pos.data.sync.vatRate
import com.delve.pos.domain.ItemStatus
import com.delve.pos.domain.NewItem
import com.delve.pos.domain.SendNow
import com.delve.pos.domain.Op
import com.delve.pos.domain.OpItem
import com.delve.pos.domain.Optimistic
import com.delve.pos.domain.Order
import com.delve.pos.domain.OrderType
import com.delve.pos.domain.PaymentMethod
import com.delve.pos.domain.PosJson
import com.delve.pos.domain.Role
import com.delve.pos.domain.Session
import com.delve.pos.domain.balance
import com.delve.pos.domain.draftItems
import com.delve.pos.domain.request

/** A command that cannot be applied (validated locally, same rules the server enforces). [code] mirrors SPEC error codes. */
class CommandRejected(val code: String, message: String = code) : Exception(message)

/**
 * Every user mutation: validate -> apply optimistically -> enqueue in the outbox, in ONE database transaction
 * (a crash can neither lose the command nor apply it twice). IDs are client-generated UUIDs, so replays are idempotent.
 */
class OrderCommands(
    private val store: LocalStore,
    private val session: () -> Session?,
    private val now: () -> Long,
    private val newId: () -> String,
    private val onEnqueued: () -> Unit,
) {
    suspend fun createOrder(
        type: OrderType, tableId: String?, customerName: String?, note: String?, items: List<NewItem>,
    ): Order {
        val s = requireSession()
        if (type == OrderType.DineIn && tableId == null) throw CommandRejected("invalid", "dine_in order needs a table")
        return store.tx {
            val op = Op.CreateOrder(newId(), type, tableId, customerName?.ifBlank { null }, note?.ifBlank { null }, s.staff.id, now(), resolve(items))
            val order = Optimistic.apply(null, op, store.vatRate())!!
            store.putOrder(order, 0)
            enqueue(op)
            order
        }.also { onEnqueued() }
    }

    suspend fun addItems(orderId: String, items: List<NewItem>) = mutate(orderId) { order ->
        requireSession()
        if (order.status.isClosed) throw CommandRejected("order_closed")
        Op.AddItems(orderId, resolve(items))
    }

    suspend fun updateItem(orderId: String, itemId: String, qty: Int? = null, note: String? = null, voided: Boolean? = null) =
        mutate(orderId) { order ->
            val s = requireSession()
            if (order.status.isClosed) throw CommandRejected("order_closed")
            val item = order.items.firstOrNull { it.id == itemId } ?: throw CommandRejected("not_found", "item")
            if (qty != null && qty < 1) throw CommandRejected("invalid", "qty must be >= 1")
            if (item.status == ItemStatus.Served) throw CommandRejected("forbidden", "item already served")
            if (item.status != ItemStatus.Draft && !s.staff.role.isManagerOrOwner) throw CommandRejected("forbidden", "only drafts can be changed")
            Op.UpdateItem(orderId, itemId, qty, note, voided)
        }

    suspend fun voidItem(orderId: String, itemId: String) = updateItem(orderId, itemId, voided = true)

    /** The cashier's add at the end: one new line, sent to the kitchen in the same step. Never merges with an earlier line. */
    suspend fun addItemAndSend(orderId: String, productId: String) = mutate(orderId) { order ->
        requireSession()
        if (order.status.isClosed) throw CommandRejected("order_closed")
        Op.AddItems(orderId, resolve(listOf(NewItem(productId))), SendNow(now(), store.skipKitchenProductIds()))
    }

    suspend fun sendToKitchen(orderId: String) = mutate(orderId) { order ->
        requireSession()
        if (order.status.isClosed) throw CommandRejected("order_closed")
        if (order.draftItems.isEmpty()) throw CommandRejected("nothing_to_send")
        Op.Send(orderId, now(), store.skipKitchenProductIds())
    }

    suspend fun requestBill(orderId: String) = mutate(orderId) { order ->
        requireSession()
        if (order.status.isClosed) throw CommandRejected("order_closed")
        Op.Bill(orderId)
    }

    suspend fun pay(orderId: String, method: PaymentMethod, amount: Long, reference: String? = null) = mutate(orderId) { order ->
        val s = requireSession()
        if (!s.staff.role.canPay) throw CommandRejected("forbidden")
        if (order.status.isClosed) throw CommandRejected("order_closed")
        if (order.total <= 0) throw CommandRejected("empty_order")
        if (amount <= 0) throw CommandRejected("invalid", "amount must be > 0")
        if (!method.isCash && amount > order.balance) throw CommandRejected("overpay")
        if (method !in store.enabledMethods()) throw CommandRejected("method_disabled")
        Op.Pay(orderId, newId(), method, amount, reference?.ifBlank { null }, s.staff.id, now(), store.skipKitchenProductIds())
    }

    /** Order-level discount (SPEC section 3): cashier/manager/owner, open/billing orders, before any payment, 0..subtotal. `0` clears it. */
    suspend fun setDiscount(orderId: String, amount: Long, reason: String? = null) = mutate(orderId) { order ->
        val s = requireSession()
        if (!s.staff.role.canPay) throw CommandRejected("forbidden")
        if (order.status.isClosed) throw CommandRejected("order_closed")
        if (order.payments.isNotEmpty()) throw CommandRejected("has_payments")
        if (amount < 0 || amount > order.subtotal) throw CommandRejected("invalid", "discount must be between 0 and the subtotal")
        Op.SetDiscount(orderId, amount, reason?.trim()?.ifBlank { null }?.take(MAX_DISCOUNT_REASON)?.takeIf { amount > 0 })
    }

    suspend fun voidOrder(orderId: String, reason: String? = null) = mutate(orderId) { order ->
        val s = requireSession()
        if (!s.staff.role.isManagerOrOwner) throw CommandRejected("forbidden")
        if (order.status.isClosed) throw CommandRejected("order_closed")
        if (order.payments.isNotEmpty()) throw CommandRejected("has_payments")
        Op.VoidOrder(orderId, reason?.ifBlank { null }, now())
    }

    suspend fun setItemStatus(orderId: String, itemId: String, status: ItemStatus) = mutate(orderId) { order ->
        val role = requireSession().staff.role
        val item = order.items.firstOrNull { it.id == itemId } ?: throw CommandRejected("not_found", "item")
        val allowed = when (status) {
            ItemStatus.Preparing, ItemStatus.Ready -> role == Role.Kitchen || role.isManagerOrOwner
            ItemStatus.Served -> role != Role.Kitchen
            else -> false
        }
        if (!allowed) throw CommandRejected("forbidden")
        if (!status.isForwardOf(item.status) || item.status == ItemStatus.Draft) throw CommandRejected("invalid", "status can only move forward")
        Op.SetItemStatus(orderId, itemId, status)
    }

    /** Loads the order, builds the op (validating), applies it optimistically and enqueues it - atomically. */
    private suspend fun mutate(orderId: String, build: suspend (Order) -> Op) {
        store.tx {
            val order = store.getOrder(orderId)?.order ?: throw CommandRejected("not_found", "order")
            val op = build(order)
            store.putOrder(Optimistic.apply(order, op, store.vatRate()) ?: order, store.getOrder(orderId)!!.serverUpdatedAt)
            enqueue(op)
        }
        onEnqueued()
    }

    private suspend fun enqueue(op: Op) {
        requireSession()
        val r = op.request()
        store.enqueue(
            OutboxEntry(
                method = r.method, path = r.path, body = r.body, createdAt = now(), orderId = op.orderId,
                op = PosJson.encodeToString(Op.serializer(), op), conflictMeansDone = r.conflictMeansDone,
            ),
        )
    }

    private suspend fun resolve(items: List<NewItem>): List<OpItem> = items.map {
        if (it.qty < 1) throw CommandRejected("invalid", "qty must be >= 1")
        if (it.productId == null) {
            // A line typed at the till: the server checks the name and the price again.
            val name = it.customName?.trim().orEmpty()
            val price = it.customPrice ?: 0L
            if (name.isEmpty() || name.length > 60 || price < 1L || price > 1_000_000_000L) throw CommandRejected("invalid", "custom line")
            return@map OpItem(newId(), null, name, price, it.qty, it.note?.ifBlank { null })
        }
        val p = store.product(it.productId) ?: throw CommandRejected("not_found", "product")
        if (!p.available) throw CommandRejected("product_unavailable", p.name)
        OpItem(newId(), p.id, p.name, p.price, it.qty, it.note?.ifBlank { null })
    }

    private fun requireSession(): Session {
        val current = session() ?: throw CommandRejected("unauthorized", "not logged in")
        if (current.accessPaused) throw CommandRejected("suspended")
        return current
    }

    companion object { const val MAX_DISCOUNT_REASON = 100 }
}
