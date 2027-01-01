package com.delve.pos.ui.counter

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.delve.pos.data.CommandRejected
import com.delve.pos.data.PayPart
import com.delve.pos.data.PosRepository
import com.delve.pos.domain.CountForm
import com.delve.pos.domain.NewItem
import com.delve.pos.domain.OrderType
import com.delve.pos.domain.PaymentMethod
import com.delve.pos.domain.PosJson
import com.delve.pos.domain.Product
import com.delve.pos.ui.common.Cart
import com.delve.pos.ui.common.CartLine
import com.delve.pos.ui.common.CommandRunner
import com.delve.pos.ui.common.LineUi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.first
import kotlinx.serialization.builtins.ListSerializer
import java.util.UUID

/**
 * Counter screen state: selected order, open pay sheet and the quick-sale cart - all in SavedStateHandle (rotation / process death).
 * Pay, Charge and Void are single-flight (double tap safe); the repository adds idempotent client UUIDs on top.
 */
class CounterViewModel(private val repo: PosRepository, private val saved: SavedStateHandle) : ViewModel() {
    val runner = CommandRunner(viewModelScope)

    private val _detailId = MutableStateFlow(saved.get<String>(DETAIL))
    val detailId: StateFlow<String?> = _detailId
    private val _payId = MutableStateFlow(saved.get<String>(PAY))
    val payId: StateFlow<String?> = _payId
    private val _saleType = MutableStateFlow(saved.get<String>(TYPE)?.let { w -> OrderType.entries.firstOrNull { it.wire == w } } ?: OrderType.Counter)
    val saleType: StateFlow<OrderType> = _saleType
    private val _cart = MutableStateFlow(
        saved.get<String>(CART)?.let { runCatching { PosJson.decodeFromString(ListSerializer(CartLine.serializer()), it) }.getOrNull() } ?: emptyList(),
    )
    val cart: StateFlow<List<CartLine>> = _cart

    private val _addId = MutableStateFlow(saved.get<String>(ADD))
    /** The order the add-item picker is open on. */
    val addId: StateFlow<String?> = _addId
    // Saved, so the pay sheet still comes back after the app was killed while the picker was open.
    private var addBackToPay = saved.get<Boolean>(ADD_BACK) == true

    fun openDetail(id: String) { _detailId.value = id; saved[DETAIL] = id }
    fun closeDetail() { _detailId.value = null; saved[DETAIL] = null }
    fun openPay(id: String) { _payId.value = id; saved[PAY] = id }
    fun closePay() { _payId.value = null; saved[PAY] = null }
    fun setSaleType(t: OrderType) { _saleType.value = t; saved[TYPE] = t.wire }

    /** Add an item to an order. From the pay sheet ([backToPay]) the sheet comes back when the picker closes. */
    fun openAdd(orderId: String, backToPay: Boolean) {
        addBackToPay = backToPay; saved[ADD_BACK] = backToPay
        if (backToPay) closePay()
        _addId.value = orderId; saved[ADD] = orderId
    }
    fun closeAdd() {
        val id = _addId.value
        _addId.value = null; saved[ADD] = null
        if (addBackToPay && id != null) openPay(id)
        addBackToPay = false; saved[ADD_BACK] = null
    }
    /** Queued, not single-flight: two quick taps add two lines. */
    fun addAndSend(orderId: String, productId: String) = runner.queue { repo.addItemAndSend(orderId, productId) }

    fun addCustomAndSend(orderId: String, name: String, price: Long) = runner.queue { repo.addCustomAndSend(orderId, name, price) }

    // ---- counting the money at the end of the shift: kept while the cashier looks at another section ----
    private val _count = MutableStateFlow(saved.get<String>(COUNT)?.let { runCatching { PosJson.decodeFromString(CountForm.serializer(), it) }.getOrNull() } ?: CountForm(UUID.randomUUID().toString()))
    val count: StateFlow<CountForm> = _count
    fun setCount(f: CountForm) { _count.value = f; saved[COUNT] = PosJson.encodeToString(CountForm.serializer(), f) }
    fun newCount() = setCount(CountForm(UUID.randomUUID().toString()))

    // ---- quick sale cart (local until Charge) ----
    fun add(p: Product) = setCart(Cart.add(cart.value, p.id) { UUID.randomUUID().toString() })
    fun addCustom(name: String, price: Long) = setCart(Cart.addCustom(cart.value, name, price) { UUID.randomUUID().toString() })
    fun setQty(l: LineUi, qty: Int) = setCart(Cart.setQty(cart.value, l.key, qty))
    fun remove(l: LineUi) = setCart(Cart.remove(cart.value, l.key))
    fun setNote(l: LineUi, note: String?) = setCart(Cart.setNote(cart.value, l.key, note))

    /** Creates the order from the cart (no table) and opens the pay sheet on it. Paying auto-sends prep items to the kitchen. */
    fun charge(retail: Boolean) {
        val held = cart.value
        runner.run {
            val lines = Cart.sendable(held, repo.products.first())
            if (lines.isEmpty()) throw CommandRejected("empty_order")
            val type = if (retail) OrderType.Counter else saleType.value
            val order = repo.createOrder(type, null, null, null, lines.map { NewItem(it.productId, it.qty, it.note, it.customName, it.customPrice) })
            // The order exists now: the cart must not be charged twice.
            setCart(emptyList())
            openPay(order.id)
        }
    }

    fun pay(orderId: String, method: PaymentMethod, amount: Long, reference: String?) =
        runner.run { repo.pay(orderId, method, amount, reference) }

    fun paySplit(orderId: String, parts: List<PayPart>) = runner.run { repo.paySplit(orderId, parts) }

    /** Order-level discount in TZS (0 removes it); SPEC section 3. */
    fun setDiscount(orderId: String, amount: Long, reason: String?) = runner.run { repo.setDiscount(orderId, amount, reason) }

    fun voidOrder(orderId: String, reason: String) = runner.run(onSuccess = ::closeDetail) { repo.voidOrder(orderId, reason) }

    fun voidItem(orderId: String, itemId: String) = runner.run { repo.voidItem(orderId, itemId) }

    private fun setCart(l: List<CartLine>) { _cart.value = l; saved[CART] = PosJson.encodeToString(ListSerializer(CartLine.serializer()), l) }

    private companion object { const val DETAIL = "detail"; const val PAY = "pay"; const val TYPE = "type"; const val CART = "cart"; const val ADD = "add"; const val COUNT = "count"; const val ADD_BACK = "addBack" }
}
