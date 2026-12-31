package dev.pocketweb.app

import org.json.JSONArray
import org.json.JSONObject
import org.w3c.dom.Element
import org.xml.sax.InputSource
import java.io.StringReader
import java.text.SimpleDateFormat
import java.util.Locale
import javax.xml.parsers.DocumentBuilderFactory

/**
 * Reads the RSS feed of another PocketWeb site. Everything in it is untrusted: sizes and counts
 * are capped, text is flattened to one line of plain text, and a link or photo is kept only when
 * it lies inside the site's own address (`base`, ending in "/"). The UI shows it with textContent.
 */
internal object FeedParser {
    const val MAX_BYTES = 300_000
    const val MAX_POSTS = 12

    private val doctype = Regex("<!(DOCTYPE|ENTITY)", RegexOption.IGNORE_CASE)
    private val inside = Regex("[A-Za-z0-9_./-]{1,125}")

    private fun clean(text: String, max: Int): String =
        cut(text.replace(Regex("[\\p{Cc}\\u200e\\u200f\\u2028-\\u202e\\u2066-\\u2069]"), " ").replace(Regex(" +"), " ").trim(), max)

    /** At most `max` characters: a longer text ends at the last whole word with an ellipsis, never mid-word. */
    fun cut(text: String, max: Int): String {
        val flat = text.trim()
        if (flat.codePointCount(0, flat.length) <= max) return flat
        val head = flat.substring(0, flat.offsetByCodePoints(0, max - 1))
        val word = head.lastIndexOf(' ').takeIf { it >= head.length / 2 } ?: head.length
        return head.substring(0, word).trimEnd(' ', ',', ';', ':', '-', '.') + "\u2026"
    }

    /** A link or photo address of this site, made absolute. Anything else is dropped. */
    fun sameSite(raw: String, base: String): String? {
        val text = raw.trim()
        val abs = if (text.startsWith("/") && !text.startsWith("//")) base + text.drop(1) else text
        if (!abs.startsWith(base)) return null
        val rest = abs.removePrefix(base).substringBefore('#').substringBefore('?')
        if (rest.isNotEmpty() && (!inside.matches(rest) || rest.split('/').any { it == ".." || it.startsWith(".") })) return null
        return abs.substringBefore('#').take(300)
    }

    private fun seconds(raw: String): Long = try {
        (SimpleDateFormat("EEE, d MMM yyyy HH:mm:ss Z", Locale.US).parse(raw.trim())?.time ?: 0L) / 1000
    } catch (_: Exception) { 0L }

    /** `{"title", "posts": [{"title","text","link","image","at","photos"?,"images"?}]}` newest first, or null when this is not a feed. */
    fun parse(xml: String, base: String): JSONObject? {
        if (xml.length > MAX_BYTES || doctype.containsMatchIn(xml)) return null
        val doc = try {
            DocumentBuilderFactory.newInstance().apply { isExpandEntityReferences = false }.newDocumentBuilder().parse(InputSource(StringReader(xml)))
        } catch (_: Exception) { return null }
        val channel = doc.getElementsByTagName("channel").item(0) as? Element ?: return null
        fun kids(of: Element, name: String) = (0 until of.childNodes.length).map { of.childNodes.item(it) }.filterIsInstance<Element>().filter { it.tagName == name }
        fun text(of: Element, name: String) = kids(of, name).firstOrNull()?.textContent.orEmpty()
        val items = kids(channel, "item").take(60).mapNotNull { item ->
            val link = sameSite(text(item, "link"), base) ?: return@mapNotNull null
            if (link == base) return@mapNotNull null
            val title = clean(text(item, "title"), 120)
            // The whole text the post has (the engine keeps a post's words under 500 characters; a page's may be longer): the app shows all of it when the post is opened.
            val body = clean(text(item, "description"), 1200)
            if (title.isEmpty() && body.isEmpty()) return@mapNotNull null
            val image = kids(item, "enclosure").firstOrNull()?.let { e ->
                if (e.getAttribute("type").startsWith("image/")) sameSite(e.getAttribute("url"), base)?.takeIf { it.endsWith(".jpg") || it.endsWith(".jpeg") } else null
            }
            // "photos 3": how many photos the post has (said only when more than one).
            val photos = kids(item, "category").firstNotNullOfOrNull { Regex("^photos (\\d{1,3})$").find(it.textContent.trim())?.groupValues?.get(1)?.toInt() } ?: 0
            // Each photo of a post with several (Media RSS), of this site, at most twelve: the app shows them all in a row.
            val more = kids(item, "media:content").mapNotNull { e -> sameSite(e.getAttribute("url"), base)?.takeIf { it.endsWith(".jpg") || it.endsWith(".jpeg") } }.distinct().take(12)
            Pair(JSONObject().put("title", title).put("text", body).put("link", link).put("image", image ?: "").put("at", seconds(text(item, "pubDate"))).apply { if (photos > 1) put("photos", photos); if (more.size > 1) put("images", JSONArray(more)) }, kids(item, "category").any { it.textContent.trim() == "post" })
        }
        // Only posts: a site's pages (About, Guestbook…) are in its feed too, but they are not news. The engine lists the newest last.
        val posts = items.filter { it.second }.map { it.first }.reversed().sortedByDescending { it.optLong("at") }.take(MAX_POSTS)
        return JSONObject().put("title", clean(text(channel, "title"), 60)).put("posts", JSONArray(posts))
    }
}
