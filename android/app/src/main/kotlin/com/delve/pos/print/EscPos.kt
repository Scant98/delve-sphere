package com.delve.pos.print

import java.io.ByteArrayOutputStream
import java.text.Normalizer

/** Turns [Line]s into the bytes receipt printers understand (ESC/POS). Pure, so it is tested without a printer. */
object EscPos {
    private const val ESC = 0x1B
    private const val GS = 0x1D

    fun encode(lines: List<Line>, columns: Int): ByteArray {
        val out = ByteArrayOutputStream()
        fun cmd(vararg b: Int) = b.forEach(out::write)
        cmd(ESC, '@'.code)
        for (l in lines) {
            cmd(ESC, 'a'.code, if (l.center) 1 else 0)
            cmd(ESC, 'E'.code, if (l.bold) 1 else 0)
            cmd(GS, '!'.code, if (l.big) 0x11 else if (l.tall) 0x01 else 0)
            wrap(plain(l.text), if (l.big) columns / 2 else columns).forEach { out.write(it.toByteArray(Charsets.US_ASCII)); cmd('\n'.code) }
        }
        cmd(ESC, 'E'.code, 0, GS, '!'.code, 0)
        repeat(4) { cmd('\n'.code) }
        cmd(GS, 'V'.code, 66, 0) // feed and cut; printers without a cutter ignore it
        return out.toByteArray()
    }

    /** Cheap printers only print plain ASCII safely. This also removes control characters, so a note can never carry a printer command. */
    fun plain(text: String): String = Normalizer.normalize(
        text.replace('×', 'x').replace('–', '-').replace('—', '-').replace('·', '-').replace('’', '\'').replace('‘', '\'')
            .replace('“', '"').replace('”', '"').replace("…", "...").replace('\u00A0', ' ').replace('\u202F', ' '),
        Normalizer.Form.NFD,
    ).filterNot { Character.getType(it) == Character.NON_SPACING_MARK.toInt() }.map { if (it == '\n' || it in ' '..'~') it else '?' }.joinToString("")

    /** Breaks at spaces where possible. Continuation lines keep the indent of the first one. */
    fun wrap(text: String, width: Int): List<String> = text.split('\n').flatMap { one ->
        val indent = one.takeWhile { it == ' ' }.take(width / 2)
        val out = mutableListOf<String>()
        var rest = one.trimEnd()
        while (rest.length > width) {
            val cut = rest.lastIndexOf(' ', width).takeIf { it > indent.length } ?: width
            out += rest.take(cut).trimEnd()
            rest = indent + rest.drop(cut).trimStart()
        }
        out + rest
    }
}
