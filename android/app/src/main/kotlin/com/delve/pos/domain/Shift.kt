package com.delve.pos.domain

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/** Closing a shift and the day report (SPEC section 15). The figures are the server's, so that every device counts the same. */

/** A waiter's finished shift that waits for the cashier; the figures come from `GET /shift`. */
@Serializable data class ShiftAsk(val id: String, val staffId: String)

@Serializable enum class ShiftKind { @SerialName("waiter") Waiter, @SerialName("cashier") Cashier }
@Serializable enum class ShiftStatus {
    @SerialName("waiting") Waiting, @SerialName("confirmed") Confirmed, @SerialName("returned") Returned, @SerialName("closed") Closed,
}

@Serializable data class ShiftClose(
    val id: String, val kind: ShiftKind, val status: ShiftStatus, val staffId: String, val staffName: String = "", val at: Long, val since: Long? = null,
    val sales: Int = 0, val total: Long = 0, val byMethod: Map<String, Long> = emptyMap(),
    val byName: String? = null, val byAt: Long? = null, val reply: String? = null,
    val counted: Map<String, Long> = emptyMap(), val left: Long = 0, val note: String? = null,
    /** Counted less expected, for each method that did not agree. */
    val off: Map<String, Long> = emptyMap(),
)

@Serializable data class ShiftBill(val id: String, val number: Int = 0, val type: OrderType, val tableName: String? = null, val total: Long = 0, val status: OrderStatus)

@Serializable data class ShiftView(
    val kind: ShiftKind, val since: Long? = null, val sales: Int = 0, val total: Long = 0, val byMethod: Map<String, Long> = emptyMap(),
    /** The waiter's bills that are not finished. */ val open: List<ShiftBill> = emptyList(),
    /** Waiters to confirm. */ val waiting: List<ShiftClose> = emptyList(),
    /** Cash the last cashier left in the drawer. */ val float: Long = 0,
    /** This person's last closing. */ val last: ShiftClose? = null,
)

@Serializable data class CloseShift(
    val id: String, val seen: Map<String, Long>, val float: Long, val counted: Map<String, Long>, val left: Long, val note: String?,
)
@Serializable data class AnswerShift(val action: String, val reason: String?)

@Serializable data class BillCount(val orders: Int = 0, val total: Long = 0)
@Serializable data class SoldItem(val name: String, val qty: Int, val amount: Long)
@Serializable data class SoldBy(val name: String, val orders: Int, val gross: Long)
@Serializable data class TillReport(
    val day: String, val orders: Int = 0, val gross: Long = 0, val discounts: Long = 0,
    val byMethod: Map<String, Long> = emptyMap(), val unfinished: Map<String, Long> = emptyMap(),
    val topProducts: List<SoldItem> = emptyList(), val byStaff: List<SoldBy> = emptyList(),
    val cancelled: BillCount = BillCount(), val open: BillCount = BillCount(), val closes: List<ShiftClose> = emptyList(),
)

/** What the cashier has typed so far. Empty text = not counted yet. */
@Serializable data class CountForm(val id: String, val float: String? = null, val left: String = "", val note: String = "", val counted: Map<String, String> = emptyMap())

/** The cashier's count beside what the system says. Cash in the drawer at the start is expected on top of the cash sales. */
class CountSheet(view: ShiftView, form: CountForm) {
    class Line(val method: PaymentMethod, val expected: Long, val text: String) {
        val counted = text.toLongOrNull()
        val difference = counted?.minus(expected)
    }
    val float = form.float?.let { it.toLongOrNull() ?: 0 } ?: view.float
    val left = form.left.toLongOrNull() ?: 0
    val lines = (listOf(PaymentMethod.Cash.id) + view.byMethod.filter { it.key != PaymentMethod.Cash.id && it.value != 0L }.keys).map { id ->
        Line(PaymentMethod(id), (view.byMethod[id] ?: 0) + (if (id == PaymentMethod.Cash.id) float else 0), form.counted[id].orEmpty())
    }
    val complete = lines.all { it.counted != null }
    val cash = lines.first().counted ?: 0
    val leftTooMuch = complete && left > cash
    val difference = lines.sumOf { it.difference ?: 0 }
    /** Missing in one place and over in another: the sum would say less than the lines. */
    val sumHides = difference == 0L && lines.any { (it.difference ?: 0) != 0L }
    private val seen = view.byMethod
    private val typed = form
    fun request() = CloseShift(typed.id, seen, float, lines.associate { it.method.id to (it.counted ?: 0) }, left, typed.note.trim().ifEmpty { null })
}
