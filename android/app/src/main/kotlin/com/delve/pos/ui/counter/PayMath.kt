package com.delve.pos.ui.counter

import com.delve.pos.domain.PaymentMethod

/** One method of a split payment as the cashier filled it in. */
data class SplitRow(val method: PaymentMethod, val amount: Long, val reference: String, val needsRef: Boolean, /** False: switched off since, so the cashier must take the amount away. */ val on: Boolean = true)

/** [parts] in the order they are recorded: cash last, because only cash can be more than what is left, and that comes back as [change]. */
data class SplitCheck(val parts: List<SplitRow>, val given: Long, val over: Boolean, val refMissing: Boolean, val change: Long, val remaining: Long) {
    val ready get() = parts.isNotEmpty() && !over && !refMissing && parts.all { it.on }
}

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

    /** One bill paid in several ways at once. Rows without an amount do not count. */
    fun split(rows: List<SplitRow>, balance: Long): SplitCheck {
        val (cash, other) = rows.filter { it.amount > 0 }.partition { it.method.isCash }
        val digital = other.sumOf { it.amount }
        val given = digital + cash.sumOf { it.amount }
        // Cash on top of a bill that is already covered is a mistake, not change.
        val over = digital > balance || (digital == balance && cash.isNotEmpty())
        return SplitCheck(
            other + cash, given, over, refMissing = other.any { it.needsRef && it.reference.isBlank() },
            change = if (over) 0 else maxOf(0L, given - balance), remaining = maxOf(0L, balance - given),
        )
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
