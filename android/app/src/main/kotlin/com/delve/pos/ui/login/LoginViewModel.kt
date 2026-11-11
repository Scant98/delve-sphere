package com.delve.pos.ui.login

import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.runtime.mutableStateOf
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.delve.pos.data.LoginResult
import com.delve.pos.data.PosRepository
import kotlinx.coroutines.launch

sealed interface LoginError {
    data object FieldsRequired : LoginError
    data object InvalidCredentials : LoginError
    data object RateLimited : LoginError
    data object Offline : LoginError
    data object InvalidUrl : LoginError
    data class Server(val message: String) : LoginError
}

class LoginViewModel(private val repo: PosRepository) : ViewModel() {
    var businessCode by mutableStateOf(repo.lastBusinessCode)
    var username by mutableStateOf(repo.lastUsername)
    var pin by mutableStateOf("")
        private set
    var serverUrl by mutableStateOf(repo.serverUrl.value)
    var showAdvanced by mutableStateOf(false)
    var busy by mutableStateOf(false)
        private set
    var error by mutableStateOf<LoginError?>(null)
        private set
    /** Set when another user's unsent work blocks the login; the UI asks before discarding it. */
    var unsyncedCount by mutableStateOf<Int?>(null)
        private set

    val canSubmit get() = !busy && businessCode.isNotBlank() && username.isNotBlank() && pin.length in PIN_MIN..PIN_MAX

    fun onDigit(d: Char) { if (pin.length < PIN_MAX) { pin += d; error = null } }
    fun onBackspace() { pin = pin.dropLast(1) }

    fun submit(discardUnsynced: Boolean = false) {
        if (!canSubmit) { error = LoginError.FieldsRequired; return }
        busy = true; error = null; unsyncedCount = null
        viewModelScope.launch {
            val result = repo.login(serverUrl, businessCode, username, pin, discardUnsynced)
            busy = false
            when (result) {
                LoginResult.Success -> pin = "" // AppRoot switches screens on the session flow
                LoginResult.InvalidCredentials -> fail(LoginError.InvalidCredentials)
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

    val sessionExpired get() = repo.sessionExpired

    private companion object { const val PIN_MIN = 4; const val PIN_MAX = 8 }
}
