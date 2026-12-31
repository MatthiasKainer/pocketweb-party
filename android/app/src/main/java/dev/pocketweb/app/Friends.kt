package dev.pocketweb.app

import org.json.JSONArray
import org.json.JSONObject

/**
 * The "Friends" block: a links section on the home page with the sites of friends, by their names. Visitors go from one
 * friend's site to the next, and each owner sees those visits. It is added only when the owner taps for it, and is then an
 * ordinary links section: edited, moved or removed like any other.
 */
internal object Friends {
    const val TITLE = "Friends"
    const val TEXT = "Sites by friends of mine."
    private const val MAX = 12

    /** A link without what follows "?" (the marker `from` adds). */
    fun bare(link: String) = link.substringBefore('?')

    /** Whether any links section of the site already points at `link` (with or without a marker). */
    fun has(plan: JSONObject, link: String): Boolean = sections(plan).any { s ->
        s.optString("kind") == "links" && s.optJSONArray("rows").let { r -> (0 until (r?.length() ?: 0)).any { bare(r!!.optJSONArray(it)?.optString(1).orEmpty()) == bare(link) } }
    }

    /**
     * The plan with `link` (named `title`) in the Friends block of the home page, made when there is none; null when it is on the site
     * already or the block is full. `from` (this site's address) goes on the link as `?pw-from=`, so the directory can count the
     * visitors this site sends there, for both sites; it takes the marker off before the visitor's page is fetched.
     */
    fun add(plan: JSONObject, title: String, link: String, from: String = ""): JSONObject? {
        if (has(plan, link)) return null
        val pages = plan.optJSONArray("pages") ?: return null
        val home = (0 until pages.length()).mapNotNull { pages.optJSONObject(it) }.firstOrNull { it.optString("parent").isEmpty() } ?: return null
        val list = home.optJSONArray("sections") ?: JSONArray().also { home.put("sections", it) }
        val block = (0 until list.length()).mapNotNull { list.optJSONObject(it) }.lastOrNull { it.optString("kind") == "links" && it.optString("title") == TITLE }
            ?: JSONObject().put("title", TITLE).put("text", TEXT).put("kind", "links").put("rows", JSONArray()).also { list.put(it) }
        val rows = block.optJSONArray("rows") ?: JSONArray().also { block.put("rows", it) }
        if (rows.length() >= MAX) return null
        rows.put(JSONArray().put(title).put(bare(link) + if (Regex("[0-9a-f]{64}").matches(from)) "?pw-from=$from" else ""))
        return plan
    }

    private fun sections(plan: JSONObject): List<JSONObject> {
        val pages = plan.optJSONArray("pages") ?: return emptyList()
        return (0 until pages.length()).mapNotNull { pages.optJSONObject(it) }.flatMap { p -> p.optJSONArray("sections").let { s -> (0 until (s?.length() ?: 0)).mapNotNull { s!!.optJSONObject(it) } } }
    }
}
