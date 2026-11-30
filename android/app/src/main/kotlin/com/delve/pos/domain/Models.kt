package com.delve.pos.domain

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement

/** Mirrors SPEC.md section 4 (and web/src/lib/types.ts). Money is integer TZS (Long); time is epoch millis. */

@Serializable enum class Vertical { @SerialName("restaurant") Restaurant, @SerialName("retail") Retail }
@Serializable enum class Module { @SerialName("waiter") Waiter, @SerialName("counter") Counter, @SerialName("kitchen") Kitchen }
@Serializable enum class Role {
    @SerialName("owner") Owner, @SerialName("manager") Manager, @SerialName("cashier") Cashier,
    @SerialName("waiter") Waiter, @SerialName("kitchen") Kitchen;

    val isManagerOrOwner get() = this == Owner || this == Manager
}
@Serializable enum class OrderType(val wire: String) {
    @SerialName("dine_in") DineIn("dine_in"), @SerialName("takeaway") Takeaway("takeaway"), @SerialName("counter") Counter("counter")
}
@Serializable enum class OrderStatus {
    @SerialName("open") Open, @SerialName("billing") Billing, @SerialName("paid") Paid, @SerialName("void") Void;

    val isClosed get() = this == Paid || this == Void
}
/** Declaration order is the forward order of the kitchen flow (used by [ItemStatus.isForwardOf]). */
@Serializable enum class ItemStatus(val wire: String) {
    @SerialName("draft") Draft("draft"), @SerialName("new") New("new"), @SerialName("preparing") Preparing("preparing"),
    @SerialName("ready") Ready("ready"), @SerialName("served") Served("served");

    fun isForwardOf(other: ItemStatus) = ordinal > other.ordinal
}
@Serializable enum class PaymentMethod(val id: String) {
    @SerialName("cash") Cash("cash"), @SerialName("mpesa") MPesa("mpesa"), @SerialName("tigopesa") TigoPesa("tigopesa"),
    @SerialName("airtelmoney") AirtelMoney("airtelmoney"), @SerialName("halopesa") HaloPesa("halopesa"), @SerialName("card") Card("card");

    /** Non-cash methods carry a `reference` (transaction id typed by the cashier) and may not exceed the balance. */
    val isCash get() = this == Cash
}

@Serializable
data class Business(
    val id: String, val code: String, val name: String, val vertical: Vertical,
    val currency: String = "TZS", val timezone: String = "Africa/Dar_es_Salaam", val vatRatePercent: Int = 18,
    val tin: String? = null, val vrn: String? = null, val address: String? = null, val phone: String? = null,
    val receiptFooter: String? = null, val modules: List<Module> = emptyList(),
    /** Enabled payment channel ids in display order (SPEC section 3). Kept as raw ids so an id this build does not know never breaks decoding. */
    val paymentMethods: List<String> = emptyList(),
) {
    /** Methods the pay sheet offers. Absent/empty (older server) or nothing recognisable = all of them. */
    val enabledMethods: List<PaymentMethod>
        get() = paymentMethods.mapNotNull { id -> PaymentMethod.entries.firstOrNull { it.id == id } }.distinct().ifEmpty { PaymentMethod.entries }
}

@Serializable data class Staff(val id: String, val name: String, val username: String, val role: Role, val active: Boolean = true)
@Serializable data class Category(val id: String, val name: String, val sort: Int = 0)
@Serializable data class Product(
    val id: String, val categoryId: String, val name: String, val price: Long,
    val available: Boolean = true, val needsPrep: Boolean = true,
)
@Serializable data class Table(val id: String, val name: String, val seats: Int = 0, val zone: String? = null, val active: Boolean = true)

@Serializable
data class OrderItem(
    val id: String, val productId: String, val name: String, val unitPrice: Long, val qty: Int,
    val note: String? = null, val status: ItemStatus = ItemStatus.Draft, val voided: Boolean = false, val sentAt: Long? = null,
)

@Serializable
data class Payment(
    val id: String, val method: PaymentMethod, val amount: Long, val reference: String? = null,
    val staffId: String = "", val createdAt: Long = 0,
)

@Serializable
data class Order(
    val id: String,
    /** Server sequence; 0 while the order only exists locally (not yet synced). */
    val number: Int = 0,
    val type: OrderType, val tableId: String? = null, val staffId: String, val staffName: String? = null,
    val customerName: String? = null, val note: String? = null,
    val status: OrderStatus = OrderStatus.Open,
    val items: List<OrderItem> = emptyList(), val payments: List<Payment> = emptyList(),
    /** Σ line totals of non-voided items (SPEC section 3). An older server omits it: the default recomputes it from [items]. */
    val subtotal: Long = items.filter { !it.voided }.sumOf { it.unitPrice * it.qty },
    /** Order-level discount, 0 ≤ discount ≤ subtotal; `total = subtotal - discount`. Absent on older servers = 0. */
    val discount: Long = 0, val discountReason: String? = null,
    val total: Long = 0, val vat: Long = 0, val paid: Long = 0,
    val createdAt: Long = 0, val updatedAt: Long = 0, val closedAt: Long? = null,
    val receiptNo: Int? = null, val voidReason: String? = null,
)

@Serializable
data class Snapshot(
    val seq: Long, val serverTime: Long = 0, val business: Business, val staff: List<Staff> = emptyList(),
    val categories: List<Category> = emptyList(), val products: List<Product> = emptyList(),
    val tables: List<Table> = emptyList(), val orders: List<Order> = emptyList(),
)

/** `type` is "<entity>.upserted" | "<entity>.deleted"; `data` is the entity (null for deleted). */
@Serializable
data class ChangeEvent(
    val seq: Long, val type: String, val entity: String, val id: String,
    val action: String? = null, val data: JsonElement? = null, val at: Long = 0,
) {
    val isDeleted get() = type.endsWith(".deleted")
}

@Serializable data class Session(val token: String, val staff: Staff, val businessId: String, val businessCode: String)

@Serializable
data class Receipt(
    val business: ReceiptBusiness, val receiptNo: Int, val number: Int, val issuedAt: Long,
    val tableName: String? = null, val staffName: String = "",
    val lines: List<ReceiptLine> = emptyList(),
    val subtotal: Long = lines.sumOf { it.lineTotal }, val discount: Long = 0, val discountReason: String? = null,
    val total: Long, val vat: Long, val net: Long,
    val vatRatePercent: Int, val payments: List<Payment> = emptyList(), val change: Long = 0,
)
@Serializable data class ReceiptBusiness(
    val name: String, val tin: String? = null, val vrn: String? = null, val address: String? = null,
    val phone: String? = null, val receiptFooter: String? = null,
)
@Serializable data class ReceiptLine(val name: String, val qty: Int, val unitPrice: Long, val lineTotal: Long)

/** Shared JSON configuration: tolerant of new server fields, omits nulls/defaults when encoding requests. */
val PosJson = Json {
    ignoreUnknownKeys = true
    explicitNulls = false
    encodeDefaults = false
}
