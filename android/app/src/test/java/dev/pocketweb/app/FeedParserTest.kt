package dev.pocketweb.app

import org.junit.Assert.*
import org.junit.Test
import java.io.File
import java.nio.file.Files

class FeedParserTest {
    private val id = "ab".repeat(32)
    private val base = "https://pocketweb.party/s/$id/"
    private fun feed(items: String) = """<?xml version="1.0"?><rss version="2.0"><channel><title>Maya's garden</title><description>x</description><link>$base</link>$items</channel></rss>"""
    private fun item(title: String, link: String, desc: String = "Text", extra: String = "") = "<item><title>$title</title><link>$link</link><guid>g</guid><description>$desc</description>$extra</item>"

    @Test fun postsComeNewestFirstWithDatePhotoAndLinkOnTheSite() {
        val xml = feed(
            item("Home", base) + item("Old", base + "pages/post-1.html", "Old words", "<category>post</category><pubDate>Fri, 11 Dec 2026 15:00:00 +0000</pubDate>") +
            item("New", "/pages/post-2.html", "New words", "<category>post</category><pubDate>Sat, 12 Dec 2026 09:30:00 +0000</pubDate><enclosure url=\"/media/one.jpg\" length=\"0\" type=\"image/jpeg\"/>")
        )
        val out = FeedParser.parse(xml, base)!!
        assertEquals("Maya's garden", out.getString("title"))
        val posts = out.getJSONArray("posts")
        assertEquals(2, posts.length())
        assertEquals("New", posts.getJSONObject(0).getString("title"))
        assertEquals(base + "pages/post-2.html", posts.getJSONObject(0).getString("link"))
        assertEquals(base + "media/one.jpg", posts.getJSONObject(0).getString("image"))
        assertEquals(1797067800L, posts.getJSONObject(0).getLong("at"))
        assertTrue(posts.getJSONObject(0).getLong("at") > posts.getJSONObject(1).getLong("at"))
        assertEquals("", posts.getJSONObject(1).getString("image"))
    }

    @Test fun aPostWithSeveralPhotosSaysHowMany() {
        // The engine lists the newest last.
        val xml = feed(item("One", base + "pages/post-1.html", "Words", "<category>post</category>") + item("Three", base + "pages/post-3.html", "Words", "<category>post</category><category>photos 3</category>"))
        val posts = FeedParser.parse(xml, base)!!.getJSONArray("posts")
        assertEquals(3, posts.getJSONObject(0).getInt("photos"))
        assertFalse(posts.getJSONObject(1).has("photos"))
    }

    @Test fun everyPhotoOfAPostIsListedOnceAndOnlyFromTheSite() {
        val xml = feed(item("Two", base + "pages/post-2.html", "Words", "<category>post</category><category>photos 2</category><enclosure url=\"/media/a.jpg\" length=\"0\" type=\"image/jpeg\"/>" +
            "<media:content url=\"/media/a.jpg\" medium=\"image\"/><media:content url=\"/media/b.jpg\" medium=\"image\"/><media:content url=\"/media/a.jpg\" medium=\"image\"/><media:content url=\"https://evil.example/c.jpg\" medium=\"image\"/>"))
        val post = FeedParser.parse(xml.replace("<rss version=\"2.0\">", "<rss version=\"2.0\" xmlns:media=\"http://search.yahoo.com/mrss/\">"), base)!!.getJSONArray("posts").getJSONObject(0)
        assertEquals(2, post.getInt("photos"))
        assertEquals(listOf(base + "media/a.jpg", base + "media/b.jpg"), (0 until post.getJSONArray("images").length()).map { post.getJSONArray("images").getString(it) })
    }

    @Test fun pagesAreNotPosts() {
        val posts = FeedParser.parse(feed(item("Home", base) + item("About", base + "pages/about.html")), base)!!.getJSONArray("posts")
        assertEquals(0, posts.length())
    }

    @Test fun longNamesEndAtAWordNeverMidWord() {
        assertEquals("Maya's garden", FeedParser.cut("  Maya's garden ", 40))
        val cut = FeedParser.cut("Personal blog where I can write and share things", 40)
        assertEquals("Personal blog where I can write and\u2026", cut)
        assertTrue(cut.length <= 40)
        assertEquals(40, FeedParser.cut("x".repeat(60), 40).length)
    }

