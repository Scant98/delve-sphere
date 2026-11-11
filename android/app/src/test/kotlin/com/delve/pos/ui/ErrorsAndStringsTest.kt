package com.delve.pos.ui

import com.delve.pos.R
import com.delve.pos.ui.common.KNOWN_ERROR_CODES
import com.delve.pos.ui.common.errorRes
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class ErrorsAndStringsTest {
    @Test fun everyKnownCodeHasItsOwnMessageAndUnknownFallsBack() {
        KNOWN_ERROR_CODES.forEach { assertNotEquals("no message for $it", R.string.err_cmd_generic, errorRes(it)) }
        assertEquals(R.string.err_cmd_generic, errorRes("something_new"))
        assertEquals(R.string.err_cmd_generic, errorRes(""))
        assertEquals(KNOWN_ERROR_CODES.size, KNOWN_ERROR_CODES.map(::errorRes).toSet().size) // distinct texts
    }

    private fun resDir(): File = listOf("src/main/res", "app/src/main/res").map(::File).first { it.isDirectory }

    private fun names(file: File): Set<String> =
        Regex("""<(?:string|plurals)\s+name="([a-z_0-9]+)"""").findAll(file.readText()).map { it.groupValues[1] }.toSet()

    @Test fun swahiliHasEveryEnglishString() {
        val res = resDir()
        val files = res.resolve("values").listFiles { f -> f.name.startsWith("strings") && f.extension == "xml" }!!.map { it.name }
        assertTrue(files.containsAll(listOf("strings_waiter.xml", "strings_counter.xml", "strings_kitchen.xml", "strings_common.xml")))
        files.forEach { name ->
            val sw = res.resolve("values-sw/$name")
            assertTrue("missing values-sw/$name", sw.exists())
            val missing = names(res.resolve("values/$name")) - names(sw)
            assertTrue("values-sw/$name lacks $missing", missing.isEmpty())
        }
    }
}
