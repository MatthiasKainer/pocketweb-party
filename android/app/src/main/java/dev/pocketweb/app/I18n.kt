package dev.pocketweb.app

import android.content.Context
import org.json.JSONObject
import java.io.File
import java.util.Locale

/**
 * The phone side's words (notifications, dialogs, messages for the screen) in the app's language. One catalogue per language
 * in assets/i18n/<lang>.json, keyed by stable ids, English the source; a message is a string with {name} placeholders or an
 * object {one, other} picked by the language's plural rules with {n}.
 *
 * The language is what the owner chose in the app's menu (the screen tells it with "language", kept in the preferences so
 * notifications use it while the app is closed), else the phone's, else English. JSON files rather than Android string
 * resources: the choice in the app has to win over the phone's language without restarting the app with another
 * configuration, the simulator (tools/sim) reads the same files, and the plain JVM tests read them without Robolectric.
 */
object I18n {
    private const val PREFS = "MainActivity"
    private const val KEY = "lang"

    /** Where a catalogue's text comes from: the app's assets once `init` ran, else the file in the source tree (JVM tests). */
    @Volatile private var open: (String) -> String? = { lang -> File("src/main/assets/i18n/$lang.json").takeIf { it.isFile }?.readText() }
    private val cache = HashMap<String, Words>()

    fun init(context: Context) {
        val app = context.applicationContext ?: context
        open = { lang -> runCatching { app.assets.open("i18n/$lang.json").bufferedReader().use { it.readText() } }.getOrNull() }
    }

    /** The languages there is a catalogue for. */
    val supported = listOf("en", "de")

    fun pick(tag: String?): String = tag.orEmpty().lowercase().split('-', '_').first().takeIf { it in supported } ?: ""

    /** The owner's choice ('' = the phone's language). */
    fun choice(context: Context): String = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, "").orEmpty()

    fun choose(context: Context, choice: String) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, pick(choice)).apply()
    }

    fun lang(context: Context): String = pick(choice(context)).ifEmpty { pick(Locale.getDefault().language).ifEmpty { "en" } }

    /** The words in the app's language. */
    fun words(context: Context): Words { init(context); return words(lang(context)).also { current = it } }

    /** The words last asked for with a context, for code that has none at hand (it runs after the app or a service did). */
    val now: Words get() = current ?: words("en")
    @Volatile private var current: Words? = null

    @Synchronized fun words(lang: String): Words = cache[lang] ?: run {
        val en = if (lang == "en") null else words("en")
        val all = runCatching { open(lang)?.let { JSONObject(it) } }.getOrNull()
        // Asked before the app was ready to read its files (opened by a share), nothing is kept: an empty list would be said as keys for good.
        Words(lang, all ?: JSONObject(), en).also { if (all != null) cache[lang] = it }
    }

    /** One language's catalogue; a key it lacks comes from English, a key English lacks is said as itself. */
    class Words(val lang: String, private val all: JSONObject, private val fallback: Words?) {
        val locale: Locale = if (lang == "en") Locale.UK else Locale.forLanguageTag(lang)

        fun has(key: String) = all.has(key)

        operator fun invoke(key: String, vararg vars: Pair<String, Any>): String {
            val raw = all.opt(key) ?: return fallback?.invoke(key, *vars) ?: key
            val text = if (raw is JSONObject) {
                val n = vars.firstOrNull { it.first == "n" }?.second as? Number
                raw.optString(plural(n), raw.optString("other"))
            } else raw.toString()
            return Regex("\\{(\\w+)\\}").replace(text) { m -> vars.firstOrNull { it.first == m.groupValues[1] }?.second?.let { v -> if (v is Number) number(v) else v.toString() } ?: m.value }
        }

        fun number(n: Number): String = java.text.NumberFormat.getInstance(locale).format(n)

        /** The plural category: Android's ICU rules on the phone; English and German share "one" for exactly 1 elsewhere. */
        private fun plural(n: Number?): String {
            val v = n?.toDouble() ?: 0.0
            return runCatching { android.icu.text.PluralRules.forLocale(locale).select(v) }.getOrNull() ?: if (v == 1.0) "one" else "other"
        }
    }
}
