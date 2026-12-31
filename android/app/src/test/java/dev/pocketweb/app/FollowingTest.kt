package dev.pocketweb.app

import org.junit.Assert.*
import org.junit.Test
import java.nio.file.Files

class FollowingTest {
    private val id = "ab".repeat(32)
    private val base = "https://pocketweb.party/s/$id/"
    private fun feed(vararg posts: Pair<String, String>) = """<?xml version="1.0"?><rss version="2.0"><channel><title>Maya's garden</title><description>x</description><link>$base</link>""" +
        "<item><title>About</title><link>${base}pages/about.html</link><guid>a</guid><description>About me</description></item>" +
        posts.joinToString("") { "<item><title>${it.second}</title><link>${base}pages/${it.first}.html</link><guid>${it.first}</guid><description>${it.second}</description><category>post</category></item>" } +
        "</channel></rss>"

    @Test fun aPostFirstSeenInALaterReadIsFreshAndPagesAreNeverPosts() {
        val root = Files.createTempDirectory("following").toFile()
        var body = feed("post-1" to "Old")
        val get = { _: String, _: Int -> 200 to body.toByteArray() }
        val first = Following.follow(root, id, 1000, get, { null }, "maya")
        assertEquals(1, first.getJSONArray("posts").length())
        // What was there when followed is not news: it counts as seen when it was posted (no date here).
        assertEquals(0L, first.getJSONArray("posts").getJSONObject(0).optLong("found"))
        body = feed("post-1" to "Old", "post-2" to "New")
        val early = Following.refresh(root, 1000 + 60, get, { null })
        assertEquals(0, early.getInt("checked"))
        assertEquals(Following.EVERY - 60, early.getLong("next"))
        // Refresh by hand reads again after five minutes, and says what is new.
        val asked = Following.refresh(root, 1000 + Following.ASKED, get, { null }, Following.ASKED)
        assertEquals(1, asked.getInt("checked"))
        val fresh = asked.getJSONArray("fresh")
        assertEquals(1, fresh.length())
        assertEquals("New", fresh.getJSONObject(0).getString("title"))
        assertEquals("Maya's garden", fresh.getJSONObject(0).getString("site_title"))
        assertEquals(2, asked.getJSONArray("posts").length())
        // Read again with nothing new: nothing fresh, and the old post keeps when it was first seen.
        val again = Following.refresh(root, 1000 + 2 * Following.EVERY, get, { null })
        assertEquals(0, again.getJSONArray("fresh").length())
        assertEquals(1000L + Following.ASKED, again.getJSONArray("posts").let { p -> (0 until p.length()).map { p.getJSONObject(it) }.first { it.getString("title") == "New" }.getLong("found") })
    }

    @Test fun withVersionsAChangedSiteIsReadAtOnceAndAnUnchangedOneNotAtAll() {
        val root = Files.createTempDirectory("following").toFile()
        var body = feed("post-1" to "Old")
        val asked = ArrayList<String>()
        val get = { url: String, _: Int -> asked.add(url); 200 to body.toByteArray() }
        Following.follow(root, id, 1000, get, { null }, "maya")
        body = feed("post-1" to "Old", "post-2" to "New")
        // A minute later, long before the half hour: the directory says the site changed, so it is read, at an address of that version.
        asked.clear()
        val changed = Following.refresh(root, 1060, get, { null }, versions = mapOf(id to 42L))
        assertEquals(1, changed.getInt("checked"))
        assertEquals("New", changed.getJSONArray("fresh").getJSONObject(0).getString("title"))
        assertEquals(listOf(base + "feed.xml?v=42"), asked)
        // The same version again, even after the half hour: not read, and said to be unchanged.
        val same = Following.refresh(root, 1060 + Following.EVERY, get, { null }, versions = mapOf(id to 42L))
        assertEquals(0, same.getInt("checked"))
        assertEquals(1, same.getInt("unchanged"))
        // A site whose phone never said a version is read by the clock as before.
        assertEquals(1, Following.refresh(root, 1060 + Following.EVERY, get, { null }, versions = mapOf(id to 0L)).getInt("checked"))
        // The directory's answer, parsed; a failed ask is null.
        assertEquals(mapOf(id to 7L), Following.versions(root, { _, _ -> 200 to """{"versions":{"$id":7}}""".toByteArray() }))
        assertNull(Following.versions(root, { _, _ -> null }))
    }

