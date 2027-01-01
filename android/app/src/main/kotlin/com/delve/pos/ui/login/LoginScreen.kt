package com.delve.pos.ui.login

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.key.utf16CodePoint
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.delve.pos.R
import com.delve.pos.domain.Mate
import com.delve.pos.ui.common.BusyButton
import com.delve.pos.ui.common.ConfirmDialog
import com.delve.pos.ui.common.Field
import com.delve.pos.ui.common.Initials
import com.delve.pos.ui.common.Keypad
import com.delve.pos.ui.common.PosCard
import com.delve.pos.ui.common.SecondaryButton
import com.delve.pos.ui.common.TouchTarget
import com.delve.pos.ui.home.Wordmark
import com.delve.pos.ui.home.labelRes
import com.delve.pos.ui.theme.ThemePickerDialog

/** Sign-in on a shared device: tap your own box, type your PIN. Without kept names: business code, username and PIN (see [SignIn]). */
@Composable
fun LoginScreen(vm: LoginViewModel) {
    val expired by vm.sessionExpired.collectAsStateWithLifecycle()
    var pickTheme by rememberSaveable { mutableStateOf(false) }
    val page = vm.page
    BackHandler(enabled = page.canReturn) { vm.turn(page.everyone()) }
    Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).safeDrawingPadding().imePadding(), contentAlignment = Alignment.TopCenter) {
        when (val step = page.step) {
            is SignInStep.People -> People(vm, step.people, expired, onTheme = { pickTheme = true })
            is SignInStep.Pin -> Sides(
                about = {
                    Everyone(vm)
                    if (expired) Notice(stringResource(R.string.session_expired), warn = true)
                    Person(step.person)
                },
                pin = { PinEntry(vm) },
            )
            SignInStep.Fields -> Sides(
                about = { Who(vm, expired) },
                pin = {
                    PinEntry(vm)
                    if (!page.canReturn) Text(stringResource(R.string.login_team_hint), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    More(vm, onTheme = { pickTheme = true })
                },
            )
        }
    }

    if (pickTheme) ThemePickerDialog(onDismiss = { pickTheme = false })
    vm.unsyncedCount?.let { count ->
        ConfirmDialog(
            title = stringResource(R.string.unsynced_title), text = stringResource(R.string.unsynced_body, count),
            confirmLabel = stringResource(R.string.action_discard_and_sign_in), danger = true,
            onConfirm = { vm.submit(discardUnsynced = true) }, onDismiss = vm::dismissUnsynced,
        )
    }
}

/** Who on top and the PIN below; side by side when the screen is wider than it is high. */
@Composable
private fun Sides(about: @Composable ColumnScope.() -> Unit, pin: @Composable ColumnScope.() -> Unit) {
    val gap = Arrangement.spacedBy(12.dp)
    BoxWithConstraints(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
        if (maxWidth > maxHeight && maxWidth >= 600.dp) Row(Modifier.widthIn(max = 960.dp).padding(horizontal = 24.dp), horizontalArrangement = Arrangement.spacedBy(40.dp)) {
            Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(vertical = 24.dp), verticalArrangement = gap, content = about)
            Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(vertical = 24.dp), verticalArrangement = gap, content = pin)
        } else Column(Modifier.widthIn(max = 420.dp).verticalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 12.dp), verticalArrangement = gap) { about(); pin() }
    }
}

