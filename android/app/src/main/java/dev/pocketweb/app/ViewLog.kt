package dev.pocketweb.app

import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.RandomAccessFile

/**
 * The page views of the last 15 minutes, for the dashboard's "Right now" block, and the few reads worth a quiet notice. The
 * directory tells the phone of every page a visitor read (its edge copy included), and the Wi-Fi server of its own; the editor
 * reads them, so every change is made under a file lock. A view is a page, a title and a time: the relay passes the phone no
 * visitor token (it only counts them), and none is invented here.
 */
internal object ViewLog {
    const val WINDOW = 15 * 60_000L
    /** At most this many reads are said in a day, each page once. */
    const val PER_DAY = 3

    private fun <T> locked(root: File, body: () -> T): T = synchronized(this) {
        RandomAccessFile(File(root, "views.lock"), "rw").use { f ->
            val lock = f.channel.lock()
            try { body() } finally { lock.release() }
        }
    }

    private fun read(root: File): JSONObject = try { JSONObject(File(root, "views.json").readText()) } catch (_: Exception) { JSONObject() }

    /** Only pages count: the home page and .html files, not photos, styles, the feed or video slices. */
    fun isPage(path: String) = path.isEmpty() || path == "/" || path.endsWith(".html")

    /** The page's own <title>, as one line of at most 80 characters. */
    fun titleOf(html: String): String {
        val raw = Regex("<title[^>]*>(.*?)</title>", setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL)).find(html.take(4000))?.groupValues?.get(1).orEmpty()
        val plain = raw.replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&#39;", "'")
            .replace(Regex("[\\p{Cc}\\u200e\\u200f\\u2028-\\u202e\\u2066-\\u2069]"), " ").replace(Regex(" +"), " ").trim()
        return if (plain.codePointCount(0, plain.length) > 80) plain.substring(0, plain.offsetByCodePoints(0, 80)).trim() else plain
    }

    /** Notes one page view. */
    fun record(root: File, path: String, title: String, now: Long = System.currentTimeMillis()) = locked(root) {
        val state = read(root)
        val views = JSONArray()
        val old = state.optJSONArray("views") ?: JSONArray()
        for (i in maxOf(0, old.length() - 199) until old.length()) if (old.getJSONObject(i).optLong("at") > now - WINDOW) views.put(old.getJSONObject(i))
        views.put(JSONObject().put("at", now).put("path", path.take(125)).put("title", title.take(160)))
        state.put("views", views).put("last", now)
        File(root, "views.json").writeText(state.toString())
    }

    /**
     * Whether a read of `path` is worth a quiet notice: a post, or a page with the site's request form (or its contact page), in
     * the published site.
     */
    fun worth(root: File, path: String): Boolean {
        val slug = path.substringAfterLast('/').removeSuffix(".html")
        if (path == "/" || slug.isEmpty()) return false
        val pages = try { JSONObject(File(root, "last-plan.json").readText()).optJSONArray("pages") } catch (_: Exception) { null } ?: return false
        val page = (0 until pages.length()).mapNotNull { pages.optJSONObject(it) }.firstOrNull { it.optString("slug") == slug } ?: return false
        if (slug.startsWith("post-") && page.optString("parent").isNotEmpty()) return true
        if (slug == "contact") return true
        val sections = page.optJSONArray("sections") ?: return false
        return (0 until sections.length()).any { sections.optJSONObject(it)?.optString("kind") == "callback" }
    }

    /**
     * Whether someone reading `path` (`worth`) is said now: each page once a day, at most PER_DAY a day (the owner's local day).
     */
    fun notice(root: File, path: String, worth: Boolean, day: String = java.time.LocalDate.now().toString()): Boolean = worth && locked(root) {
        val state = read(root)
        val said = state.optJSONObject("said")?.takeIf { it.optString("day") == day } ?: JSONObject().put("day", day).put("pages", JSONArray())
        val pages = said.getJSONArray("pages")
        if (pages.length() >= PER_DAY || (0 until pages.length()).any { pages.optString(it) == path }) return@locked false
        pages.put(path)
        File(root, "views.json").writeText(state.put("said", said).toString())
        true
    }

    /** Views of the last 15 minutes, newest first, each with its age in seconds. */
    fun recent(root: File, now: Long = System.currentTimeMillis()): JSONArray = locked(root) {
        val views = read(root).optJSONArray("views") ?: JSONArray()
        JSONArray().also { out ->
            for (i in views.length() - 1 downTo 0) {
                val v = views.getJSONObject(i)
                if (v.optLong("at") > now - WINDOW) out.put(JSONObject().put("path", v.optString("path")).put("title", v.optString("title")).put("age", maxOf(0L, now - v.optLong("at")) / 1000))
            }
        }
    }
}
