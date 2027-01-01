package com.delve.pos.ui.waiter

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.delve.pos.R
import com.delve.pos.data.CommandRejected
import com.delve.pos.data.PosRepository
import com.delve.pos.domain.ItemStatus
import com.delve.pos.domain.NewItem
import com.delve.pos.domain.OrderType
import com.delve.pos.domain.PosJson
import com.delve.pos.domain.Product
import com.delve.pos.ui.common.Cart
import com.delve.pos.ui.common.CartLine
import com.delve.pos.ui.common.CommandRunner
import com.delve.pos.ui.common.LineUi
import com.delve.pos.ui.common.UiMessage
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.first
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import java.util.UUID

/** Where the waiter is. [Order] with a null [orderId] is a new, not yet created order (its lines live in the local cart). */
@Serializable
sealed interface WaiterDest {
    @Serializable @SerialName("floor") data object Floor : WaiterDest
    @Serializable @SerialName("order") data class Order(val orderId: String?, val tableId: String?, val orderType: OrderType) : WaiterDest
}

/**
 * The waiter module's single screen state (only one order is open at a time). Survives rotation and process death
 * (SavedStateHandle). Commands go through [CommandRunner]: single-flight for Send / Bill, serialized for item taps.
 * A new order is only created when it is sent to the kitchen, so backing out never leaves empty orders on a table.
 */
class WaiterViewModel(private val repo: PosRepository, private val saved: SavedStateHandle) : ViewModel() {
    val runner = CommandRunner(viewModelScope)

    private val _dest = MutableStateFlow(
        saved.get<String>(DEST)?.let { runCatching { PosJson.decodeFromString(WaiterDest.serializer(), it) }.getOrNull() } ?: WaiterDest.Floor,
    )
    val dest: StateFlow<WaiterDest> = _dest

    private val _cart = MutableStateFlow(
        saved.get<String>(CART)?.let { runCatching { PosJson.decodeFromString(ListSerializer(CartLine.serializer()), it) }.getOrNull() } ?: emptyList(),
    )
    val cart: StateFlow<List<CartLine>> = _cart

    private val _customer = MutableStateFlow(saved.get<String>(CUSTOMER).orEmpty())
    val customerName: StateFlow<String> = _customer

    // ---- navigation ----
    fun openFloor() { setDest(WaiterDest.Floor); setCart(emptyList()); setCustomer("") }
    fun newOrder(tableId: String?, type: OrderType) { setCart(emptyList()); setCustomer(""); setDest(WaiterDest.Order(null, tableId, type)) }
    fun openOrder(orderId: String, tableId: String?, type: OrderType) { setCart(emptyList()); setDest(WaiterDest.Order(orderId, tableId, type)) }

    /** True when leaving the order screen would lose unsent lines. */
    fun hasUnsavedCart(): Boolean = (dest.value as? WaiterDest.Order)?.orderId == null && cart.value.isNotEmpty()

    fun setCustomer(name: String) { _customer.value = name; saved[CUSTOMER] = name }

    // ---- lines ----
    fun add(p: Product) {
        val d = dest.value as? WaiterDest.Order ?: return
        val id = d.orderId
        if (id == null) setCart(Cart.add(cart.value, p.id) { newKey() })
        else runner.queue {
            // Re-read inside the serialized block so rapid taps count correctly (tap, tap = 2, never 1).
            val order = repo.order(id).first() ?: throw CommandRejected("not_found")
            val same = order.items.firstOrNull { it.productId == p.id && it.status == ItemStatus.Draft && !it.voided && it.note.isNullOrBlank() }
            if (same != null) repo.updateItem(id, same.id, qty = (same.qty + 1).coerceAtMost(Cart.MAX_QTY)) else repo.addItems(id, listOf(NewItem(p.id)))
        }
    }

    /** A line typed in for something not on the menu: a draft on the order, or on the new-order cart. */
    fun addCustom(name: String, price: Long) {
        val d = dest.value as? WaiterDest.Order ?: return
        val id = d.orderId
        if (id == null) setCart(Cart.addCustom(cart.value, name, price) { newKey() })
        else runner.queue { repo.addItems(id, listOf(NewItem(null, 1, null, name, price))) }
    }

    fun setQty(line: LineUi, qty: Int) {
        val id = orderId()
        if (id == null) setCart(Cart.setQty(cart.value, line.key, qty))
        else runner.queue { if (qty < 1) repo.voidItem(id, line.key) else repo.updateItem(id, line.key, qty = qty.coerceAtMost(Cart.MAX_QTY)) }
    }

    fun remove(line: LineUi) {
        val id = orderId()
        if (id == null) setCart(Cart.remove(cart.value, line.key)) else runner.queue { repo.voidItem(id, line.key) }
    }

    fun setNote(line: LineUi, note: String?) {
        val id = orderId()
        if (id == null) setCart(Cart.setNote(cart.value, line.key, note)) else runner.queue { repo.updateItem(id, line.key, note = note ?: "") }
    }

    // ---- order actions ----
    /** New order: create it with the cart lines, then send. Existing order: send its drafts. Back to the floor when done. */
    fun send() {
        val d = dest.value as? WaiterDest.Order ?: return
        runner.run(success = UiMessage(R.string.sent_to_kitchen), onSuccess = { openFloor() }) {
            var id = d.orderId
            if (id == null) {
                val lines = Cart.sendable(cart.value, repo.products.first())
                if (lines.isEmpty()) throw CommandRejected("nothing_to_send")
                val order = repo.createOrder(d.orderType, d.tableId, customerName.value.ifBlank { null }, null, lines.map { NewItem(it.productId, it.qty, it.note, it.customName, it.customPrice) })
                id = order.id
                // From here the order exists: if sending fails the waiter retries on the real order, never creating a second one.
                _dest.value = d.copy(orderId = id); saved[DEST] = PosJson.encodeToString(WaiterDest.serializer(), _dest.value)
                setCart(emptyList())
            }
            repo.sendToKitchen(id)
        }
    }

    fun requestBill() {
        val id = orderId() ?: return
        runner.run(success = UiMessage(R.string.bill_requested), onSuccess = { openFloor() }) { repo.requestBill(id) }
    }

    fun markServed(line: LineUi) {
        val id = orderId() ?: return
        runner.queue { repo.setItemStatus(id, line.key, ItemStatus.Served) }
    }

    fun markAllServed() {
        val id = orderId() ?: return
        runner.queue {
            val order = repo.order(id).first() ?: throw CommandRejected("not_found")
            order.items.filter { !it.voided && it.status == ItemStatus.Ready }.forEach { repo.setItemStatus(id, it.id, ItemStatus.Served) }
        }
    }

    private fun orderId() = (dest.value as? WaiterDest.Order)?.orderId
    private fun newKey() = UUID.randomUUID().toString()
    private fun setDest(d: WaiterDest) { _dest.value = d; saved[DEST] = PosJson.encodeToString(WaiterDest.serializer(), d) }
    private fun setCart(l: List<CartLine>) { _cart.value = l; saved[CART] = PosJson.encodeToString(ListSerializer(CartLine.serializer()), l) }

    private companion object { const val DEST = "dest"; const val CART = "cart"; const val CUSTOMER = "customer" }
}