/** One box per person, waiters first. "Someone else" stays in sight below a long list. */
@Composable
private fun People(vm: LoginViewModel, people: List<Mate>, expired: Boolean, onTheme: () -> Unit) {
    val t = MaterialTheme.typography
    val side = Modifier.padding(horizontal = 20.dp)
    Column(Modifier.widthIn(max = 880.dp).fillMaxSize().padding(vertical = 12.dp)) {
        Row(side.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.weight(1f)) { Wordmark(16.dp) }
            TextButton(onClick = onTheme, modifier = Modifier.heightIn(min = TouchTarget)) { Text(stringResource(R.string.theme_title)) }
        }
        Business(vm, side)
        if (expired) Notice(stringResource(R.string.session_expired), warn = true, side.padding(top = 12.dp))
        Text(stringResource(R.string.login_who), side.padding(top = 20.dp, bottom = 10.dp), style = t.headlineMedium)
        LazyVerticalGrid(
            columns = GridCells.Adaptive(150.dp), modifier = Modifier.weight(1f), contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = 2.dp, bottom = 16.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            items(people, key = { it.username }) { p ->
                PosCard(Modifier.heightIn(min = 76.dp), onClick = { vm.turn(vm.page.pick(p)) }, padding = 12.dp, arrangement = Arrangement.Center) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Initials(p.name, 44.dp)
                        Column {
                            Text(p.name, style = t.titleMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                            Text(stringResource(p.role.labelRes()), style = t.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                }
            }
        }
        SecondaryButton(stringResource(R.string.login_other), { vm.turn(vm.page.someoneElse()) }, side.fillMaxWidth().padding(top = 8.dp))
    }
}

/** The kept business, and the way to another one. */
@Composable
private fun Business(vm: LoginViewModel, modifier: Modifier = Modifier) {
    val kept = vm.page.kept ?: return
    Row(modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(kept.name, style = MaterialTheme.typography.titleLarge, maxLines = 2, overflow = TextOverflow.Ellipsis)
            Text(kept.code, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        TextButton(onClick = { vm.turn(vm.page.changeCode()) }, modifier = Modifier.heightIn(min = TouchTarget)) { Text(stringResource(R.string.login_change)) }
    }
}

@Composable
private fun Everyone(vm: LoginViewModel) {
    TextButton(onClick = { vm.turn(vm.page.everyone()) }, modifier = Modifier.heightIn(min = TouchTarget), contentPadding = PaddingValues(end = 12.dp)) {
        Icon(Icons.AutoMirrored.Filled.ArrowBack, null, Modifier.padding(end = 8.dp))
        Text(stringResource(R.string.login_everyone))
    }
}

@Composable
private fun Person(p: Mate) {
    Row(Modifier.padding(bottom = 4.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
        Initials(p.name, 60.dp)
        Column {
            Text(p.name, style = MaterialTheme.typography.headlineMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
            Text(stringResource(p.role.labelRes()), style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

/** Typed sign-in: the business code unless it is the kept one, and the username. */
@Composable
private fun Who(vm: LoginViewModel, expired: Boolean) {
    val page = vm.page
    val keyboard = LocalSoftwareKeyboardController.current
    val focusManager = LocalFocusManager.current
    if (page.canReturn) Everyone(vm) else Wordmark(18.dp, Modifier.padding(top = 12.dp, bottom = 4.dp))
    if (expired) Notice(stringResource(R.string.session_expired), warn = true)
    if (page.known) Business(vm) else {
        Text(stringResource(R.string.login_title), style = MaterialTheme.typography.headlineMedium)
        val code = remember { FocusRequester() }
        if (page.canReturn && page.code.isEmpty()) LaunchedEffect(Unit) { code.requestFocus() } // "Change" was tapped
        Field(
            page.code, { vm.type(vm.page.copy(code = it.uppercase().take(12))) }, stringResource(R.string.field_business_code),
            Modifier.fillMaxWidth().focusRequester(code).onFocusChanged { vm.type(vm.page.copy(typingCode = it.hasFocus)) },
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Characters, imeAction = ImeAction.Next),
        )
    }
    Field(
        page.username, { vm.type(vm.page.copy(username = it.trim())) }, stringResource(R.string.field_username), Modifier.fillMaxWidth(),
        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.None, autoCorrectEnabled = false, imeAction = ImeAction.Done),
        keyboardActions = KeyboardActions(onDone = { keyboard?.hide(); focusManager.clearFocus() }),
    )
    if (page.canReturn && !page.known) TextButton(onClick = vm::forgetTeam, contentPadding = PaddingValues(0.dp)) { Text(stringResource(R.string.login_forget)) }
}

/** The PIN with its pad and the button. The right PIN always works: wrong ones never lock anybody out. */
@Composable
private fun PinEntry(vm: LoginViewModel) {
    val keyboard = LocalSoftwareKeyboardController.current
    val onDigit = { d: Char -> keyboard?.hide(); vm.onDigit(d) }
    val wrong = vm.error == LoginError.WrongPin
    PinField(vm.pin, if (wrong) stringResource(R.string.err_wrong_pin) else null, grabFocus = vm.page.step is SignInStep.Pin, onDigit, vm::onBackspace, onSubmit = { if (vm.canSubmit) vm.submit() })
    Keypad(onKey = { onDigit(it.single()) }, onBackspace = vm::onBackspace)
    BusyButton(
        stringResource(if (vm.busy) R.string.signing_in else R.string.action_sign_in), { vm.submit() }, Modifier.widthIn(max = 420.dp).fillMaxWidth(),
        enabled = vm.busy || vm.canSubmit, busy = vm.busy,
    )
    // Below the pad on purpose: appearing/disappearing must not move the keys under the user's thumb.
    vm.error?.takeIf { !wrong }?.let { e ->
        val view = remember { BringIntoViewRequester() }
        LaunchedEffect(e) { view.bringIntoView() }
        Notice(errorText(e), warn = false, Modifier.bringIntoViewRequester(view))
    }
}

@Composable
private fun More(vm: LoginViewModel, onTheme: () -> Unit) {
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        TextButton(onClick = onTheme, modifier = Modifier.heightIn(min = TouchTarget)) { Text(stringResource(R.string.theme_title)) }
        TextButton(onClick = { vm.showAdvanced = !vm.showAdvanced }, modifier = Modifier.heightIn(min = TouchTarget)) { Text(stringResource(R.string.advanced)) }
    }
    if (vm.showAdvanced) Field(
        vm.page.server, { vm.type(vm.page.copy(server = it.trim())) }, stringResource(R.string.field_server_url), Modifier.fillMaxWidth(),
        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.None, autoCorrectEnabled = false, keyboardType = KeyboardType.Uri),
    )
}

@Composable
private fun errorText(e: LoginError): String = when (e) {
    LoginError.FieldsRequired -> stringResource(R.string.err_fields_required)
    LoginError.InvalidCredentials -> stringResource(R.string.err_invalid_credentials)
    LoginError.WrongPin -> stringResource(R.string.err_wrong_pin)
    LoginError.RateLimited -> stringResource(R.string.err_rate_limited)
    LoginError.Offline -> stringResource(R.string.err_offline)
    LoginError.InvalidUrl -> stringResource(R.string.err_invalid_url)
    is LoginError.Server -> stringResource(R.string.err_server, e.message)
}

@Composable
private fun Notice(text: String, warn: Boolean, modifier: Modifier = Modifier) {
    val c = MaterialTheme.colorScheme
    Text(
        text, color = if (warn) c.onTertiaryContainer else c.onErrorContainer, style = MaterialTheme.typography.bodyMedium,
        modifier = modifier.fillMaxWidth().background(if (warn) c.tertiaryContainer else c.errorContainer, MaterialTheme.shapes.small).padding(12.dp).semantics { liveRegion = LiveRegionMode.Polite },
    )
}

/** PIN is 4 to 8 digits: a dot per digit (or the digits, with Show), fed by the pad below or a hardware keyboard. [wrong] takes the place of the label. */
@Composable
private fun PinField(pin: String, wrong: String?, grabFocus: Boolean, onDigit: (Char) -> Unit, onBackspace: () -> Unit, onSubmit: () -> Unit) {
    val c = MaterialTheme.colorScheme
    val shape = MaterialTheme.shapes.small
    var visible by remember { mutableStateOf(false) }
    var focused by remember { mutableStateOf(false) }
    val focus = remember { FocusRequester() }
    val label = stringResource(R.string.field_pin)
    if (grabFocus) LaunchedEffect(Unit) { focus.requestFocus() } // only the PIN is missing: a hardware keyboard works at once
    Column(Modifier.widthIn(max = 420.dp).fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(
            wrong ?: label, style = MaterialTheme.typography.labelLarge, color = if (wrong != null) c.error else c.onSurfaceVariant,
            modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
        )
        Row(
            Modifier.fillMaxWidth().height(56.dp).background(c.surfaceContainerHighest, shape)
                .border(2.dp, if (wrong != null) c.error else if (focused) c.primary else Color.Transparent, shape)
                .focusRequester(focus).onFocusChanged { focused = it.isFocused }
                .onKeyEvent { e ->
                    if (e.type != KeyEventType.KeyDown) return@onKeyEvent false
                    val d = e.utf16CodePoint.toChar()
                    when {
                        d in '0'..'9' -> { onDigit(d); true }
                        e.key == Key.Backspace || e.key == Key.Delete -> { onBackspace(); true }
                        e.key == Key.Enter || e.key == Key.NumPadEnter -> { onSubmit(); true }
                        else -> false
                    }
                }
                .focusable().clickable { focus.requestFocus() }
                .padding(start = 18.dp, end = 4.dp).semantics { contentDescription = "$label: ${pin.length}" },
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (visible && pin.isNotEmpty()) Text(pin, Modifier.weight(1f), style = MaterialTheme.typography.headlineSmall, letterSpacing = 6.sp, maxLines = 1)
            else Row(Modifier.weight(1f), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                repeat(maxOf(4, pin.length)) { i ->
                    Box(Modifier.size(14.dp).then(if (i < pin.length) Modifier.background(c.onSurface, CircleShape) else Modifier.border(2.dp, c.outline, CircleShape)))
                }
            }
            TextButton(onClick = { visible = !visible }) { Text(stringResource(if (visible) R.string.pin_hide else R.string.pin_show)) }
        }
    }
}
