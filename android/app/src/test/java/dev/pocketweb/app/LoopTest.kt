package dev.pocketweb.app

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.io.File
import java.nio.file.Files
import java.time.LocalDate

class LoopTest {
    private fun root() = Files.createTempDirectory("loop").toFile()
    private val day = 86400L
    private val now = 20_000 * day + 3600
    private fun date(back: Long) = LocalDate.ofEpochDay(now / day - back).toString()

    @Test fun aWeekIsSaidSevenDaysAfterTheFirstAskWithLastWeeksCountsAndAnEmptyWeekIsSkipped() {
        val root = root()
        val stats = JSONObject().put("days", JSONObject()
            .put(date(1), JSONObject().put("visitors", 5).put("knocks", 2).put("pages", JSONObject().put("/pages/classes.html", 9).put("/", 3)))
            .put(date(3), JSONObject().put("visitors", 3)))
        File(root, "last-plan.json").writeText(JSONObject().put("pages", JSONArray().put(JSONObject().put("slug", "classes").put("title", "Classes"))).toString())
        Weekly.note(root, "callback", now - day)
        // The first ask only sets when the first week is due.
        assertNull(Weekly.due(root, stats, now - 7 * day, { Weekly.pageTitle(root, it) }))
        assertNull(Weekly.due(root, stats, now - 1, { Weekly.pageTitle(root, it) }))
        assertEquals("This week: 8 visitors, 2 knocks, 1 request. Most read: Classes.", Weekly.due(root, stats, now, { Weekly.pageTitle(root, it) }))
        assertEquals(now, Weekly.view(root).getLong("sent"))
        // Said once: the next is a week later, and a week with nothing in it is skipped.
        assertNull(Weekly.due(root, stats, now + 1, { it }))
        assertNull(Weekly.due(root, JSONObject(), now + 7 * day + 1, { it }))
        assertEquals(now, Weekly.view(root).getLong("sent"))
    }

    @Test fun thePhonesOwnCountsKeepThreeWeeks() {
        val root = root()
        Weekly.note(root, "guest", now - 30 * day)
        Weekly.note(root, "follow", now)
        Weekly.note(root, "follow", now)
        val days = Weekly.view(root).getJSONObject("days")
        assertEquals(listOf(date(0)), days.keys().asSequence().toList())
        assertEquals(2, Weekly.counts(root, null, now).optInt("follow"))
        assertEquals(0, Weekly.counts(root, null, now, 7).optInt("follow"))
    }

    @Test fun aFriendGoesIntoOneFriendsBlockOnTheHomePageOnceAndTheBlockIsAnOrdinaryLinksSection() {
        val plan = JSONObject().put("pages", JSONArray()
            .put(JSONObject().put("slug", "home").put("sections", JSONArray().put(JSONObject().put("kind", "text"))))
            .put(JSONObject().put("slug", "menu").put("parent", "home").put("sections", JSONArray())))
        assertNotNull(Friends.add(plan, "Lia Bakes", "https://liabakes.pocketweb.party/"))
        assertNotNull(Friends.add(plan, "Tom Plumbing", "https://pocketweb.party/s/" + "ab".repeat(32) + "/"))
        val home = plan.getJSONArray("pages").getJSONObject(0).getJSONArray("sections")
        assertEquals(2, home.length())
        val block = home.getJSONObject(1)
        assertEquals("links", block.getString("kind"))
        assertEquals("Friends", block.getString("title"))
        assertEquals("Tom Plumbing", block.getJSONArray("rows").getJSONArray(1).getString(0))
        // Already there (in this block or any other links section): nothing changes.
        assertNull(Friends.add(plan, "Lia again", "https://liabakes.pocketweb.party/"))
        assertTrue(Friends.has(plan, "https://liabakes.pocketweb.party/"))
        // At most twelve.
        for (i in 3..12) assertNotNull(Friends.add(plan, "Site $i", "https://site$i.pocketweb.party/"))
        assertNull(Friends.add(plan, "Thirteen", "https://thirteen.pocketweb.party/"))
    }

    @Test fun followersAreKeptNewestFirstOncePerSite() {
        val root = root()
        Followers.add(root, JSONObject().put("from", "a").put("name", "Lia Bakes").put("link", "https://liabakes.pocketweb.party/").put("at", 10))
        Followers.add(root, JSONObject().put("from", "b").put("name", "Noor").put("at", 20))
        Followers.add(root, JSONObject().put("from", "a").put("name", "Lia Bakes renamed").put("at", 30))
        val list = Followers.list(root)
        assertEquals(2, list.length())
        assertEquals("Lia Bakes renamed", list.getJSONObject(0).getString("name"))
        assertEquals("b", list.getJSONObject(1).getString("id"))
    }

