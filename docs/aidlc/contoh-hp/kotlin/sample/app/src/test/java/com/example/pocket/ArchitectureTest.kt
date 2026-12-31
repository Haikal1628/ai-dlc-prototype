package com.example.pocket

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** Reads the table "File in, May import, Never imports" in docs/structure.md and refuses every source file that goes another way. */
class ArchitectureTest {
    private class Row(val from: List<String>, val uses: List<String>, val never: List<String>)

    private val app = ArchitectureTest::class.java.name.substringBeforeLast(".")
    private val rows = File("../docs/structure.md").readLines()
        .dropWhile { !it.startsWith("| File in |") }.drop(2).takeWhile { it.startsWith("|") }
        .map { line -> line.split("|").map { cell -> Regex("`([^`]+)`").findAll(cell).map { it.groupValues[1] }.toList() } }
        .map { Row(it[1], it[2], it[3]) }
    private val every = rows.single { it.from.isEmpty() }

    private val notCode = Regex(""""{3}[\s\S]*?"{3}|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])+'|/\*[\s\S]*?\*/|//[^\n]*""")
    private val packageLine = Regex("""^\s*package\s+([\w.]+).*""", RegexOption.MULTILINE)
    private val importLine = Regex("""(?:^|;)\s*import\s+(?:static\s+)?(\w+\.[\w.]*\w)""", RegexOption.MULTILINE)

    // A value may be called org or com (`org.name`), so behind those a class has to follow.
    private val fullName = Regex(
        """(?<![\w.])(?:(?:${Regex.escape(app)}|androidx?|dagger|kotlinx|okhttp3|retrofit2)\.[\w.]*\w|""" +
            """(?:com|dev|io|java|me|net|org)\.(?:[a-z]\w*\.)+[A-Z][\w.]*)""",
    )
    private val ownLook = Regex(
        """\bColor\(\s*(?:red\b|\d)|\d\.(?:sp|em)\b|""" +
            """\bColor\.(?:Black|DarkGray|Gray|LightGray|White|Red|Green|Blue|Yellow|Cyan|Magenta|hsl|hsv)\b""",
    )

    /** Whether a name is one of these or lies below it: `<name>` is the file's own feature, `<other>` any one name, `*` everything. */
    private fun List<String>.hold(name: String, feature: String = "[a-z0-9]+") = any {
        val place = it.replace(".", "\\.").replace("*", ".*").replace("<name>", feature).replace("<other>", "[A-Za-z0-9]+")
        Regex("$place(\\..*)?").matches(name)
    }

    private fun problems(path: String, text: String): List<String> {
        val code = text.replace(notCode, " ").replace("`", "")
        val place = packageLine.find(code)?.groupValues?.get(1).orEmpty()
        val name = path.substringAfterLast("/")
        val file = "$place.${name.substringBefore(".")}".removePrefix("$app.")
        val feature = Regex("""feature\.([a-z0-9]+)\..*""").matchEntire(file)?.groupValues?.get(1).orEmpty()
        val row = rows.firstOrNull { it.from.hold(file) } ?: return listOf("$path lies in no package of the table")
        val body = code.replace(packageLine, "")
        val used = importLine.findAll(body).map { it.groupValues[1] } + fullName.findAll(body).map { it.value }
        val wrong = used.distinct().filterNot {
            if (it.startsWith("$app.")) {
                row.uses.hold(it.removePrefix("$app."), feature)
            } else {
                !every.never.hold(it) && ((every.uses + row.uses).hold(it) || !row.never.hold(it))
            }
        }
        val problems = wrong.map { "$path may not use $it" }.toMutableList()
        if (!path.endsWith("/${place.replace(".", "/")}/$name")) problems += "$path is not in the folder of its package"
        if (!file.startsWith("ui.theme.") && ownLook.containsMatchIn(body)) problems += "$path has a colour or a text size of its own"
        return problems
    }

    @Test
    fun everyFileUsesOnlyWhatItMay() {
        val files = File("src").walk().filter { it.extension == "kt" || it.extension == "java" }
            .map { it.invariantSeparatorsPath to it.readText() }
            .filterNot { (path, _) -> path.startsWith("src/test") || path.startsWith("src/androidTest") }.toList()
        assertTrue("No source file below ${File("src").absolutePath}", files.isNotEmpty())
        assertEquals("", files.flatMap { (path, text) -> problems(path, text) }.joinToString("\n"))
    }
}
