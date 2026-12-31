package dev.pocketweb.app

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

/** A wish about one entry of a list changes that entry and no other. */
class ListRowsTest {
    private fun list(kind: String, rows: String) = JSONObject().put("kind", kind).put("rows", JSONArray(rows))
    private fun apply(section: JSONObject, call: String) = ListRows.apply(section, JSONObject(call)).toString()
    private val prices = list("prices", """[["Soup","","6 EUR"],["Bread","fresh","2 EUR"],["Beer","","4 EUR"]]""")

    @Test fun entriesAreAddedChangedAndRemovedByNumber() {
        assertEquals("""[["Soup","","7 EUR"],["Bread","fresh","2 EUR"],["Tea","hot","3 EUR"]]""",
            apply(prices, """{"change":{"1":{"price":"7 EUR"}},"remove":[3],"add":[["Tea","hot","3 EUR"]]}"""))
        assertEquals("""[["Soup","","6 EUR"],["Rye bread","fresh","2 EUR"],["Beer","","4 EUR"]]""", apply(prices, """{"change":{"2":["Rye bread"]}}"""))
    }
    @Test fun oneEntryWithoutTheOuterListAndEntriesWithNamesAreUnderstood() {
        val quotes = list("quotes", """[["Good.","Marta"]]""")
        val both = """[["Good.","Marta"],["Arr!","A pirate"]]"""
        assertEquals(both, apply(quotes, """{"add":["Arr!","A pirate"]}"""))
        assertEquals(both, apply(quotes, """{"add":[{"quote":"Arr!","who":"A pirate"}]}"""))
        assertEquals("the same entry twice", both, apply(quotes, """{"add":[["Good.","Marta"],["Arr!","A pirate"]]}"""))
    }
    @Test fun aListThatIsThereIsNotStartedTwice() {
        val page = JSONObject("""{"title":"Pub","pages":[{"slug":"home","title":"Home","heading":"Home","sections":[{"kind":"quotes","title":"What guests say","text":"","rows":[["Fine.","Marta"]]}]}]}""")
        val catalog = EditAgent.Catalog(page, "home", -1)
        val call = """{"tool":"add_section","page":"p1","kind":"quotes","title":"%s","add":[{"quote":"Arr!","who":"A pirate"}]}"""
        val same = catalog.resolve(JSONObject(call.format("what guests say")))
        assertEquals(setOf("tool", "page", "index", "rows"), same.keys().asSequence().toSet())
        assertEquals("""[["Fine.","Marta"],["Arr!","A pirate"]]""", same.getJSONArray("rows").toString())
        assertEquals("add_section", catalog.resolve(JSONObject(call.format("What pirates say"))).getString("tool"))
    }
    @Test fun aBlockThatIsNoListTakesNoEntries() {
        val catalog = EditAgent.Catalog(JSONObject("""{"title":"Pub","pages":[{"slug":"home","title":"Home","heading":"Home","sections":[]}]}"""), "home", -1)
        val entries = """"add":[{"question":"Why?","answer":"Because."}]"""
        val text = catalog.resolve(JSONObject("""{"tool":"add_section","page":"p1","kind":"text","title":"News","text":"We are open.",$entries}"""))
        assertEquals(setOf("tool", "page", "kind", "title", "text"), text.keys().asSequence().toSet())
        assertThrows(IllegalArgumentException::class.java) { catalog.resolve(JSONObject("""{"tool":"add_section","page":"p1","title":"News",$entries}""")) }
    }
    @Test fun aDayKeepsTheTimeNobodyMentioned() {
        val week = list("hours", """[["09:00","18:00","",""],["09:00","12:00","14:00","18:00"]]""")
        assertTrue(apply(week, """{"change":{"Monday":{"close":"14:00"}}}""").startsWith("""[["09:00","14:00","",""]"""))
        for (closed in listOf(""""closed"""", "{}", """{"closed":true}""", """{"closed":"closed"}"""))
            assertTrue(closed, apply(week, """{"change":{"Monday":$closed}}""").startsWith("""[["","","",""]"""))
        assertThrows("a time is not a closed day", IllegalArgumentException::class.java) { apply(week, """{"change":{"Monday":{"closed":"13:00"}}}""") }
        assertTrue(apply(week, """{"change":{"Tuesday":{"open":"10:00","close":"15:00"}}}""").contains("""["10:00","15:00","",""]"""))
    }
    @Test fun theNumberAfterTheLastEntryIsANewOne() {
        assertEquals("""[["Good.","Marta"],["Arr!","A pirate"]]""",
            apply(list("quotes", """[["Fine.","Marta"]]"""), """{"change":{"2":{"quote":"Arr!","who":"A pirate"},"1":{"quote":"Good."}}}"""))
    }
    @Test fun miscountedBracketsAreRead() {
        for (raw in listOf("""{"a":[{"b":"]"}]],"done":true}""", """{"done":true,"a":[{"b":"]"}}""", """{"a":[{"b":"]"}],"done":true}"""))
            assertEquals(raw, "]", AiEditPlanner.extractObject(raw).getJSONArray("a").getJSONObject(0).getString("b"))
        assertThrows(IllegalArgumentException::class.java) { AiEditPlanner.extractObject("""{"a":[{"b":"c"}""") }
    }
    @Test fun openingHoursGoByTheNameOfTheDay() {
        val week = list("hours", "[" + List(7) { """["09:00","17:00","",""]""" }.joinToString(",") + "]")
        val closed = JSONArray(apply(week, """{"change":{"Monday":[]}}"""))
        assertEquals("""["","","",""]""", closed.getJSONArray(0).toString())
        assertEquals("""["09:00","17:00","",""]""", closed.getJSONArray(1).toString())
        assertEquals(7, ListRows.apply(JSONObject().put("kind", "hours"), JSONObject("""{"change":{"Friday":{"open":"10:00","close":"12:00"}}}""")).length())
    }
    @Test fun whatDoesNotFitIsSaid() {
        for (call in listOf("""{"change":{"9":["x"]}}""", """{"change":{"1":{"price":"6 EUR"}}}""", """{"remove":["Soup"]}""", """{}""", """{"add":[["a","b","c","d"]]}""", """{"add":[{"dish":"Tea"}]}"""))
            assertThrows(call, IllegalArgumentException::class.java) { apply(prices, call) }
        assertThrows(IllegalArgumentException::class.java) { apply(JSONObject().put("kind", "text"), """{"add":[["a"]]}""") }
    }
}
