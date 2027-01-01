package com.delve.pos.ui.home

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import com.delve.pos.R
import com.delve.pos.data.PosRepository
import com.delve.pos.domain.Business
import com.delve.pos.domain.Module
import com.delve.pos.domain.Role
import com.delve.pos.ui.common.PosCard
import com.delve.pos.ui.counter.CounterScreen
import com.delve.pos.ui.kitchen.KitchenScreen
import com.delve.pos.ui.waiter.WaiterScreen

private const val ROUTE_MODULES = "modules"
private const val ROUTE_MODULE = "module/{id}"

/**
 * SPEC section 4: waiter -> waiter; cashier -> counter; kitchen -> kitchen; manager/owner -> all the business's modules;
 * accountant (web back-office only) and a role this build does not know -> none.
 */
fun visibleModules(role: Role, business: Business): List<Module> = when (role) {
    Role.Waiter -> listOf(Module.Waiter)
    Role.Cashier -> listOf(Module.Counter)
    Role.Kitchen -> listOf(Module.Kitchen)
    Role.Owner, Role.Manager -> business.modules
    Role.Accountant, Role.Unknown -> emptyList()
}.filter { it in business.modules }

/**
 * Router after login. One visible module -> shown directly; several (manager/owner) -> picker, then the module with a
 * back arrow. To add a module: add it to [Module], to [ModuleScreen] below and to the picker texts.
 */
@Composable
fun ModuleHome(repo: PosRepository) {
    val session by repo.session.collectAsStateWithLifecycle()
    val business by repo.business.collectAsStateWithLifecycle(initialValue = null)
    val team by repo.team.collectAsStateWithLifecycle()
    val staff = session?.staff ?: return
    val biz = business
    val nav = rememberNavController()

    if (biz == null) {
        PosChrome(repo, title = team?.name.orEmpty()) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    CircularProgressIndicator()
                    Text(stringResource(R.string.loading_business), color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
        return
    }

    val modules = visibleModules(staff.role, biz)
    when {
        modules.isEmpty() -> PosChrome(repo, biz.name) {
            Box(Modifier.fillMaxSize().padding(24.dp), contentAlignment = Alignment.Center) {
                Text(stringResource(R.string.no_modules), style = MaterialTheme.typography.bodyLarge, textAlign = TextAlign.Center, modifier = Modifier.widthIn(max = 480.dp))
            }
        }
        modules.size == 1 -> PosChrome(repo, biz.name) { ModuleScreen(modules.single(), repo) }
        else -> NavHost(nav, startDestination = ROUTE_MODULES) {
            composable(ROUTE_MODULES) {
                PosChrome(repo, biz.name) { ModulePicker(modules) { nav.navigate("module/${it.name}") } }
            }
            composable(ROUTE_MODULE) { entry ->
                val module = modules.firstOrNull { it.name == entry.arguments?.getString("id") }
                PosChrome(repo, biz.name, onBack = { nav.popBackStack() }) { if (module != null) ModuleScreen(module, repo) }
            }
        }
    }
}

/** The seam for the module engineers: each module is one screen taking only the repository. */
@Composable
fun ModuleScreen(module: Module, repo: PosRepository) = when (module) {
    Module.Waiter -> WaiterScreen(repo)
    Module.Counter -> CounterScreen(repo)
    Module.Kitchen -> KitchenScreen(repo)
}

@Composable
private fun ModulePicker(modules: List<Module>, onPick: (Module) -> Unit) {
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
        Column(Modifier.widthIn(max = 560.dp).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(stringResource(R.string.modules_title), style = MaterialTheme.typography.headlineMedium)
            modules.forEach { m ->
                PosCard(Modifier.fillMaxWidth(), onClick = { onPick(m) }, padding = 20.dp) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text(stringResource(m.titleRes()), style = MaterialTheme.typography.titleLarge)
                            Text(stringResource(m.descRes()), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
        }
    }
}

private fun Module.titleRes() = when (this) {
    Module.Waiter -> R.string.module_waiter; Module.Counter -> R.string.module_counter; Module.Kitchen -> R.string.module_kitchen
}

private fun Module.descRes() = when (this) {
    Module.Waiter -> R.string.module_waiter_desc; Module.Counter -> R.string.module_counter_desc; Module.Kitchen -> R.string.module_kitchen_desc
}