    @Test fun aFollowedSiteIsFollowedToItsNewHostOnlyByItsOwnWord() {
        val root = Files.createTempDirectory("following").toFile()
        val asked = ArrayList<String>()
        var at = base; var note = """{"host":"pocketweb.party","to":"other.example","name":"maya2","issued":50}"""
        val get = { url: String, _: Int ->
            asked.add(url)
            200 to when {
                url.startsWith("https://pocketweb.party/v1/versions") -> """{"versions":{"$id":9},"moved":{"$id":$note}}"""
                url.contains("/v1/versions") -> """{"versions":{"$id":10}}"""
                else -> feed("post-1" to "Old").replace(base, at)
            }.toByteArray()
        }
        Following.follow(root, id, 1000, get, { null }, "maya")
        // The old host hands over a note the site did not sign: nothing changes.
        Following.signedMove = { _, _ -> false }
        Following.check(root, 5000, get, { null })
        assertEquals("pocketweb.party", Hosts.of(root, id))
        // Signed: from now on it is read at the new host, and what was read before is not news again.
        Following.signedMove = { site, n -> site == id && n.getString("to") == "other.example" }
        at = "https://other.example/s/$id/"; asked.clear()
        val read = Following.check(root, 9000, get, { null })
        assertEquals("other.example", Hosts.of(root, id))
        assertTrue(asked.toString(), "https://other.example/s/$id/feed.xml?v=10" in asked)
        assertEquals(0, read.getJSONArray("fresh").length())
        assertEquals("maya2", read.getJSONArray("sites").getJSONObject(0).getString("short"))
        assertTrue(read.getJSONArray("posts").getJSONObject(0).getString("link").startsWith(at))
        // An older note does not lead back, and neither do a link nor the word of a host.
        note = """{"host":"other.example","to":"pocketweb.party","name":"","issued":40}"""
        assertFalse(Following.moved(root, id, "other.example", org.json.JSONObject(note)))
        Hosts.learn(root, id, "evil.example", Hosts.Word.LINK)
        Hosts.learn(root, id, "evil.example", Hosts.Word.HOST)
        assertEquals("other.example", Hosts.of(root, id))
        Following.signedMove = { _, _ -> false }
    }

    @Test fun anotherSitesTitleIsReadFromItsFeedOnceAndKept() {
        val root = Files.createTempDirectory("following").toFile()
        var reads = 0
        val get = { _: String, _: Int -> reads++; 200 to feed().toByteArray() }
        assertEquals("Maya's garden", Following.title(root, id, 1000, get))
        assertEquals("Maya's garden", Following.title(root, id, 2000, get))
        assertEquals(1, reads)
        // Away: nothing, asked again after ten minutes.
        val other = "cd".repeat(32)
        assertEquals("", Following.title(root, other, 1000, { _, _ -> 503 to ByteArray(0) }))
        assertEquals("", Following.title(root, other, 1100, { _, _ -> error("not asked again so soon") }))
        assertEquals("Maya's garden", Following.title(root, other, 1700, get))
    }

    @Test fun aSiteNotReadYetIsCalledByTheNameItWasFollowedByNeverByItsAddress() {
        val root = Files.createTempDirectory("following").toFile()
        val away = Following.follow(root, id, 1000, { _, _ -> 503 to ByteArray(0) }, { null }, "maya")
        val site = away.getJSONArray("sites").getJSONObject(0)
        assertEquals("maya", site.getString("title"))
        assertTrue(site.getBoolean("away"))
        assertEquals(0L, site.getLong("seen"))
        val other = Files.createTempDirectory("following").toFile()
        assertEquals("A site not read yet", Following.follow(other, id, 1000, { _, _ -> 503 to ByteArray(0) }, { null }).getJSONArray("sites").getJSONObject(0).getString("title"))
    }

    @Test fun aPostWithSeveralPhotosShowsTheFirstLargeAndTheNextThreeSmall() {
        val root = Files.createTempDirectory("following").toFile()
        val photos = (1..6).map { "${base}media/p$it.jpg" }
        val body = """<?xml version="1.0"?><rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel><title>Maya's garden</title><description>x</description><link>$base</link>""" +
            "<item><title>Harvest</title><link>${base}pages/post-1.html</link><guid>p1</guid><description>Harvest</description><category>post</category><category>photos 6</category>" +
            "<enclosure url=\"${photos[0]}\" type=\"image/jpeg\" length=\"1\"/>" + photos.joinToString("") { "<media:content url=\"$it\" medium=\"image\"/>" } + "</item></channel></rss>"
        val asked = ArrayList<String>()
        val get = { url: String, _: Int -> asked.add(url); 200 to (if (url.endsWith(".jpg")) url.toByteArray() else body.toByteArray()) }
        Following.follow(root, id, 1000, get, { it }, "maya")
        // The first photo and three more are read, each once; the rest are left on the site.
        assertEquals(photos.take(4), asked.filter { it.endsWith(".jpg") })
        val post = Following.view(root).getJSONArray("posts").getJSONObject(0)
        assertTrue(post.getString("photo").startsWith("data:image/jpeg;base64,"))
        assertEquals(Following.STRIP, post.getJSONArray("strip").length())
        assertEquals(6, post.getInt("photos"))
        assertFalse(post.has("images"))
    }
}
