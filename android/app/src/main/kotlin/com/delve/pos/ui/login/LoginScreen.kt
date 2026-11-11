package com.delve.pos.ui.login

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.key.utf16CodePoint
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.Image
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.delve.pos.R
import com.delve.pos.ui.theme.ThemePickerDialog
import com.delve.pos.ui.theme.accentButtonColors

@Composable
fun LoginScreen(vm: LoginViewModel) {
    val expired by vm.sessionExpired.collectAsStateWithLifecycle()
    val keyboard = LocalSoftwareKeyboardController.current
    val focusManager = LocalFocusManager.current
    var pickTheme by rememberSaveable { mutableStateOf(false) }
    if (pickTheme) ThemePickerDialog(onDismiss = { pickTheme = false })
    Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).safeDrawingPadding().imePadding(), contentAlignment = Alignment.TopCenter) {
        Column(
            Modifier.widthIn(max = 420.dp).fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 16.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Image(painterResource(R.drawable.ic_delve_mark), contentDescription = null, modifier = Modifier.height(56.dp))
            Text(stringResource(R.string.app_name), style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Text(stringResource(R.string.login_title), style = MaterialTheme.typography.headlineMedium)

            if (expired) Notice(stringResource(R.string.session_expired), warn = true)

            OutlinedTextField(
                value = vm.businessCode, onValueChange = { vm.businessCode = it.uppercase().take(12) },
                label = { Text(stringResource(R.string.field_business_code)) }, singleLine = true,
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Characters, imeAction = ImeAction.Next),
                modifier = Modifier.fillMaxWidth(),
            )
            OutlinedTextField(
                value = vm.username, onValueChange = { vm.username = it.trim() },
                label = { Text(stringResource(R.string.field_username)) }, singleLine = true,
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.None, autoCorrectEnabled = false, imeAction = ImeAction.Done),
                keyboardActions = KeyboardActions(onDone = { keyboard?.hide(); focusManager.clearFocus() }),
                modifier = Modifier.fillMaxWidth(),
            )

            PinField(vm.pin, onDigit = { keyboard?.hide(); vm.onDigit(it) }, onBackspace = vm::onBackspace, onSubmit = { if (vm.canSubmit) vm.submit() })
            PinPad(onDigit = { keyboard?.hide(); vm.onDigit(it) }, onBackspace = vm::onBackspace, enabled = !vm.busy)

            Button(
                onClick = { vm.submit() }, enabled = vm.canSubmit,
                modifier = Modifier.fillMaxWidth().height(56.dp), colors = accentButtonColors(), shape = MaterialTheme.shapes.large,
            ) {
                if (vm.busy) {
                    CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp, color = MaterialTheme.colorScheme.onPrimary)
                    Spacer(Modifier.size(10.dp))
                    Text(stringResource(R.string.signing_in))
                } else Text(stringResource(R.string.action_sign_in), style = MaterialTheme.typography.titleMedium)
            }

            // Below the pad on purpose: appearing/disappearing must not move the keys under the user's thumb.
            vm.error?.let { Notice(errorText(it), warn = false) }

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                TextButton(onClick = { pickTheme = true }, modifier = Modifier.height(48.dp)) { Text(stringResource(R.string.theme_title)) }
                TextButton(onClick = { vm.showAdvanced = !vm.showAdvanced }, modifier = Modifier.height(48.dp)) {
                    Text(stringResource(R.string.advanced))
                }
            }
            if (vm.showAdvanced) {
                OutlinedTextField(
                    value = vm.serverUrl, onValueChange = { vm.serverUrl = it.trim() },
                    label = { Text(stringResource(R.string.field_server_url)) }, singleLine = true,
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.None, autoCorrectEnabled = false, keyboardType = androidx.compose.ui.text.input.KeyboardType.Uri),
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }

    vm.unsyncedCount?.let { count ->
        AlertDialog(
            onDismissRequest = vm::dismissUnsynced,
            title = { Text(stringResource(R.string.unsynced_title)) },
            text = { Text(stringResource(R.string.unsynced_body, count)) },
            confirmButton = {
                TextButton(onClick = { vm.submit(discardUnsynced = true) }) {
                    Text(stringResource(R.string.action_discard_and_sign_in), color = MaterialTheme.colorScheme.error)
                }
            },
            dismissButton = { TextButton(onClick = vm::dismissUnsynced) { Text(stringResource(R.string.action_cancel)) } },
        )
    }
}