    @Test fun aMergedNotificationNamesEachPersonAndAPushedItemIsCountedOnce() {
        val file = File(root(), "notices.json")
        assertEquals(1 to listOf("Rita: a table"), KnockService.tally(file, "callback", "Rita: a table", false))
        // Announced by push (no words yet), then arriving: counted once, and the push's line is replaced.
        assertEquals(2, KnockService.tally(file, "callback", "A request", true).first)
        val (n, lines) = KnockService.tally(file, "callback", "Sam: call me", false)
        assertEquals(2, n)
        assertEquals(listOf("Sam: call me", "Rita: a table"), lines)
        assertEquals("Sam: call me\nRita: a table", KnockService.body(n, lines))
        assertEquals("a\nb\nand 3 more", KnockService.body(5, listOf("a", "b")))
    }

    @Test fun theDaysVisitsAreSaidOnceInTheEveningOfADayWithAVisitor() {
        val root = root()
        val today = LocalDate.ofEpochDay(now / day)
        File(root, "last-plan.json").writeText(JSONObject().put("pages", JSONArray().put(JSONObject().put("slug", "reserve").put("title", "Reserve"))).toString())
        val stats = JSONObject().put("days", JSONObject().put(today.toString(), JSONObject().put("visitors", 6).put("pages", JSONObject().put("/pages/reserve.html", 5).put("/", 2))))
        // Not before seven in the evening, nor after eleven at night.
        assertNull(Weekly.evening(root, stats, today, 18, { Weekly.pageTitle(root, it) }))
        assertNull(Weekly.evening(root, stats, today, 23, { Weekly.pageTitle(root, it) }))
        assertEquals("6 people visited. Most read: Reserve.", Weekly.evening(root, stats, today, 19, { Weekly.pageTitle(root, it) }))
        // Once a day.
        assertNull(Weekly.evening(root, stats, today, 21, { Weekly.pageTitle(root, it) }))
        // A day without a visitor says nothing; one visitor is one person.
        val next = today.plusDays(1)
        assertNull(Weekly.evening(root, JSONObject().put("days", JSONObject().put(next.toString(), JSONObject().put("visitors", 0))), next, 20, { it }))
        assertEquals("1 person visited.", Weekly.evening(root, JSONObject().put("days", JSONObject().put(next.toString(), JSONObject().put("visitors", 1))), next, 20, { it }))
    }

    @Test fun peopleSentOnToFriendsAreInTheEveningLineAndSaidOnceADayWhenAFewWent() {
        val root = root()
        val today = LocalDate.ofEpochDay(now / day)
        val name = { id: String -> if (id == "bb") "Ben Breads" else "" }
        val d = { sent: Int -> JSONObject().put("days", JSONObject().put(today.toString(), JSONObject().put("visitors", 6).put("sent", JSONObject().put("bb", sent)))) }
        assertEquals("6 people visited. 2 people went from your site to Ben Breads.", Weekly.today(d(2).getJSONObject("days").getJSONObject(today.toString()), { it }, siteName = name))
        // Two are not worth a line of their own; three are, once that day.
        assertNull(Weekly.sentToday(root, d(2), today, name))
        assertEquals("Today: 3 people went from your site to Ben Breads.", Weekly.sentToday(root, d(3), today, name))
        assertNull(Weekly.sentToday(root, d(5), today, name))
        assertEquals("Today: 3 people went from your site to Ben Breads.", Weekly.sentToday(root, JSONObject().put("days", JSONObject().put(today.plusDays(1).toString(), JSONObject().put("sent", JSONObject().put("bb", 3)))), today.plusDays(1), name))
    }

    @Test fun aRequestNotificationLeadsWithTheCustomersNumber() {
        assertEquals("0676 111 2233\nCut on Friday?", KnockService.callbackText(JSONObject().put("contact", "0676 111 2233").put("message", "Cut on Friday?")))
        assertEquals("Cut on Friday?", KnockService.callbackText(JSONObject().put("contact", "").put("message", "Cut on Friday?")))
    }

    @Test fun theDayAFormAskedForIsSaidAsADate() {
        val said = KnockService.dated("A table for four.\nDay: 2026-12-18")
        assertFalse(said.contains("2026-12-18"))
        assertTrue(said.startsWith("A table for four.\nDay: ") && said.contains("2026") && said.contains("18"))
        assertEquals("Day: soon", KnockService.dated("Day: soon"))
    }

    @Test fun aFriendLinkCarriesThisSitesMarkerAndIsStillTheSameFriend() {
        val me = "ef".repeat(32)
        val plan = JSONObject().put("pages", JSONArray().put(JSONObject().put("slug", "home").put("sections", JSONArray())))
        assertNotNull(Friends.add(plan, "Lia Bakes", "https://liabakes.pocketweb.party/", me))
        val row = plan.getJSONArray("pages").getJSONObject(0).getJSONArray("sections").getJSONObject(0).getJSONArray("rows").getJSONArray(0)
        assertEquals("https://liabakes.pocketweb.party/?pw-from=$me", row.getString(1))
        // With or without the marker, it is the same friend: not added twice.
        assertTrue(Friends.has(plan, "https://liabakes.pocketweb.party/"))
        assertNull(Friends.add(plan, "Lia", "https://liabakes.pocketweb.party/?pw-from=$me", me))
        // Anything but an address of 64 hex is no marker.
        assertNotNull(Friends.add(plan, "Tom", "https://tom.pocketweb.party/", "nope"))
        assertEquals("https://tom.pocketweb.party/", plan.getJSONArray("pages").getJSONObject(0).getJSONArray("sections").getJSONObject(0).getJSONArray("rows").getJSONArray(1).getString(1))
    }

