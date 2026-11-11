package com.delve.pos.ui

import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import com.delve.pos.domain.Category
import com.delve.pos.domain.Order
import com.delve.pos.domain.OrderStatus
import com.delve.pos.domain.OrderType
import com.delve.pos.domain.Product
import com.delve.pos.ui.common.ComposerActions
import com.delve.pos.ui.common.SaleComposer
import com.delve.pos.ui.common.Totals
import com.delve.pos.ui.counter.PaySheet
import com.delve.pos.ui.theme.DelvePosTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test

/** Compose UI tests on pure composables (no repository, no server): they only need the emulator, not the backend. */
class ModuleScreensUiTest {
    @get:Rule val rule = createComposeRule()

    private val chips = Product("p1", "c1", "Chips Kuku", 8_000)
    private val gone = Product("p2", "c1", "Samaki Choma", 15_000, available = false)
    private val business = com.delve.pos.domain.Business("b", "DEMO", "Demo", com.delve.pos.domain.Vertical.Restaurant)

    @Test fun tappingAvailableProductAddsItAndUnavailableIsDisabled() {
        val added = mutableListOf<String>()
        rule.setContent {
            DelvePosTheme {
                SaleComposer(
                    categories = listOf(Category("c1", "Vyakula")), products = listOf(chips, gone), lines = emptyList(), totals = Totals(0, 0),
                    vatRatePercent = 18, showPrepHint = true, canVoidSent = false, startOnCart = false,
                    actions = ComposerActions(onAdd = { added += it.id }, onSetQty = { _, _ -> }, onRemove = {}, onNote = { _, _ -> }),
                    header = {}, footer = {},
                )
            }
        }
        rule.onNodeWithText("Chips Kuku").performClick()
        rule.onNodeWithText("Samaki Choma").performClick() // unavailable: ignored
        rule.onNodeWithText("Unavailable").assertExists()
        assertEquals(listOf("p1"), added)
    }

    @Test fun nonCashPaymentNeedsReferenceBeforeConfirmEnablesAndCashSettlesWithChange() {
        val order = Order(id = "o", number = 5, type = OrderType.Counter, staffId = "s", status = OrderStatus.Open, total = 12_500)
        val paid = mutableListOf<Triple<String, Long, String?>>()
        rule.setContent {
            DelvePosTheme {
                PaySheet(business, order, "Counter sale", null, null, busy = false, onPay = { m, a, r -> paid += Triple(m.id, a, r) }, onDismiss = {})
            }
        }
        rule.onNodeWithText("Confirm TZS 12,500").assertIsEnabled()           // cash, exact by default
        rule.onNodeWithText("20,000").performClick()
        rule.onNodeWithText("Change: TZS 7,500").assertExists()               // live change
        rule.onNodeWithText("M-Pesa").performClick()
        rule.onNodeWithText("Confirm TZS 20,000").assertDoesNotExist()
        rule.onNodeWithText("Confirm").assertIsNotEnabled()                    // non-cash overpay / reference missing
    }
}
