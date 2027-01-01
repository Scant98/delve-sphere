package com.delve.pos.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.delve.pos.R
import com.delve.pos.data.PosRepository
import com.delve.pos.ui.common.BusyButton
import com.delve.pos.ui.home.ModuleHome
import com.delve.pos.ui.home.PosChrome
import com.delve.pos.ui.login.LoginScreen
import com.delve.pos.ui.login.LoginViewModel
import com.delve.pos.ui.print.KeepAwakeWhilePrinting

/** Logged out -> login; logged in -> module home. The session flow (Keystore-backed) is the single switch. */
@Composable
fun AppRoot(repo: PosRepository) {
    val session by repo.session.collectAsStateWithLifecycle()
    if (session == null) {
        val vm = viewModel { LoginViewModel(repo) }
        LoginScreen(vm)
    } else if (session?.accessPaused == true) {
        PosChrome(repo, session?.businessCode.orEmpty()) {
            Column(Modifier.fillMaxSize().padding(24.dp), verticalArrangement = Arrangement.Center) {
                Text(stringResource(R.string.access_paused))
                BusyButton(stringResource(R.string.action_try_again), repo::retryAccess, Modifier.padding(top = 16.dp))
            }
        }
    } else {
        KeepAwakeWhilePrinting()
        ModuleHome(repo)
    }
}
