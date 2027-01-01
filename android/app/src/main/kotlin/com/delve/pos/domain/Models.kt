package com.delve.pos.domain

import kotlinx.serialization.SerialName
import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.descriptors.PrimitiveKind
import kotlinx.serialization.descriptors.PrimitiveSerialDescriptor
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement

/** Mirrors SPEC.md section 4 (and web/src/lib/types.ts). Money is integer TZS (Long); time is epoch millis. */

@Serializable enum class Vertical { @SerialName("restaurant") Restaurant, @SerialName("retail") Retail }
@Serializable enum class Module { @SerialName("waiter") Waiter, @SerialName("counter") Counter, @SerialName("kitchen") Kitchen }
/**
 * Staff role (SPEC section 4). Decoded by [RoleSerializer]: a role string this build does not know (a newer server)
 * becomes [Unknown], which has no modules and no POS powers, instead of failing the whole login / snapshot / event.
 */
@Serializable(with = RoleSerializer::class) enum class Role(val wire: String) {
    Owner("owner"), Manager("manager"), Accountant("accountant"), Cashier("cashier"),
    Waiter("waiter"), Kitchen("kitchen"),
    /** Client-only stand-in for a role this build does not know. */
    Unknown("unknown");

    val isManagerOrOwner get() = this == Owner || this == Manager
    /** May take payments and set discounts (SPEC section 5): cashier, manager, owner. */
    val canPay get() = this == Owner || this == Manager || this == Cashier

    companion object {
        fun fromWire(value: String): Role = entries.firstOrNull { it.wire == value } ?: Unknown
    }
}

