package com.delve.pos.ui.login

import com.delve.pos.domain.KeptTeam
import com.delve.pos.domain.Mate
import com.delve.pos.domain.Role

/** What the sign-in page asks for now. */
sealed interface SignInStep {
    /** Username and PIN, and the business code too while it is not the kept one. */
    data object Fields : SignInStep
    /** One box per person; a tap leaves only the PIN. */
    data class People(val people: List<Mate>) : SignInStep
    data class Pin(val person: Mate) : SignInStep
}

/** The sign-in page without its PIN. Plain values: which boxes show, and when, is decided here and tested without a screen. */
data class SignIn(
    val code: String, val username: String, val server: String,
    /** The names kept on this device, if any. */
    val kept: KeptTeam? = null,
    /** Username of the tapped box. */
    val chosen: String? = null,
    /** "Someone else" was tapped. */
    val other: Boolean = false,
    /** While the code is being typed the boxes stay away: "DEMO" may become "DEMO2". */
    val typingCode: Boolean = false,
) {
    private val boxes: List<Mate> get() = kept?.people.orEmpty()

    /** The kept names belong to the business on screen. */
    val known: Boolean get() = boxes.isNotEmpty() && !typingCode && kept != null &&
        code.trim().equals(kept.code, ignoreCase = true) && server.trim().trimEnd('/') == kept.server

    val step: SignInStep get() {
        val person = chosen?.let(::box)
        return when {
            !known -> SignInStep.Fields
            person != null -> SignInStep.Pin(person)
            other -> SignInStep.Fields
            else -> SignInStep.People(boxes.sortedWith(compareBy({ ROLES.indexOf(it.role).let { i -> if (i < 0) ROLES.size else i } }, { it.name.lowercase() })))
        }
    }

    /** True when "Everyone" leads back to the boxes. */
    val canReturn: Boolean get() = boxes.isNotEmpty() && step !is SignInStep.People

    /** Who signs in: the tapped box, or the typed name. */
    val user: String get() = (step as? SignInStep.Pin)?.person?.username ?: username.trim()

    fun pick(person: Mate) = copy(chosen = person.username, other = false)
    /** The last typed name is offered again, but never that of somebody who has a box. */
    fun someoneElse() = copy(chosen = null, other = true, username = if (box(username) == null) username else "")
    /** Another business: the code is typed again. */
    fun changeCode() = copy(code = "", chosen = null, other = false)
    fun everyone() = kept?.let { copy(code = it.code, server = it.server, chosen = null, other = false, typingCode = false) } ?: this
    /** The session of [name] ended by itself: only their PIN is missing. */
    fun expired(name: String) = box(name)?.let { everyone().pick(it) } ?: this

    private fun box(name: String): Mate? = boxes.firstOrNull { it.username.equals(name.trim(), ignoreCase = true) }

    private companion object { val ROLES = listOf(Role.Waiter, Role.Cashier, Role.Kitchen) }
}
