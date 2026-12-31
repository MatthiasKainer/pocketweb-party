package dev.pocketweb.app

import org.json.JSONArray
import org.json.JSONObject

/** Deterministic execution for unambiguous user intent. Complex styling uses the same palette tool via AI. */
internal object DirectEdits {
 private val hues=mapOf(
  "black" to "#000000","jet black" to "#000000","pure black" to "#000000","pitch black" to "#000000",
  "charcoal" to "#242424","dark" to "#171717","white" to "#ffffff","off white" to "#faf9f5",
  "sunny yellow" to "#ffe066","yellow" to "#ffe066","lemon" to "#fff44f","mustard" to "#d4a017",
  "gold" to "#f4ce69","orange" to "#ffab68","peach" to "#ffd0b5","coral" to "#ff8c7c",
  "red" to "#c52b36","burgundy" to "#762638","pink" to "#f5b5d3","rose" to "#e8a4af",
  "purple" to "#8f6ac8","lavender" to "#d8ccf4","lilac" to "#d6b8eb","violet" to "#a88aef",
  "blue" to "#82b8ed","sky blue" to "#b4ddfa","navy" to "#142d51","royal blue" to "#3156b0",
  "green" to "#80c795","forest green" to "#21543e","mint" to "#c1edcf","sage" to "#bccdb0",
  "teal" to "#318f89","turquoise" to "#73dcd0","beige" to "#f2e5d0","cream" to "#fff4d9",
  "brown" to "#a47c60","terracotta" to "#ce8266","gray" to "#d9d9d9","grey" to "#d9d9d9",
  "schwarz" to "#000000","gelb" to "#ffe066","sonnengelb" to "#ffe066","weiß" to "#ffffff",
  "grün" to "#80c795","blau" to "#82b8ed","grau" to "#d9d9d9")
 private val colorPattern="(?:#[0-9a-f]{6}|#[0-9a-f]{3}|"+hues.keys.sortedByDescending{it.length}.joinToString("|"){Regex.escape(it)}+")"
 fun normalizedColor(raw:String):String? {
  val name=raw.trim().lowercase()
  return hues[name]?:when{
   name.matches(Regex("#[0-9a-f]{6}"))->name
   name.matches(Regex("#[0-9a-f]{3}"))->"#"+name.drop(1).map{""+it+it}.joinToString("")
   else->null
  }
 }
 private fun color(name:String)=normalizedColor(name)
 /** The tool calls of a request that needs no model, or null when one has to read it. */
 fun plan(request:String,plan:JSONObject,activePage:String,selectedSection:Int):JSONArray?=
  header(request,plan)?:corners(request,activePage,selectedSection)?:palette(request,plan,activePage)
   ?:AiEditPlanner.localDesign(request,plan)?.let{ToolEditPlanner.paletteTools(it)}
 fun palette(request:String,plan:JSONObject,activePage:String):JSONArray? {
  val words=request.lowercase().trim().trimEnd('.','!','?').replace(Regex("\\s+")," ")
  var scope="site"
  // Strip only a trailing negative appearance qualifier, not arbitrary instructions.
  var normalized=words.replace(Regex(",? (?:not|rather than|instead of) (?:light|bright|white|a light theme|a light page)$"),"")
   .replace(Regex("\\bweb\\s?page\\b"),"page")
   .replace(Regex("\\bblack\\s*(?:/|and|&|,|-)\\s*gr[ae]y\\b"),"black")
   .replace(Regex("\\bgr[ae]y\\s*(?:/|and|&|,|-)\\s*black\\b"),"black")
  val pages=ToolEditPlanner.pageList(plan)
  for(page in pages){
   val title=page.optString("title").lowercase()
   if(title.isBlank())continue
   val phrase="the "+title+" page"
   if(normalized.contains(phrase)){scope="page:"+page.optString("slug");normalized=normalized.replace(phrase,"this page");break}
  }
  if(Regex("\\bpage\\b").containsMatchIn(normalized)){
   if(scope=="site"&&pages.any{it.optString("slug")==activePage})scope="page:"+activePage
  }
  val subject="(?:(?:the |my )?(?:this |current |entire |whole )?(?:page|site|website|palette|colou?rs?|theme)|it|everything)"
  val patterns=listOf(
   "^(?:please )?i (?:want|would like) $subject (?:to be|to become|in) ($colorPattern)(?: (?:palette|theme|colou?r scheme))?$",
   "^(?:please )?(?:make|turn|change|set|paint) $subject (?:to |be |a |an )?($colorPattern)(?: (?:page|site|website|palette|theme|colou?r scheme))?$",
   "^(?:please )?(?:give (?:me|it|the site|the website|this page)|i (?:want|would like)|use|make(?: me)?) (?:a |an )?($colorPattern)(?: (?:page|website|site|palette|theme|colou?r scheme))?$",
   "^(?:a |an )?($colorPattern)(?: (?:page|website|site|palette|theme|colou?r scheme))?$",
   "^(?:make it |make the page |make the site )?(black|jet black|pure black|pitch black)[, ]+not blue$"
  )
  // Named theme selection is not a request to replace the user's palette.
  if(normalized.matches(Regex("^(?:use|switch to|apply|set) (?:the )?(?:"+SitePalettes.colors.keys.joinToString("|")+") theme$")))return null
  for(pattern in patterns){
   val m=Regex(pattern).matchEntire(normalized)?:continue
   // An isolated correction can refer to an accent on a light site. Keep the
   // old targeted correction behavior unless the background itself is blue.
   if(normalized=="black, not blue"){
    val bg=AiEditPlanner.effectiveColors(plan).getValue("background")
    val r=bg.substring(1,3).toInt(16);val b=bg.substring(5,7).toInt(16)
    if(b-r<6)return null
   }
   val hex=color(m.groupValues[1])?:continue
   return JSONArray().put(JSONObject().put("tool","set_palette").put("scope",scope).put("background",hex))
  }
  return null
 }
 fun corners(request:String,activePage:String,selectedSection:Int):JSONArray? {
  val words=request.lowercase().trim().trimEnd('.','!','?').replace(Regex("\\s+")," ")
  val direct=Regex("^(?:please )?(?:no rounded (?:borders|corners)|(?:remove|disable) (?:all )?(?:rounded (?:borders|corners)|border radius|corner rounding)|(?:use|make) (?:all )?(?:square|sharp) corners|(?:make|set) (?:all )?(?:corners|borders) (?:square|sharp|unrounded))$").matches(words)
  val scoped=Regex("^(?:please )?(?:make|set) (?:the |this |current )?(page|card|section)(?:'s)? (?:corners|borders) (?:square|sharp|unrounded)$").matchEntire(words)
  if(!direct&&scoped==null)return null
  val target=scoped?.groupValues?.get(1)
  if(target in setOf("card","section")&&selectedSection<0)return null
  val scope=when(target){"page"->"page:$activePage";"card","section"->"section:$activePage:$selectedSection";else->"site"}
  return JSONArray().put(ToolEditPlanner.setDesign(scope,"card.radius",0))
   .put(ToolEditPlanner.setDesign(scope,"media.radius",0)).apply{
    if(!scope.startsWith("section:"))put(ToolEditPlanner.setDesign(scope,"button.radius",0))
   }
 }
 fun header(request:String,plan:JSONObject):JSONArray? {
  val words=request.trim().trimEnd('.','!','?')
  val header="(?:header|brand|site title|website name|site name|website title)"
  val patterns=listOf(
   "^(?:the )?(.+?) (?:on|in) (?:the )?(?:site |website )?$header,?\\s*(?:replace|change) (?:it )?(?:with|to) (.+)$",
   "^(?:please )?(?:replace|change) (.+?) (?:on|in) (?:the )?$header (?:with|to) (.+)$",
   "^(?:please )?(?:replace|change) (.+?) (?:with|to) (.+?) (?:on|in) (?:the )?$header$"
  )
  for(pattern in patterns){
   val m=Regex(pattern,RegexOption.IGNORE_CASE).matchEntire(words)?:continue
   val from=m.groupValues[1].trim().trim('"','\'','“','”')
   val to=m.groupValues[2].trim().trim('"','\'','“','”')
   if(from.isEmpty()||to.isEmpty())return null
   if(!plan.optString("title").contains(from,ignoreCase=true))return null
   return JSONArray().put(JSONObject().put("tool","replace_text").put("target","site:title").put("from",from).put("to",to))
  }
  val rename=Regex("^(?:please )?(?:rename|change|set) (?:the )?(?:site|website|"+header+") (?:to|as) (.+)$",RegexOption.IGNORE_CASE).matchEntire(words)
  if(rename!=null)return JSONArray().put(ToolEditPlanner.setText("site:title",rename.groupValues[1].trim().trim('"','\'')))
  return null
 }
}
