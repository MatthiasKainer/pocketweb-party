package dev.pocketweb.app

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class DirectoryLinkTest {
    private val ben = "ab".repeat(32)
    private val cy = "cd".repeat(32)
    private fun stats(n: Int, limit: Int, vararg sites: Pair<String, String>) = JSONObject().put("budget", JSONObject().put("brought", n).put("limit", limit)
        .put("sites", org.json.JSONArray(sites.map { JSONObject().put("id", it.first).put("link", it.second) })))

    @Test fun aNewlyCreditedSiteIsGivenByAddressAndShortNameAndTheFirstFriendIsMarked() {
        val before = stats(1, 6000, ben to "https://bensbikes.pocketweb.party/")
        val after = stats(2, 7000, cy to "https://pocketweb.party/s/$cy/", ben to "https://bensbikes.pocketweb.party/")
        // No short name: empty, so the phone names it by the title it reads, never by its address.
        assertEquals(Triple(cy, "", false), DirectoryLink.newlyBrought(before, after))
        assertEquals(Triple(ben, "bensbikes", true), DirectoryLink.newlyBrought(stats(0, 5000), stats(1, 6000, ben to "https://bensbikes.pocketweb.party/")))
    }

    @Test fun theGuestbookIsReadFromThePlanAndAssumedWhenThePlanCannotBeRead() {
        val root = java.nio.file.Files.createTempDirectory("dl").toFile()
        assertTrue(DirectoryLink.hasGuestbook(root))
        java.io.File(root, "live/.plan.json").apply { parentFile.mkdirs() }.writeText("""{"pages":[{"slug":"home"},{"slug":"guestbook"}]}""")
        assertTrue(DirectoryLink.hasGuestbook(root))
        java.io.File(root, "live/.plan.json").apply { parentFile.mkdirs() }.writeText("""{"pages":[{"slug":"home"}]}""")
        assertFalse(DirectoryLink.hasGuestbook(root))
    }

    @Test fun theCardIsReadFromThePublishedSiteOnly() {
        val root = java.nio.file.Files.createTempDirectory("card").toFile()
        assertEquals("{}", DirectoryLink.card(root).toString())
        java.io.File(root, "live/pages").mkdirs()
        java.io.File(root, "live/.plan.json").apply { parentFile.mkdirs() }.writeText("""{"title":"Bao Noodles","cover":"media/top-1.jpg","pages":[]}""")
        java.io.File(root, "live/style.css").writeText(":root{--bg:#F4EDFF;--ink:#37244c;--accent:#7045a0;--soft:#e1d3f4}\nbody{--bg:#000000}")
        // The home page's own background wins over the look's; a section rule does not count.
        java.io.File(root, "live/pages/home.css").writeText("body{--card-ink:#111111}\nbody{--pw-page-background:#fff8ee}\n#s1{--pw-accent-color:#ff0000}")
        // Home, then the pages its menu links; a page it does not link (a hidden one) is not read.
        java.io.File(root, "live/index.html").writeText("""<a href="/pages/book.html">Book</a><a href="tel:+4930123456">Call</a><a href="tel:+4930123456">Call again</a>""")
        java.io.File(root, "live/pages/book.html").writeText("""<form class="biz-form" method="post" action="/callback"><input id="d" name="date" type="date"><input type="hidden" name="kind" value="Reserve a table"></form><a class="biz-btn" href="https://wa.me/4930123456">W</a><a href="mailto:bao@noodles.example">Email the chair, Ann &amp; <b>Hale</b></a><a href="tel:0301111111">4th</a>""")
        java.io.File(root, "live/pages/prices.html").writeText("""<a href="tel:0000000000">example</a>""")
        val card = DirectoryLink.card(root)
        assertEquals("Bao Noodles", card.getString("title"))
        assertEquals("#fff8ee", card.getString("bg")); assertEquals("#37244c", card.getString("ink")); assertEquals("#7045a0", card.getString("accent"))
        val ways = card.getJSONArray("contact")
        assertEquals(3, ways.length())
        assertEquals(listOf("call:+4930123456", "whatsapp:4930123456", "email:bao@noodles.example"), (0 until 3).map { ways.getJSONObject(it).let { w -> w.getString("kind") + ":" + w.getString("to") } })
        assertEquals(listOf("Call", "W", "Email the chair, Ann & Hale"), (0 until 3).map { ways.getJSONObject(it).getString("label") })
        assertEquals("/pages/book.html", card.getString("form"))
        assertEquals("Reserve a table", card.getString("ask")); assertTrue(card.getBoolean("date"))
        // The fonts by name: the engine's defaults, the terminal layout's text, then the site's and the home page's own.
        assertEquals("serif" to "sans", card.getString("head") to card.getString("text"))
        java.io.File(root, "live/index.html").writeText("""<body data-layout="terminal"><a href="tel:+4930123456">Call</a>""")
        assertEquals("serif" to "mono", DirectoryLink.card(root).let { it.getString("head") to it.getString("text") })
        java.io.File(root, "live/.plan.json").apply { parentFile.mkdirs() }.writeText("""{"title":"Bao","design":{"font":"mono","styles":{"text.font":"classic"}},"pages":[{"slug":"home","styles":{"heading.font":"handwritten"}}]}""")
        assertEquals("handwritten" to "classic", DirectoryLink.card(root).let { it.getString("head") to it.getString("text") })
        assertFalse(DirectoryLink.card(root).has("ask"))
        assertEquals("media/top-1.jpg", card.getString("cover"))
        java.io.File(root, "live/.plan.json").apply { parentFile.mkdirs() }.writeText("""{"title":"x","cover":"../secret.jpg"}""")
        assertFalse(DirectoryLink.card(root).has("cover"))
        // The sign before the name as the pages show it: the engine's default without one, none when removed, else the owner's.
        assertEquals("✳", DirectoryLink.card(root).getString("mark"))
        java.io.File(root, "live/.plan.json").writeText("""{"title":"x","mark":""}""")
        assertFalse(DirectoryLink.card(root).has("mark"))
        java.io.File(root, "live/.plan.json").writeText("""{"title":"x","mark":"🛹"}""")
        assertEquals("🛹", DirectoryLink.card(root).getString("mark"))
        // The owner's name for the request and their date question come from the plan's row of the form's page, for the kind it shows.
        java.io.File(root, "live/index.html").writeText("""<a href="/pages/visit.html">Get a quote</a>""")
        java.io.File(root, "live/pages/visit.html").writeText("""<form class="biz-form" method="post" action="/callback"><input name="date" type="date"><input type="hidden" name="kind" value="Ask for a visit"></form>""")
        val row = { r: String -> java.io.File(root, "live/.plan.json").writeText("""{"title":"x","pages":[{"slug":"home","sections":[]},{"slug":"visit","sections":[{"kind":"text"},{"kind":"callback","rows":[$r]}]}]}"""); DirectoryLink.card(root) }
        row("""["Ask for a visit","Get a quote","Needed by"]""").let { assertEquals("Get a quote" to "Needed by", it.getString("ask_name") to it.getString("ask_date")) }
        row("""["Ask for a visit","","Needed by"]""").let { assertFalse(it.has("ask_name")); assertEquals("Needed by", it.getString("ask_date")) }
        row("""["Ask for a visit"]""").let { assertFalse(it.has("ask_name") || it.has("ask_date")) }
        // A row of another kind than the page shows (an unpublished change) gives no words.
        row("""["Order","Buy now"]""").let { assertFalse(it.has("ask_name")) }
    }

    @Test fun nothingIsNewWithoutAnEarlierCountOrWithoutMore() {
        assertNull(DirectoryLink.newlyBrought(null, stats(1, 6000, ben to "https://bensbikes.pocketweb.party/")))
        assertNull(DirectoryLink.newlyBrought(stats(1, 6000), stats(1, 6000)))
        assertNull(DirectoryLink.newlyBrought(stats(2, 7000), stats(1, 6000)))
    }
}