@Composable
private fun errorText(e: LoginError): String = when (e) {
    LoginError.FieldsRequired -> stringResource(R.string.err_fields_required)
    LoginError.InvalidCredentials -> stringResource(R.string.err_invalid_credentials)
    LoginError.RateLimited -> stringResource(R.string.err_rate_limited)
    LoginError.Offline -> stringResource(R.string.err_offline)
    LoginError.InvalidUrl -> stringResource(R.string.err_invalid_url)
    is LoginError.Server -> stringResource(R.string.err_server, e.message)
}

@Composable
private fun Notice(text: String, warn: Boolean) {
    val container = if (warn) MaterialTheme.colorScheme.tertiaryContainer else MaterialTheme.colorScheme.errorContainer
    val content = if (warn) MaterialTheme.colorScheme.onTertiaryContainer else MaterialTheme.colorScheme.onErrorContainer
    Text(
        text, color = content, style = MaterialTheme.typography.bodyMedium, textAlign = TextAlign.Center,
        modifier = Modifier.fillMaxWidth().background(container, MaterialTheme.shapes.medium).padding(12.dp),
    )
}

/** PIN is 4–8 digits: a labelled field (digits masked, Show/Hide) fed by the pad below or a hardware keyboard. */
@Composable
private fun PinField(pin: String, onDigit: (Char) -> Unit, onBackspace: () -> Unit, onSubmit: () -> Unit) {
    var visible by remember { mutableStateOf(false) }
    var focused by remember { mutableStateOf(false) }
    val focus = remember { FocusRequester() }
    val label = stringResource(R.string.field_pin)
    val color = if (focused) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(
            "$label · ${pin.length}/8", style = MaterialTheme.typography.labelMedium,
            color = if (focused) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Row(
            Modifier.fillMaxWidth().height(56.dp)
                .border(if (focused) 2.dp else 1.dp, color, MaterialTheme.shapes.small)
                .focusRequester(focus).onFocusChanged { focused = it.isFocused }
                .onKeyEvent { e ->
                    if (e.type != KeyEventType.KeyDown) return@onKeyEvent false
                    val c = e.utf16CodePoint.toChar()
                    when {
                        c in '0'..'9' -> { onDigit(c); true }
                        e.key == Key.Backspace || e.key == Key.Delete -> { onBackspace(); true }
                        e.key == Key.Enter || e.key == Key.NumPadEnter -> { onSubmit(); true }
                        else -> false
                    }
                }
                .focusable().clickable { focus.requestFocus() }
                .padding(start = 16.dp).semantics { contentDescription = "$label: ${pin.length}" },
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                if (pin.isEmpty()) "••••" else if (visible) pin else "•".repeat(pin.length),
                style = MaterialTheme.typography.headlineSmall, letterSpacing = 4.sp,
                color = if (pin.isEmpty()) MaterialTheme.colorScheme.outlineVariant else MaterialTheme.colorScheme.onSurface,
                modifier = Modifier.weight(1f),
            )
            TextButton(onClick = { visible = !visible }) { Text(stringResource(if (visible) R.string.pin_hide else R.string.pin_show)) }
        }
    }
}

@Composable
private fun PinPad(onDigit: (Char) -> Unit, onBackspace: () -> Unit, enabled: Boolean) {
    val rows = listOf("123", "456", "789")
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        rows.forEach { row ->
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                row.forEach { d -> PadKey(d.toString(), enabled) { onDigit(d) } }
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Spacer(Modifier.size(width = 88.dp, height = 56.dp))
            PadKey("0", enabled) { onDigit('0') }
            val del = stringResource(R.string.pin_delete)
            FilledTonalButton(
                onClick = onBackspace, enabled = enabled, shape = MaterialTheme.shapes.large,
                modifier = Modifier.size(width = 88.dp, height = 56.dp).semantics { contentDescription = del },
                contentPadding = ButtonDefaults.TextButtonContentPadding,
            ) { Text("⌫", style = MaterialTheme.typography.titleLarge) }
        }
    }
}

@Composable
private fun PadKey(label: String, enabled: Boolean, onClick: () -> Unit) {
    FilledTonalButton(
        onClick = onClick, enabled = enabled, shape = MaterialTheme.shapes.large,
        modifier = Modifier.size(width = 88.dp, height = 56.dp), contentPadding = ButtonDefaults.TextButtonContentPadding,
    ) { Text(label, style = MaterialTheme.typography.titleLarge) }
}
