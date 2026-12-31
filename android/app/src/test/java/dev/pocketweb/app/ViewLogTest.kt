package dev.pocketweb.app

import org.junit.Assert.*
import org.junit.Test
import java.nio.file.Files

class ViewLogTest {
    private val minute = 60_000L
    private fun root() = Files.createTempDirectory("views").toFile()

    @Test fun onlyPagesCount() {
        assertTrue(ViewLog.isPage("/")); assertTrue(ViewLog.isPage("/pages/about.html"))
        assertFalse(ViewLog.isPage("/feed.xml")); assertFalse(ViewLog.isPage("/media/one.jpg")); assertFalse(ViewLog.isPage("/media/clip.mp4")); assertFalse(ViewLog.isPage("/style.css"))
    }

    @Test fun theTitleIsOneLineOfPlainText() {
        assertEquals("Tom & Jerry <3", ViewLog.titleOf("<html><head><title>\n Tom &amp; Jerry\t&lt;3 </title></head>"))
        assertEquals("", ViewLog.titleOf("<html></html>"))
        assertEquals(80, ViewLog.titleOf("<title>" + "x".repeat(200) + "</title>").length)
    }

    @Test fun viewsOlderThanFifteenMinutesAreForgotten() {
        val r = root()
        ViewLog.record(r, "/", "Home", 0)
        ViewLog.record(r, "/pages/about.html", "About", 10 * minute)
        val at14 = ViewLog.recent(r, 14 * minute)
        assertEquals(2, at14.length())
        assertEquals("About", at14.getJSONObject(0).getString("title"))
        assertEquals(240L, at14.getJSONObject(0).getLong("age"))
        val at16 = ViewLog.recent(r, 16 * minute)
        assertEquals(1, at16.length())
        ViewLog.record(r, "/", "Home", 26 * minute)
        assertEquals(1, ViewLog.recent(r, 26 * minute).length())
        r.deleteRecursively()
    }

    @Test fun aPostOrTheRequestPageIsSaidOnceADayAndAtMostThreeADay() {
        val r = root()
        java.io.File(r, "last-plan.json").writeText("""{"pages":[{"slug":"home","sections":[]},{"slug":"posts","sections":[{"kind":"collection"}]},{"slug":"post-1","parent":"posts","sections":[]},
            {"slug":"post-2","parent":"posts","sections":[]},{"slug":"post-3","parent":"posts","sections":[]},{"slug":"order","sections":[{"kind":"callback"}]},{"slug":"about","sections":[{"kind":"prose"}]}]}""")
        // Worth saying: a post, a page with the request form. Not: Home, an ordinary page, a page that is not there.
        assertTrue(ViewLog.worth(r, "/pages/post-1.html")); assertTrue(ViewLog.worth(r, "/pages/order.html"))
        assertFalse(ViewLog.worth(r, "/")); assertFalse(ViewLog.worth(r, "/pages/about.html")); assertFalse(ViewLog.worth(r, "/pages/posts.html")); assertFalse(ViewLog.worth(r, "/pages/post-9.html"))
        assertFalse(ViewLog.notice(r, "/pages/about.html", false, "2026-12-12"))
        assertTrue(ViewLog.notice(r, "/pages/post-1.html", true, "2026-12-12"))
        // The same page again that day is not said again.
        assertFalse(ViewLog.notice(r, "/pages/post-1.html", true, "2026-12-12"))
        assertTrue(ViewLog.notice(r, "/pages/order.html", true, "2026-12-12"))
        assertTrue(ViewLog.notice(r, "/pages/post-2.html", true, "2026-12-12"))
        // Three in a day at most.
        assertFalse(ViewLog.notice(r, "/pages/post-3.html", true, "2026-12-12"))
        // A new day starts again.
        assertTrue(ViewLog.notice(r, "/pages/post-1.html", true, "2026-12-13"))
        r.deleteRecursively()
    }

    @Test fun theRecordIsCapped() {
        val r = root()
        for (i in 0 until 300) ViewLog.record(r, "/", "Home", i * 1000L)
        assertEquals(200, ViewLog.recent(r, 300_000).length())
        r.deleteRecursively()
    }
}