    @Test fun aHeartIsKeptOncePerSiteAndPostAndItsCardsGoTogether() {
        val root = root()
        val like = { from: String, post: String -> JSONObject().put("kind", "like").put("from", from).put("name", "Site " + from.take(2)).put("link", "https://pocketweb.party/s/$from/").put("post", post) }
        val a = "aa".repeat(32); val b = "bb".repeat(32); val c = "cc".repeat(32)
        assertTrue(Likes.add(root, like(a, "/pages/post-1.html")))
        assertFalse(Likes.add(root, like(a, "/pages/post-1.html")))
        assertTrue(Likes.add(root, like(b, "/pages/post-1.html")))
        assertTrue(Likes.add(root, like(c, "/pages/post-2.html")))
        // Only a post of this site: never another page, never another site.
        assertFalse(Likes.add(root, like(c, "/pages/about.html")))
        assertFalse(Likes.add(root, like(c, "https://evil.example/pages/post-1.html")))
        assertEquals(2, Likes.counts(root).getInt("/pages/post-1.html"))
        assertEquals(1, Likes.counts(root).getInt("/pages/post-2.html"))
        // In the inbox a heart needs its post; Done on one heart puts away every heart of that post.
        assertFalse(KnockInbox.add(root, like(a, "").put("post", "/pages/menu.html")))
        assertTrue(KnockInbox.add(root, like(a, "/pages/post-1.html")))
        assertTrue(KnockInbox.add(root, like(b, "/pages/post-1.html")))
        assertTrue(KnockInbox.add(root, like(c, "/pages/post-2.html")))
        KnockInbox.remove(root, KnockInbox.list(root).getJSONObject(1).getString("id"))
        val left = KnockInbox.list(root)
        assertEquals(1, left.length())
        assertEquals("/pages/post-2.html", left.getJSONObject(0).getString("post"))
    }

    @Test fun aSiteThatStopsFollowingLeavesTheListAndItsFollowCardQuietly() {
        val root = root()
        val a = "aa".repeat(32); val b = "bb".repeat(32)
        val knock = { from: String, kind: String -> JSONObject().put("kind", kind).put("from", from).put("name", "Site").put("link", "https://pocketweb.party/s/$from/") }
        Followers.add(root, knock(a, "follow"))
        Followers.add(root, knock(b, "follow"))
        KnockInbox.add(root, knock(a, "follow"))
        KnockInbox.add(root, knock(a, "friend"))
        Followers.remove(root, a)
        KnockInbox.dropFollow(root, a)
        assertEquals(listOf(b), (0 until Followers.list(root).length()).map { Followers.list(root).getJSONObject(it).getString("id") })
        // Only the follow card goes; the same site's other knocks stay.
        assertEquals(listOf("friend"), (0 until KnockInbox.list(root).length()).map { KnockInbox.list(root).getJSONObject(it).getString("kind") })
    }

    @Test fun theDayNamesThePagesMostPeopleOpenedAndAFormPageIsOpened() {
        val titles = mapOf("/pages/posts.html" to "Posts", "/pages/order.html" to "Order", "/" to "Home")
        val d = JSONObject().put("visitors", 11).put("pages", JSONObject().put("/pages/posts.html", 9).put("/pages/order.html", 3).put("/", 20))
            .put("readers", JSONObject().put("/pages/posts.html", 4).put("/pages/order.html", 2).put("/", 1))
        assertEquals("11 people visited. 4 read Posts, 2 opened Order.", Weekly.today(d, { titles[it] ?: it }, { it == "/pages/order.html" }))
        // People, not page views: a page read 20 times by one person is not first.
        assertEquals("1 person visited. 1 read Home.", Weekly.today(JSONObject().put("visitors", 1).put("readers", JSONObject().put("/", 1)), { titles[it] ?: it }))
    }

    @Test fun theWeekSaysWhoWentToFriendsSitesAndWhoCameFromThem() {
        val names = mapOf("aa" to "Tom\u2019s Window Cleaning", "bb" to "Lia Bakes")
        val name = { id: String -> names[id] ?: "" }
        assertEquals("4 people went from your site to Tom\u2019s Window Cleaning", Weekly.friendsPart(JSONObject().put("aa", 4), name, true))
        assertEquals("5 people went from your site to 2 friends\u2019 sites, most to Tom\u2019s Window Cleaning", Weekly.friendsPart(JSONObject().put("aa", 4).put("bb", 1), name, true))
        assertEquals("1 person came from a friend\u2019s site", Weekly.friendsPart(JSONObject().put("zz", 1), name, false))
        assertEquals("", Weekly.friendsPart(JSONObject(), name, true))
        val c = JSONObject().put("visitors", 3).put("like", 2).put("sent", JSONObject().put("bb", 2))
        assertEquals("This week: 3 visitors, 2 hearts on your posts, 2 people went from your site to Lia Bakes.", Weekly.sentence(c, { it }, name))
    }
}
