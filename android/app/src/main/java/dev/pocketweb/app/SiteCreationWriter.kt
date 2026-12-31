package dev.pocketweb.app

import org.json.JSONArray
import org.json.JSONObject

/** The starter owns structure; the small model only writes short copy fields. */
internal object SiteCreationWriter {
 /** The site's first name, from the request itself, until the model writes one. */
 fun titleFrom(prompt:String,fallback:String):String{
  var text=prompt.trim().lineSequence().first()
  text=text.replace(Regex("(?i)^(please\\s+)?(create|build|make|design|write)\\s+(me\\s+)?(a|an|the)\\s+"),"")
  text=text.replace(Regex("(?i)^a\\s+"),"")
  text=text.replace(Regex("[.!?].*$"),"").trim()
  if(text.length<2)text=fallback
  return text.replaceFirstChar{if(it.isLowerCase())it.titlecase() else it.toString()}.take(90)
 }
 private val toys=setOf("badges","stickers","pet","tune")
 fun prompt(request:String,plan:JSONObject,page:JSONObject,only:List<String>?=null,voice:String="",language:String="",named:Boolean=false):String {
  val home=page.optString("slug")=="home"
  val slots=page.optJSONArray("sections")?:JSONArray()
  val example=JSONObject()
  if(only==null){
   if(home){if(!named)example.put("site_title","Short site name");example.put("tagline","Short tagline")}
   example.put("nav_title",if(home)"Home" else "Short navigation label").put("heading","Page headline").put("intro","One short sentence")
  }else if("intro" in only)example.put("intro","One short sentence")
  val roles=mutableListOf<String>()
  for(i in 0 until slots.length()){
   val slot=slots.getJSONObject(i)
   val kind=slot.optString("kind")
   // Running text has its words already; the other playful parts only want a heading (retro.rs KINDS).
   if(kind=="ticker")continue
   val n=i+1
   roles.add("s"+n+": "+slot.optString("title")+" ("+slot.optString("kind","text")+")")
   if(only==null)example.put("s"+n+"_title","Short heading")
   if(if(only==null)kind !in toys else "s"+n+"_text" in only)example.put("s"+n+"_text","One useful sentence")
  }
  val styling=if(home&&only==null&&voice.isEmpty())"""
Optional: only if the user explicitly requested custom colors, add background, foreground, accent, card or soft as #RRGGBB strings. Only if explicitly requested, font (serif/sans/mono), radius (sharp/soft/round), spacing (compact/normal/airy) or motion (none/gentle/playful). Do not change theme or layout.
""".trimIndent() else ""
  return """
Write visitor-facing copy for ONE website page in the user's language. Return one flat JSON object, only short strings. No arrays, no nested objects, no HTML, no markdown. Use the example's keys; do not generate a website plan. Headings at most 50 characters, each body/intro one short sentence (under 130 characters). No invented facts, credentials, prices, personal details, or collection entries. Avoid placeholders and instructions to the owner. For collection text invite visitors to browse future entries.${if(language.isEmpty())"" else "\n"+language}
Website: ${plan.optString("title")}
Selected appearance: ${plan.optString("theme")} palette, ${plan.optJSONObject("design")?.optString("layout").orEmpty()} layout. The selected style is already applied; do not generate replacement styles unless the user's request explicitly asks for a visual change.
Page: ${page.optString("title")} (${page.optString("slug")})
Slots: ${roles.joinToString("; ")}
User request: $request
${if(voice.isEmpty())"" else "Write in this voice, in the user's language, and have fun with it: $voice"}
$styling
Return this shape with real copy: $example
""".trimIndent()
 }
}