object RoleSerializer : KSerializer<Role> {
    override val descriptor = PrimitiveSerialDescriptor("com.delve.pos.domain.Role", PrimitiveKind.STRING)
    override fun serialize(encoder: Encoder, value: Role) = encoder.encodeString(value.wire)
    override fun deserialize(decoder: Decoder): Role = Role.fromWire(decoder.decodeString())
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
/** A payment method by its id: a standard one, or one the business added ([Business.payMethods] has its name). Any id decodes, so an order never fails to open. */
@Serializable @JvmInline value class PaymentMethod(val id: String) {
    /** Only cash may exceed the balance (change). */
    val isCash get() = this == Cash

    companion object {
        val Cash = PaymentMethod("cash"); val MPesa = PaymentMethod("mpesa"); val TigoPesa = PaymentMethod("tigopesa")
        val AirtelMoney = PaymentMethod("airtelmoney"); val HaloPesa = PaymentMethod("halopesa"); val Card = PaymentMethod("card")
        /** The standard methods in their stable order. */
        val entries = listOf(Cash, MPesa, TigoPesa, AirtelMoney, HaloPesa, Card)
    }
}
/** One line of the owner's payment settings. [name] null = the standard name; [removed] = kept only so past payments keep their name. */
@Serializable data class PayMethod(
    val id: String, val name: String? = null, val needsRef: Boolean = true, val on: Boolean = true, val removed: Boolean = false,
)

@Serializable
data class Business(
    val id: String, val code: String, val name: String, val vertical: Vertical,
    val currency: String = "TZS", val timezone: String = "Africa/Dar_es_Salaam", val vatRatePercent: Int = 18,
    val tin: String? = null, val vrn: String? = null, val address: String? = null, val phone: String? = null,
    val receiptFooter: String? = null, val modules: List<Module> = emptyList(),
    /** Enabled payment channel ids in display order (SPEC section 3). Kept as raw ids so an id this build does not know never breaks decoding. */
    val paymentMethods: List<String> = emptyList(),
    /** Owner's choice: false = kitchen bell only (no kitchen screen; the waiter marks food served). Missing on older servers = true. */
    val kitchenScreen: Boolean = true,
    /** Every payment method with the business's name for it and its rules. Empty on older servers. */
    val payMethods: List<PayMethod> = emptyList(),
) {
    /** What the business calls [m]; null = it kept the standard name. */
    fun nameOf(m: PaymentMethod): String? = payMethods.firstOrNull { it.id == m.id }?.name
    /** True when the cashier must type the transaction id for [m]. */
    fun asksReference(m: PaymentMethod): Boolean = !m.isCash && payMethods.firstOrNull { it.id == m.id }?.needsRef ?: true

    /** Methods the pay sheet offers. Without [payMethods] (older server): the standard ones in [paymentMethods], and all of them when that is empty too. */
    val enabledMethods: List<PaymentMethod>
        get() = if (payMethods.isNotEmpty()) payMethods.filter { it.on && !it.removed }.map { PaymentMethod(it.id) }.ifEmpty { PaymentMethod.entries }
        else paymentMethods.mapNotNull { id -> PaymentMethod.entries.firstOrNull { it.id == id } }.distinct().ifEmpty { PaymentMethod.entries }
}

@Serializable data class Staff(val id: String, val name: String, val username: String, val role: Role, val active: Boolean = true)
/** One box of the sign-in page on a shared device: a waiter, a cashier or someone in the kitchen. */
@Serializable data class Mate(val name: String, val username: String, val role: Role)
/** Who signs in on this device: kept when somebody of [businessId] signs in, and not wiped by sign-out. [server] is where that business lives. */
@Serializable data class KeptTeam(val businessId: String, val code: String, val name: String, val server: String, val people: List<Mate> = emptyList()) {
    /** With the people the server [sent]. An older server sends none (null): then the names kept in [old] stay, if they are of this business. */
    fun with(sent: List<Mate>?, old: KeptTeam?): KeptTeam = copy(people = sent ?: old?.takeIf { it.businessId == businessId && it.server == server }?.people.orEmpty())
}
@Serializable data class Category(val id: String, val name: String, val sort: Int = 0)
@Serializable data class Product(
    val id: String, val categoryId: String, val name: String, val price: Long,
    val available: Boolean = true, val needsPrep: Boolean = true,
)
@Serializable data class Table(val id: String, val name: String, val seats: Int = 0, val zone: String? = null, val active: Boolean = true)

@Serializable
data class OrderItem(
    /** Null for a line typed at the till (name and unitPrice are what was typed). */
    val id: String, val productId: String?, val name: String, val unitPrice: Long, val qty: Int,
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
    /** The rate [vat] was worked out with; it stays when the business changes its rate later. Null on orders saved by an older app. */
    val vatRatePercent: Int? = null,
    val createdAt: Long = 0, val updatedAt: Long = 0, val closedAt: Long? = null,
    val receiptNo: Int? = null, val voidReason: String? = null,
)

@Serializable
data class Snapshot(
    val seq: Long, val serverTime: Long = 0, val business: Business, val staff: List<Staff> = emptyList(),
    val categories: List<Category> = emptyList(), val products: List<Product> = emptyList(),
    val tables: List<Table> = emptyList(), val orders: List<Order> = emptyList(),
    /** The boxes of the sign-in page. Null on older servers. */
    val team: List<Mate>? = null,
    /** Waiters who wait for the cashier to confirm their shift. */
    val waiting: List<ShiftAsk> = emptyList(),
)

/** `type` is "<entity>.upserted" | "<entity>.deleted"; `data` is the entity (null for deleted). */
@Serializable
data class ChangeEvent(
    val seq: Long, val type: String, val entity: String, val id: String,
    val action: String? = null, val data: JsonElement? = null, val at: Long = 0,
) {
    val isDeleted get() = type.endsWith(".deleted")
}

/** Someone tapped Print on an iPad or computer. [kind]: "receipt" or "order". [order] comes with the answer when this device takes it. */
@Serializable data class PrintAsk(val id: String, val orderId: String, val kind: String, val at: Long, val order: Order? = null)

@Serializable data class Session(val token: String, val staff: Staff, val businessId: String, val businessCode: String, val accessPaused: Boolean = false)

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

/** SPEC section 12 attendance: one shift of the caller's linked employee. Times are epoch ms; [date] is the EAT day. */
@Serializable data class AttendanceRecord(
    val id: String, val employeeId: String, val date: String, val inAt: Long, val outAt: Long? = null,
    val note: String? = null, val source: String = "clock",
)
/** `GET /attendance/me`. [linked] false = the login is not linked to an employee (clocking answers 409 `not_linked`). */
@Serializable data class AttendanceMe(
    val linked: Boolean = false, val name: String? = null, val open: AttendanceRecord? = null,
    val today: List<AttendanceRecord> = emptyList(),
)
/** `POST /attendance/clock` response. */
@Serializable data class ClockResult(val open: AttendanceRecord? = null, val record: AttendanceRecord)
