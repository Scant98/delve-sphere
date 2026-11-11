package com.delve.pos.ui

import androidx.compose.runtime.getValue
import androidx.compose.runtime.Composable
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.delve.pos.data.PosRepository
import com.delve.pos.ui.home.ModuleHome
import com.delve.pos.ui.login.LoginScreen
import com.delve.pos.ui.login.LoginViewModel

/** Logged out -> login; logged in -> module home. The session flow (Keystore-backed) is the single switch. */
@Composable
fun AppRoot(repo: PosRepository) {
    val session by repo.session.collectAsStateWithLifecycle()
    if (session == null) {
        val vm = viewModel { LoginViewModel(repo) }
        LoginScreen(vm)
    } else {
        ModuleHome(repo)
    }
}
