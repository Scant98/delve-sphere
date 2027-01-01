package com.delve.pos.print

import kotlinx.serialization.Serializable

/** What a printer is for. One printer may do several jobs. */
@Serializable enum class PrintRole { Receipt, Kitchen, Bar }

/** A chosen printer. [columns]: characters per line, 48 on 80 mm paper and 32 on 58 mm. */
@Serializable data class Printer(val address: String, val name: String, val columns: Int = WIDE) {
    /** The end of the address tells printers with the same name apart. */
    val label get() = "$name (${address.takeLast(5)})"

    companion object { const val WIDE = 48; const val NARROW = 32 }
}

/**
 * Printing on this device. [autoSlips] / [autoReceipts] cover the whole business, whichever phone, iPad or computer the order came from,
 * so they belong on ONE device. They only count while signed in to [businessId].
 */
@Serializable data class PrintSettings(
    val printers: Map<PrintRole, Printer> = emptyMap(),
    val autoSlips: Boolean = false, val autoReceipts: Boolean = false, val businessId: String? = null,
    /** Only the orders sent from this device: for a waiter whose phone reaches a printer. Counts for nothing while [autoSlips] prints them all. */
    val ownSlips: Boolean = false,
    /** Categories made at the bar. Null: not chosen yet, guessed from the names. */
    val barCategories: Set<String>? = null,
    /** Prints what someone asks for on an iPad or computer. Null: not chosen, then a device with a printer does. */
    val forOthers: Boolean? = null,
    /** What the server was last told that this device prints for them. */
    val announced: List<String> = emptyList(),
) {
    /** Prints for the whole business, so the device must stay awake. */
    val auto get() = autoSlips || autoReceipts
    val plans get() = auto || ownSlips
    val helps get() = forOthers != false && printers.isNotEmpty()
    /** What it can print for them: a receipt needs the receipt printer, an order any printer. */
    val helpsWith: List<String> get() = if (!helps) emptyList() else listOfNotNull("order", "receipt".takeIf { PrintRole.Receipt in printers })

    /**
     * The printer that makes a slip: drinks at the bar, the rest in the kitchen. A place with one printer uses that one. Null: no kitchen
     * printer, but the kitchen has a screen that shows it.
     */
    fun slipRole(drink: Boolean, kitchenScreen: Boolean): PrintRole? =
        listOfNotNull(PrintRole.Bar.takeIf { drink }, PrintRole.Kitchen, PrintRole.Receipt, PrintRole.Bar.takeIf { !kitchenScreen }).firstOrNull { it in printers }

    /** The switches belong to one business: signed in to another they start afresh, with the same printers. */
    fun belongingTo(business: String) = when (businessId) {
        business -> this
        null -> copy(businessId = business)
        else -> PrintSettings(printers, businessId = business)
    }

    /** Without a printer for it, printing by itself is off, and seen to be off: nothing is silently skipped. */
    fun without(role: PrintRole): PrintSettings = (printers - role).let { left ->
        copy(printers = left, autoSlips = autoSlips && left.isNotEmpty(), ownSlips = ownSlips && left.isNotEmpty(), autoReceipts = autoReceipts && PrintRole.Receipt in left)
    }
}

/** One printed line. [big] is double size, so half as many characters fit; [tall] is only double height. Slips wait in the queue as JSON: a new field needs a default. */
@Serializable data class Line(val text: String, val bold: Boolean = false, val big: Boolean = false, val center: Boolean = false, val tall: Boolean = false)

/** Guess for a business that has not chosen yet, English and Swahili. Shown on the settings screen, where it can be changed. */
fun looksLikeBar(category: String): Boolean = BAR_WORDS.containsMatchIn(category)
private val BAR_WORDS = Regex(
    "coffee|\\bteas?\\b|juice|mojito|cocktail|mocktail|shake|smoothie|drink|beverage|\\bbar\\b|beer|wine|spirit|soda|water|kahawa|chai|juisi|vinywaji|bia\\b|maji\\b",
    RegexOption.IGNORE_CASE,
)