    @Test fun linksAndPhotosOutsideTheSiteAreDropped() {
        assertNull(FeedParser.sameSite("https://evil.example/", base))
        assertNull(FeedParser.sameSite("https://pocketweb.party/s/" + "cd".repeat(32) + "/pages/a.html", base))
        assertNull(FeedParser.sameSite("javascript:alert(1)", base))
        assertNull(FeedParser.sameSite("//evil.example/x", base))
        assertNull(FeedParser.sameSite(base + "../x.html", base))
        val xml = feed(item("Hi", "https://evil.example/a", "x", "<category>post</category>") + item("Ok", base + "pages/a.html", "x", "<category>post</category><enclosure url=\"https://evil.example/a.jpg\" type=\"image/jpeg\"/>"))
        val posts = FeedParser.parse(xml, base)!!.getJSONArray("posts")
        assertEquals(1, posts.length())
        assertEquals("", posts.getJSONObject(0).getString("image"))
    }

    @Test fun textIsPlainOneLineAndCapped() {
        val long = "x".repeat(2000)
        val xml = feed(item("Line\nbreak &lt;b&gt;bold&lt;/b&gt;‮", base + "pages/a.html", long, "<category>post</category>"))
        val post = FeedParser.parse(xml, base)!!.getJSONArray("posts").getJSONObject(0)
        assertEquals("Line break <b>bold</b>", post.getString("title"))
        assertEquals(1200, post.getString("text").length)
    }

    @Test fun countsAndSizesAreCapped() {
        val many = (1..40).joinToString("") { item("P$it", base + "pages/p$it.html", "t", "<category>post</category>") }
        assertEquals(FeedParser.MAX_POSTS, FeedParser.parse(feed(many), base)!!.getJSONArray("posts").length())
        assertNull(FeedParser.parse(feed("<!-- " + "x".repeat(FeedParser.MAX_BYTES) + " -->"), base))
    }

    @Test fun entitiesDoctypesAndNonFeedsAreRefused() {
        assertNull(FeedParser.parse("""<?xml version="1.0"?><!DOCTYPE rss [<!ENTITY a "aaaa">]>""" + feed(item("&a;", base + "x.html")).substringAfter("?>"), base))
        assertNull(FeedParser.parse("<html><body>No feed</body></html>", base))
        assertNull(FeedParser.parse("not xml at all", base))
    }

    @Test fun aSiteIsReadOnceInThirtyMinutesAndKeepsItsPostsWhenAway() {
        val root = Files.createTempDirectory("following").toFile()
        var reads = 0
        var away = false
        val get = { url: String, _: Int ->
            reads++
            if (away) 503 to ByteArray(0) else 200 to feed(item("Hi", base + "pages/post-1.html", "Hello there", "<category>post</category><pubDate>Fri, 11 Dec 2026 15:00:00 +0000</pubDate>")).toByteArray()
        }
        val thumb = { _: ByteArray -> null as ByteArray? }
        val followed = Following.follow(root, id, 1000, get, thumb)
        assertEquals(id, followed.getString("followed"))
        assertEquals(1, reads)
        assertTrue(Following.follow(root, id, 1000, get, thumb).has("error"))
        Following.refresh(root, 1000 + 1799, get, thumb)
        assertEquals(1, reads)
        away = true
        val view = Following.refresh(root, 1000 + 1800, get, thumb)
        assertEquals(2, reads)
        val site = view.getJSONArray("sites").getJSONObject(0)
        assertTrue(site.getBoolean("away"))
        assertEquals(1000L, site.getLong("seen"))
        assertEquals("Hello there", view.getJSONArray("posts").getJSONObject(0).getString("text"))
        assertTrue(view.getJSONArray("posts").getJSONObject(0).getBoolean("away"))
        val gone = Following.unfollow(root, id)
        assertEquals(0, gone.getJSONArray("posts").length())
        root.deleteRecursively()
    }

    @Test fun theListIsCappedAndASiteThatIsNotThereIsNotAdded() {
        val root = Files.createTempDirectory("following").toFile()
        val ok = { _: String, _: Int -> 200 to feed(item("Hi", base + "pages/a.html", "x", "<category>post</category>")).toByteArray() }
        val thumb = { _: ByteArray -> null as ByteArray? }
        File(root, "following.json").writeText((1..Following.CAP).joinToString(",", "[", "]") { """{"id":"${"%064x".format(it)}"}""" })
        assertTrue(Following.follow(root, id, 1, ok, thumb).getString("error").contains("100"))
        File(root, "following.json").delete()
        assertTrue(Following.follow(root, id, 1, { _, _ -> 404 to ByteArray(0) }, thumb).has("error"))
        assertTrue(Following.follow(root, id, 1, { _, _ -> null }, thumb).has("error"))
        assertEquals(0, Following.view(root).getJSONArray("sites").length())
        assertTrue(Following.follow(root, "nope", 1, ok, thumb).has("error"))
        root.deleteRecursively()
    }
}
