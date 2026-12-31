package com.delve.pos.ui.counter

import com.delve.pos.domain.PaymentMethod

enum class PayError { MethodRequired, AmountRequired, Overpay, ReferenceRequired }

sealed interface PayCheck {
    /** [amount] is what is recorded (cash: the tendered amount, may exceed the balance); [change] goes back to the customer; [remaining] stays to pay. */
    data class Valid(val amount: Long, val change: Long, val remaining: Long) : PayCheck
    data class Invalid(val error: PayError) : PayCheck
}

/** Pure payment entry rules (SPEC section 3): non-cash <= balance and needs a reference unless the business does not ask for one; cash may exceed the balance (change). */
object PayMath {
    const val MAX_DIGITS = 9
    val QUICK_CASH = listOf(1_000L, 2_000L, 5_000L, 10_000L, 20_000L)

    fun parse(text: String): Long = text.toLongOrNull() ?: 0L

    /** Keypad digit(s) appended to the amount text: no leading zeros, capped at [MAX_DIGITS]. */
    fun append(text: String, digits: String): String {
        val next = (text + digits).trimStart('0')
        return if (next.length > MAX_DIGITS) text else next
    }

    fun backspace(text: String): String = text.dropLast(1)

    /** [method] null = the chosen one was switched off or removed meanwhile, and the cashier must choose again. */
    fun check(method: PaymentMethod?, amount: Long, reference: String, balance: Long, needsRef: Boolean = method?.isCash == false): PayCheck = when {
        method == null -> PayCheck.Invalid(PayError.MethodRequired)
        amount <= 0 -> PayCheck.Invalid(PayError.AmountRequired)
        !method.isCash && amount > balance -> PayCheck.Invalid(PayError.Overpay)
        needsRef && reference.isBlank() -> PayCheck.Invalid(PayError.ReferenceRequired)
        else -> PayCheck.Valid(amount, change = maxOf(0L, amount - balance), remaining = maxOf(0L, balance - amount))
    }

    /** The amount field starts at the balance ("exact"); the cashier overwrites it for partial / tendered amounts. */
    fun defaultAmount(balance: Long): String = if (balance > 0) balance.toString() else ""

    /** Discount presets offered as chips (SPEC section 3: the client computes the amount and sends that). */
    val DISCOUNT_PERCENTS = listOf(5, 10, 15, 20)

    /** `round(subtotal * pct / 100)` half up, integers only (SPEC section 3). */
    fun percentOf(subtotal: Long, pct: Int): Long = Math.floorDiv(2 * subtotal * pct + 100, 200L)

    /** Typed TZS amount: digits only, no leading zeros, capped at [MAX_DIGITS] (same rules as the keypad). */
    fun digits(text: String): String = text.filter { it.isDigit() }.trimStart('0').take(MAX_DIGITS)

    /** A discount is valid when 0 <= amount <= subtotal; [totalAfter] is what the customer pays. */
    fun discountValid(amount: Long, subtotal: Long): Boolean = amount in 0..subtotal
    fun totalAfter(subtotal: Long, discount: Long): Long = subtotal - discount.coerceIn(0L, subtotal)
}
