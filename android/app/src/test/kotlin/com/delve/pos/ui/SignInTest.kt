package com.delve.pos.ui

import com.delve.pos.domain.KeptTeam
import com.delve.pos.domain.Mate
import com.delve.pos.domain.PosJson
import com.delve.pos.domain.Role
import com.delve.pos.domain.Snapshot
import com.delve.pos.ui.common.initials
import com.delve.pos.ui.login.SignIn
import com.delve.pos.ui.login.SignInStep
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** The sign-in page: whose boxes show, what a tap leaves to type, and which names stay on the device. */
class SignInTest {
    private val juma = Mate("Juma", "juma", Role.Waiter)
    private val asha = Mate("asha Mrisho", "asha", Role.Waiter)
    private val neema = Mate("Neema", "neema", Role.Cashier)
    private val moses = Mate("Moses", "moses", Role.Kitchen)
    private val team = KeptTeam("b1", "DEMO", "Demo", "https://delve.africa", listOf(moses, neema, juma, asha))
    private val page = SignIn("DEMO", "", "https://delve.africa", team)

    @Test fun boxesShowWaitersThenCashiersThenKitchenByName() {
        assertEquals(SignInStep.People(listOf(asha, juma, neema, moses)), page.step)
        assertFalse(page.canReturn)
    }

    @Test fun aTappedBoxLeavesOnlyThePinAndEveryoneLeadsBack() {
        val p = page.copy(username = "manager").pick(juma)
        assertEquals(SignInStep.Pin(juma), p.step)
        assertEquals("juma", p.user)
        assertTrue(p.canReturn)
        assertTrue(p.everyone().step is SignInStep.People)
    }

    @Test fun withoutKeptNamesThereAreTheThreeFieldsAndNothingToGoBackTo() {
        listOf(null, team.copy(people = emptyList())).forEach {
            val p = page.copy(kept = it, username = " manager ")
            assertEquals(SignInStep.Fields, p.step)
            assertFalse(p.known); assertFalse(p.canReturn)
            assertEquals("manager", p.user)
        }
    }

    @Test fun someoneElseGetsTheLastTypedNameUnlessThatPersonHasABox() {
        val p = page.copy(username = "manager").someoneElse()
        assertEquals(SignInStep.Fields, p.step)
        assertTrue(p.known) // the business stays at the top, only the name is asked
        assertEquals("manager", p.username)
        assertEquals("", page.copy(username = "JUMA").someoneElse().username)
    }

    @Test fun changingTheCodeHidesTheBoxesAndTheSameCodeBringsThemBack() {
        val p = page.changeCode()
        assertEquals("", p.code)
        assertEquals(SignInStep.Fields, p.step)
        assertTrue(p.canReturn)
        assertEquals(SignInStep.Fields, p.copy(code = "OTHER").step)
        assertEquals(SignInStep.Fields, p.copy(code = "DEMO", typingCode = true).step) // perhaps on the way to DEMO2
        assertTrue(p.copy(code = "demo ").step is SignInStep.People)
        assertEquals("DEMO", p.copy(code = "OTHER", typingCode = true).everyone().code)
        assertEquals(SignInStep.Fields, p.copy(code = "DEMO", kept = null).step) // the names were removed
    }

    @Test fun anotherServerIsAnotherBusiness() {
        assertEquals(SignInStep.Fields, page.copy(server = "https://test.delve.africa").step)
        assertTrue(page.copy(server = "https://delve.africa/").step is SignInStep.People)
    }

    @Test fun anEndedSessionAsksThatPersonForThePinIfTheyHaveABox() {
        assertEquals(SignInStep.Pin(neema), page.expired("Neema").step)
        assertTrue(page.expired("owner").step is SignInStep.People)
        assertEquals(SignInStep.Fields, page.copy(kept = null).expired("neema").step)
    }

    @Test fun keptNamesSurviveAnOlderServerButNotAnotherBusiness() {
        assertEquals(team.people, team.copy(people = emptyList()).with(null, team).people) // a server from before 0.8
        assertEquals(listOf(juma), team.with(listOf(juma), team).people)
        assertEquals(emptyList<Mate>(), team.with(emptyList(), team).people) // the last one left
        assertEquals(emptyList<Mate>(), KeptTeam("b2", "OTHER", "Other", team.server).with(null, team).people)
        assertEquals(emptyList<Mate>(), team.copy(people = emptyList()).with(null, null).people)
    }

    @Test fun teamComesFromTheSnapshotAndMayBeMissing() {
        val business = """"business":{"id":"b1","code":"DEMO","name":"Demo","vertical":"restaurant"}"""
        assertNull(PosJson.decodeFromString(Snapshot.serializer(), """{"seq":1,$business}""").team)
        assertEquals(listOf(juma), PosJson.decodeFromString(Snapshot.serializer(), """{"seq":1,$business,"team":[{"name":"Juma","username":"juma","role":"waiter"}]}""").team)
    }

    @Test fun initialsAreTheFirstAndLastName() {
        assertEquals(listOf("J", "AM", "AM", "?"), listOf("Juma", "Asha Mrisho", " asha  binti mrisho ", " ").map(::initials))
    }
}
