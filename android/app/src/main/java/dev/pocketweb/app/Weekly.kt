package dev.pocketweb.app

import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.time.LocalDate

/**
 * The week in one notification. The phone counts what reached it (requests, guestbook notes, sites that follow it, friends);
 * visitors, knocks and the most read page come from the directory's counts (stats.json, days in UTC). While the phone serves,
 * HostService asks once in a while; seven days after the first ask, and every seven days after, a week with anything in it is
 * said once. week.json: `days` (the phone's counts by day, three weeks), `next` (when the next week is due), `sent` (when the
 * last one was said).
 */
internal object Weekly {
    private const val WEEK = 7 * 86400L

    private fun file(root: File) = File(root, "week.json")
    private fun read(root: File): JSONObject = try { JSONObject(file(root).readText()) } catch (_: Exception) { JSONObject() }

    /** One item of `kind` (callback, guest, follow, brought) reached the phone. */
    @Synchronized fun note(root: File, kind: String, now: Long = System.currentTimeMillis() / 1000) {
        val all = read(root)
        val days = all.optJSONObject("days") ?: JSONObject()
        val day = LocalDate.ofEpochDay(now / 86400).toString()
        val today = days.optJSONObject(day) ?: JSONObject()
        days.put(day, today.put(kind, today.optInt(kind) + 1))
        val oldest = LocalDate.ofEpochDay(now / 86400 - 21).toString()
        days.keys().asSequence().toList().filter { it < oldest }.forEach { days.remove(it) }
        file(root).writeText(all.put("days", days).toString())
    }

    /** What the status hands the app: the phone's counts and when the last week was said. */
    @Synchronized fun view(root: File): JSONObject = read(root)

    /** Counts of the seven days that end `endDay` days before today (0: this week, 7: the week before). */
    fun counts(root: File, stats: JSONObject?, now: Long, endDay: Int = 0): JSONObject {
        val mine = read(root).optJSONObject("days") ?: JSONObject()
        val theirs = stats?.optJSONObject("days") ?: JSONObject()
        val out = JSONObject()
        val pages = JSONObject()
        for (i in endDay until endDay + 7) {
            val day = LocalDate.ofEpochDay(now / 86400 - i).toString()
            theirs.optJSONObject(day)?.let { d ->
                for (k in listOf("visitors", "knocks")) out.put(k, out.optInt(k) + d.optInt(k))
                d.optJSONObject("pages")?.let { p -> p.keys().forEach { pages.put(it, pages.optInt(it) + p.optInt(it)) } }
                // People sent to friends' sites by the Friends block, and who came from theirs, per site.
                for (k in listOf("sent", "came")) d.optJSONObject(k)?.let { m -> val sum = out.optJSONObject(k) ?: JSONObject().also { out.put(k, it) }; m.keys().forEach { sum.put(it, sum.optInt(it) + m.optInt(it)) } }
            }
            mine.optJSONObject(day)?.let { d -> for (k in listOf("callback", "guest", "follow", "brought", "like")) out.put(k, out.optInt(k) + d.optInt(k)) }
        }
        pages.keys().asSequence().maxByOrNull { pages.optInt(it) }?.let { out.put("top", it) }
        return out
    }

    /** "4 people went from your site to Tom's Window Cleaning" (or to N friends' sites, most to …); the same for who came. Empty without any. */
    fun friendsPart(m: JSONObject?, siteName: (String) -> String, went: Boolean, w: I18n.Words = I18n.words("en")): String {
        val n = m?.keys()?.asSequence()?.sumOf { m.optInt(it) } ?: 0
        if (n <= 0) return ""
        val top = m!!.keys().asSequence().maxByOrNull { m.optInt(it) }!!
        val name = siteName(top).ifEmpty { w("week.aFriendsSite") }
        val dir = if (went) "went" else "came"
        return if (m.length() == 1) w("week.$dir.one", "n" to n, "site" to name) else w("week.$dir.many", "n" to n, "sites" to m.length(), "site" to name)
    }

    /** "This week: 8 visitors, 2 knocks, 1 request. Most read: Classes." Empty for a week with nothing at all. */
    fun sentence(c: JSONObject, pageTitle: (String) -> String, siteName: (String) -> String = { "" }, w: I18n.Words = I18n.words("en")): String {
        fun n(k: String) = c.optInt(k).let { if (it == 0) "" else w("week.$k", "n" to it) }
        val parts = listOf(n("visitors"), n("knocks"), n("callback"), n("guest"), n("follow"), n("brought"), n("like"),
            friendsPart(c.optJSONObject("sent"), siteName, true, w), friendsPart(c.optJSONObject("came"), siteName, false, w)).filter { it.isNotEmpty() }
        if (parts.isEmpty()) return ""
        val top = c.optString("top").takeIf { it.isNotEmpty() && c.optInt("visitors") > 0 }?.let { " " + w("week.top", "page" to pageTitle(it)) }.orEmpty()
        return w("week.sentence", "parts" to parts.joinToString(", ")) + top
    }

