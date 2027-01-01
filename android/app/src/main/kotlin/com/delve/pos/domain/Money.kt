package com.delve.pos.domain

/** SPEC.md section 3 — integer TZS, VAT-inclusive prices, round half up. Must stay identical to web/src/lib/money.ts. */
object Money {
    /** vat = floor((2*total*rate + (100+rate)) / (2*(100+rate))); 0 for rate <= 0 or total <= 0. */
    fun vat(total: Long, ratePercent: Int): Long {
        if (ratePercent <= 0 || total <= 0) return 0
        val r = ratePercent.toLong()
        return Math.floorDiv(2 * total * r + (100 + r), 2 * (100 + r))
    }

    fun net(total: Long, ratePercent: Int): Long = total - vat(total, ratePercent)

    fun lineTotal(unitPrice: Long, qty: Int): Long = unitPrice * qty

    fun balance(total: Long, paid: Long): Long = maxOf(0L, total - paid)

    fun change(total: Long, paid: Long): Long = maxOf(0L, paid - total)

    /** `TZS 12,500` (grouping ","; negative values as `TZS -500`). */
    fun format(amount: Long): String {
        val digits = Math.abs(amount).toString()
        val grouped = StringBuilder()
        digits.forEachIndexed { i, c ->
            if (i > 0 && (digits.length - i) % 3 == 0) grouped.append(',')
            grouped.append(c)
        }
        return "TZS ${if (amount < 0) "-" else ""}$grouped"
    }
}

val OrderItem.lineTotal: Long get() = Money.lineTotal(unitPrice, qty)
/** Items that count towards the bill (not voided). */
val Order.activeItems: List<OrderItem> get() = items.filter { !it.voided }
val Order.balance: Long get() = Money.balance(total, paid)
val Order.change: Long get() = Money.change(total, paid)
val Order.net: Long get() = total - vat
/** Mode(s) of payment used on this order, each once, in the order they were first taken (split payments give several). */
val Order.methodsUsed: List<PaymentMethod> get() = payments.map { it.method }.distinct()
val Order.draftItems: List<OrderItem> get() = items.filter { it.status == ItemStatus.Draft && !it.voided }

/**
 * Recomputes subtotal/total/vat/paid from items, discount and payments (used for optimistic local state; server values overwrite).
 * Like the server, the discount is clamped to the subtotal whenever items change; VAT is computed on the discounted total (SPEC section 3).
 */
fun Order.withTotals(vatRatePercent: Int): Order {
    val subtotal = items.filter { !it.voided }.sumOf { it.lineTotal }
    val discount = discount.coerceIn(0L, subtotal)
    val total = subtotal - discount
    return copy(subtotal = subtotal, discount = discount, total = total, vat = Money.vat(total, vatRatePercent), vatRatePercent = vatRatePercent, paid = payments.sumOf { it.amount })
}

/** EAT (UTC+3, no DST) helpers. */
object Eat {
    private const val OFFSET_MS = 3 * 3_600_000L
    private const val DAY_MS = 24 * 3_600_000L

    /** Epoch millis of 00:00 East Africa Time for the day containing [now]. */
    fun startOfDay(now: Long): Long = Math.floorDiv(now + OFFSET_MS, DAY_MS) * DAY_MS - OFFSET_MS

    /** "HH:mm" East Africa Time (24-hour, as on the web) for [at] epoch millis. */
    fun clock(at: Long): String {
        val minutes = Math.floorMod(at + OFFSET_MS, DAY_MS) / 60_000L
        return "%02d:%02d".format(java.util.Locale.ROOT, minutes / 60, minutes % 60)
    }
}
