package com.delve.pos.ui.login

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.delve.pos.data.LoginResult
import com.delve.pos.data.PosRepository
import kotlinx.coroutines.launch

sealed interface LoginError {
    data object FieldsRequired : LoginError
    data object InvalidCredentials : LoginError
    /** The box was tapped, so only the PIN can be wrong. */
    data object WrongPin : LoginError
    data object RateLimited : LoginError
    data object Offline : LoginError
    data object InvalidUrl : LoginError
    data class Server(val message: String) : LoginError
}

class LoginViewModel(private val repo: PosRepository) : ViewModel() {
    var page by mutableStateOf(SignIn(repo.lastBusinessCode, repo.lastUsername, repo.serverUrl.value, repo.team.value))
        private set
    var pin by mutableStateOf("")
        private set
    var showAdvanced by mutableStateOf(false)
    var busy by mutableStateOf(false)
        private set
    var error by mutableStateOf<LoginError?>(null)
        private set
    /** Set when another user's unsent work blocks the login; the UI asks before discarding it. */
    var unsyncedCount by mutableStateOf<Int?>(null)
        private set

    val sessionExpired get() = repo.sessionExpired

    init {
        // This page outlives a sign-in, so it follows what the sign-in left behind.
        viewModelScope.launch { repo.team.collect { page = page.copy(kept = it) } }
        viewModelScope.launch { repo.sessionExpired.collect { if (it) page = page.expired(repo.lastUsername) } }
    }

    val canSubmit get() = !busy && page.code.isNotBlank() && page.user.isNotBlank() && pin.length in PIN_MIN..PIN_MAX

    /** Another person or business: the PIN and the message of the one before must not stay. */
    fun turn(to: SignIn) { if (!busy) { page = to; pin = ""; error = null } }
    fun type(to: SignIn) { page = to }
    fun forgetTeam() = repo.forgetTeam()

    fun onDigit(d: Char) { if (!busy && pin.length < PIN_MAX) { pin += d; error = null } }
    fun onBackspace() { if (!busy) pin = pin.dropLast(1) }

    fun submit(discardUnsynced: Boolean = false) {
        if (!canSubmit) { error = LoginError.FieldsRequired; return }
        busy = true; error = null; unsyncedCount = null
        viewModelScope.launch {
            val result = repo.login(page.server, page.code, page.user, pin, discardUnsynced)
            busy = false
            when (result) {
                // AppRoot switches screens on the session flow; the next person starts from the boxes.
                LoginResult.Success -> turn(page.copy(chosen = null, other = false))
                LoginResult.InvalidCredentials -> fail(if (page.step is SignInStep.Pin) LoginError.WrongPin else LoginError.InvalidCredentials)
                LoginResult.RateLimited -> fail(LoginError.RateLimited)
                LoginResult.Offline -> fail(LoginError.Offline)
                LoginResult.InvalidServerUrl -> { showAdvanced = true; fail(LoginError.InvalidUrl) }
                is LoginResult.ServerError -> fail(LoginError.Server(result.message))
                is LoginResult.UnsyncedWorkOfOtherUser -> unsyncedCount = result.count
            }
        }
    }

    fun dismissUnsynced() { unsyncedCount = null }

    private fun fail(e: LoginError) { error = e; pin = "" }

    private companion object { const val PIN_MIN = 4; const val PIN_MAX = 8 }
}