    /**
     * Whether a week is due now; if so it is marked as said and its sentence returned (null when not due, or when nothing at
     * all happened, which is skipped).
     */
    @Synchronized fun due(root: File, stats: JSONObject?, now: Long, pageTitle: (String) -> String, siteName: (String) -> String = { "" }, w: I18n.Words = I18n.words("en")): String? {
        val all = read(root)
        val next = all.optLong("next")
        if (next == 0L) { file(root).writeText(all.put("next", now + WEEK).toString()); return null }
        if (now < next) return null
        var then = next
        while (then <= now) then += WEEK
        all.put("next", then)
        val said = sentence(counts(root, stats, now), pageTitle, siteName, w)
        if (said.isNotEmpty()) all.put("sent", now)
        file(root).writeText(all.toString())
        return said.ifEmpty { null }
    }

    /** From this hour (the owner's local time) the day's visits are said; not after 23:00, so nobody is woken. */
    const val EVENING = 19

    /**
     * Once a day while the phone serves, in the evening: "6 people visited today. Most read: Reserve." Only on a day with at least
     * one visitor (the directory leaves out the owner's own views); the day said is kept in week.json as `today`, so it comes at
     * most once a day. `day` is the owner's local date, `hour` the local hour; the directory's counts are by UTC day, read under
     * the same date. Null when nothing is to be said now.
     */
    @Synchronized fun evening(root: File, stats: JSONObject?, day: LocalDate, hour: Int, pageTitle: (String) -> String, form: (String) -> Boolean = { false }, w: I18n.Words = I18n.words("en"), siteName: (String) -> String = { "" }): String? {
        if (hour < EVENING || hour >= 23) return null
        val all = read(root)
        if (all.optString("today") == day.toString()) return null
        val d = stats?.optJSONObject("days")?.optJSONObject(day.toString()) ?: return null
        val said = today(d, pageTitle, form, w, siteName).ifEmpty { return null }
        file(root).writeText(all.put("today", day.toString()).toString())
        return said
    }

    /**
     * One day's counts in a sentence for the notification titled "Your site today", so the day is not said again: "11 people
     * visited. 4 read Posts, 2 opened Order." (the two pages most people opened; `form`: a page with the request form is opened, not
     * read). Empty without a visitor. Keep in step with dayLine in app.js.
     */
    fun today(d: JSONObject, pageTitle: (String) -> String, form: (String) -> Boolean = { false }, w: I18n.Words = I18n.words("en"), siteName: (String) -> String = { "" }): String {
        val n = d.optInt("visitors")
        if (n <= 0) return ""
        val readers = d.optJSONObject("readers")
        val pages = readers?.takeIf { it.length() > 0 } ?: d.optJSONObject("pages")
        val top = pages?.keys()?.asSequence()?.sortedByDescending { pages.optInt(it) }?.toList().orEmpty()
        val head = w("today.visited", "n" to n)
        // People this site sent on to friends' sites by its Friends block today, as a sentence of its own.
        val sent = friendsPart(d.optJSONObject("sent"), siteName, true, w).let { if (it.isEmpty()) "" else " " + w("today.sent", "part" to it) }
        if (readers == null || readers.length() == 0) return head + (top.firstOrNull()?.let { " " + w("week.top", "page" to pageTitle(it)) } ?: "") + sent
        return head + " " + w("today.pages", "pages" to top.take(2).joinToString(", ") { p -> w(if (form(p)) "today.opened" else "today.read", "n" to readers.optInt(p), "page" to pageTitle(p)) }) + sent
    }

    /** From this many people sent on in a day, the phone says so once that day ("3 people went from your site to Ben Breads today"). */
    const val SENT_WORTH = 3

    /**
     * Once a day at most, the people this site sent on to friends' sites today, in one quiet line: when they reach SENT_WORTH. Kept in
     * week.json as `sentDay`. `day` is the date the directory counts under (UTC, as for the evening line). Null when nothing is to be said.
     */
    @Synchronized fun sentToday(root: File, stats: JSONObject?, day: LocalDate, siteName: (String) -> String, w: I18n.Words = I18n.words("en")): String? {
        val all = read(root)
        if (all.optString("sentDay") == day.toString()) return null
        val m = stats?.optJSONObject("days")?.optJSONObject(day.toString())?.optJSONObject("sent") ?: return null
        if (m.keys().asSequence().sumOf { m.optInt(it) } < SENT_WORTH) return null
        val said = friendsPart(m, siteName, true, w).ifEmpty { return null }
        file(root).writeText(all.put("sentDay", day.toString()).toString())
        return w("today.sentNotice", "part" to said)
    }

    /** A page's name for the sentence: "/" is Home (in the site's language, as its menu says it), otherwise its title in the published plan, else its file name. */
    fun pageTitle(root: File, path: String, w: I18n.Words = I18n.words("en")): String {
        val plan = try { JSONObject(File(root, "last-plan.json").readText()) } catch (_: Exception) { null }
        if (path == "/") return I18n.pick(plan?.optString("lang")).ifEmpty { "en" }.let { I18n.words(it)("week.home") }
        val slug = path.substringAfterLast('/').removeSuffix(".html")
        val pages = plan?.optJSONArray("pages") ?: JSONArray()
        return (0 until pages.length()).mapNotNull { pages.optJSONObject(it) }.firstOrNull { it.optString("slug") == slug }?.optString("title")?.takeIf { it.isNotEmpty() } ?: slug
    }
}
