package com.delve.pos.ui.common

import androidx.compose.material3.SnackbarHostState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.platform.LocalResources

/** Shows every [UiMessage] of the runner as a snackbar (latest wins; a newer message replaces the visible one). */
@Composable
fun CollectMessages(runner: CommandRunner, snackbar: SnackbarHostState) {
    val resources = LocalResources.current
    LaunchedEffect(runner) {
        runner.messages.collect { m ->
            snackbar.currentSnackbarData?.dismiss()
            snackbar.showSnackbar(resources.getString(m.res, *m.args.toTypedArray()))
        }
    }
}
