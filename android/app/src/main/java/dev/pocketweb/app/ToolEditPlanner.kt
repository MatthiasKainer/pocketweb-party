package dev.pocketweb.app

import org.json.JSONArray
import org.json.JSONObject

/** The model produces only bounded calls into the Rust transaction interpreter. */
internal object ToolEditPlanner {
 data class Reply(val tools:JSONArray,val done:Boolean)
 fun addPage(name:String)=JSONObject().put("tool","add_page").put("name",name)
 fun setText(target:String,value:String)=JSONObject().put("tool","set_text").put("target",target).put("value",value)
 fun addSection(page:String,title:String,text:String)=JSONObject().put("tool","add_section").put("page",page).put("title",title).put("text",text)
 fun setDesign(scope:String,token:String,value:Any)=JSONObject().put("tool","set_design").put("scope",scope).put("token",token).put("value",value)
 fun paletteTools(patch:JSONObject):JSONArray {
  val calls=JSONArray()
  if(patch.has("theme"))calls.put(JSONObject().put("tool","set_theme").put("theme",patch.getString("theme")))
  val colors=patch.optJSONObject("design")?:JSONObject()
  val aliases=mapOf("background" to "page.background","foreground" to "page.color","accent" to "accent.color","card" to "card.background","soft" to "secondary.background")
  for((key,token) in aliases)if(colors.has(key))calls.put(setDesign("site",token,colors.get(key)))
  return calls
 }
 fun append(previous:JSONArray,next:JSONArray):JSONArray {
  val all=JSONArray(previous.toString())
  for(i in 0 until next.length())all.put(next.getJSONObject(i))
  require(all.length()<=24){"Too many edits in one request. Split it into smaller changes."}
  return all
 }
 fun pageList(plan:JSONObject):List<JSONObject>{
  val pages=plan.optJSONArray("pages")?:JSONArray()
  return (0 until pages.length()).mapNotNull{pages.optJSONObject(it)}
 }
 fun newPages(before:JSONObject,after:JSONObject):List<JSONObject>{
  val old=pageList(before).map{it.optString("slug")}.toSet()
  return pageList(after).filter{it.optString("slug") !in old}
 }
 fun defaultPageContent(page:JSONObject):JSONArray {
  val slug=page.getString("slug")
  val blog=slug=="blog"
  val title=page.getString("title")
  val calls=JSONArray().put(setText("$slug:intro",if(blog)"Posts and updates." else "Explore $title."))
  return if(blog)calls.put(collectionSection(slug)) else calls.put(addSection(slug,"Overview","Add details here."))
 }
 fun collectionSection(slug:String)=addSection(slug,"Posts","Browse the latest posts.").put("kind","collection")
 fun reply(raw:JSONObject,max:Int=3,allowed:Set<String> = EditAgent.nativeToolNames):Reply {
  AiEditPlanner.cannotDo(raw)?.let{throw IllegalArgumentException(it)}
  val calls=raw.optJSONArray("tools")?:raw.optJSONArray("calls")?:if(raw.has("tool"))JSONArray().put(raw) else JSONArray()
  val done=raw.optBoolean("done",true)
  require(calls.length()<=max){"Return at most $max small tool calls."}
  if(calls.length()==0){
   require(raw.has("done")&&done){"Return a tool call or done=true."}
   return Reply(calls,true)
  }
  val normalized=JSONArray()
  for(i in 0 until calls.length()){
   val call=calls.optJSONObject(i)?:throw IllegalArgumentException("Expected a tool object.")
   val clean=JSONObject(call.toString())
   clean.remove("done")
   if(clean.optString("tool")=="set_palette"){
    // Nano sees the historic "soft" name in older saved sites. Canonicalize
    // the known alias, but still let Rust reject truly unknown tool fields.
    if(clean.has("soft")){
     if(!clean.has("secondary"))clean.put("secondary",clean.get("soft"))
     clean.remove("soft")
    }
    for(key in listOf("background","foreground","accent","card","secondary")){
     val rawColor=clean.opt(key) as? String?:continue
     DirectEdits.normalizedColor(rawColor)?.let{clean.put(key,it)}
    }
   }
   require(clean.optString("tool") in allowed){"Unknown edit tool: "+clean.optString("tool")+". Choose an available tool: "+allowed.joinToString(", ")}
   if(clean.optString("tool")=="add_page")require(calls.length()==1){"Add the page first; its content is filled in the next step."}
   normalized.put(clean)
  }
  return Reply(normalized,done)
 }
 fun fillReply(raw:JSONObject,slug:String):JSONArray {
  val calls=reply(raw,4).tools
  require(calls.length()>0){"Fill the new page using text and section tools."}
  for(i in 0 until calls.length()){
   val call=calls.getJSONObject(i)
   when(call.optString("tool")){
    "set_text"->require(call.optString("target").startsWith("$slug:")&&call.optString("target")!="$slug:title"){"Only fill the newly added page. Do not rename it."}
    "add_section"->require(call.optString("page")==slug){"Only fill the newly added page."}
    else->throw IllegalArgumentException("Use set_text and add_section to fill the page.")
   }
  }
  return calls
 }
 fun tokens(registry:JSONArray):String {
  val groups=linkedMapOf<String,MutableList<String>>()
  for(i in 0 until registry.length()){
   val r=registry.getJSONObject(i)
   val type=r.getString("type")
   val key=r.getString("key")
   val scopes=r.getJSONArray("scopes")
   val scope=(0 until scopes.length()).joinToString(","){scopes.getString(it)}
   val group="$type ($scope)"
   groups.getOrPut(group){mutableListOf()}.add(key)
  }
  return groups.entries.joinToString("\n"){it.key+": "+it.value.joinToString(",")}
 }
 private fun context(plan:JSONObject,activePage:String):String{
  val pages=JSONArray()
  val allPages=pageList(plan)
  val relevant=allPages.filter{it.optString("parent").isBlank()||it.optString("slug")==activePage}
  for(page in (relevant+allPages.filter{it.optString("parent").isNotBlank()&&it.optString("slug")!=activePage}.takeLast(10)).distinctBy{it.optString("slug")}){
   val slug=page.optString("slug")
   val p=JSONObject().put("slug",slug).put("name",page.optString("title"))
    .put("heading",page.optString("heading")).put("styles",page.optJSONObject("styles")?:JSONObject())
    .put("parent",page.optString("parent"))
   val sections=page.optJSONArray("sections")?:JSONArray()
   val blocks=JSONArray()
   for(i in 0 until sections.length()){
    val s=sections.optJSONObject(i)?:continue
    val block=JSONObject().put("index",i).put("title",s.optString("title"))
     .put("styles",s.optJSONObject("styles")?:JSONObject())
    if(slug==activePage)block.put("text",s.optString("text").take(240))
    blocks.put(block)
   }
   if(slug==activePage)p.put("intro",page.optString("intro"))
   p.put("sections",blocks)
   pages.put(p)
  }
  return JSONObject().put("title",plan.optString("title")).put("tagline",plan.optString("tagline"))
   .put("theme",plan.optString("theme")).put("colors",JSONObject(AiEditPlanner.effectiveColors(plan)))
   .put("design",plan.optJSONObject("design")?:JSONObject()).put("pages",pages).toString()
 }
 fun prompt(request:String,plan:JSONObject,activePage:String,registry:JSONArray,completed:JSONArray,selectedSection:Int=-1):String = """
Edit the website using only these tools. JSON only. Up to 3 calls per reply:
{"tools":[{"tool":"set_text","target":"home:heading","value":"New heading"}],"done":true}
Use done=false only if another round is required. The app applies tools in order to a draft and saves once.
Tools:
add_page: {"tool":"add_page","name":"Blog"} (automatically creates navigation and default slots; the app asks separately to fill new pages)
set_text: {"tool":"set_text","target":"home:section:0:text","value":"New text"}
Text targets site:title (brand name in the header on every page), site:tagline (eyebrow), slug:title (navigation), slug:heading (large page headline), slug:intro, slug:section:0:title/text. Index starts at 0.
replace_text: {"tool":"replace_text","target":"site:title","from":"Your Name","to":"vanilla"} replaces only the named substring, including placeholder brackets. Use this for replacement requests.
add_section: {"tool":"add_section","page":"home","title":"Heading","text":"Short text"} optional index and kind (text/contact/collection). A collection is a list of independent content pages, not an article.
remove_page: {"tool":"remove_page","page":"about"}; remove_section: {"tool":"remove_section","page":"home","index":0}; move_section: {"tool":"move_section","page":"home","index":0,"to":1}.
set_palette: {"tool":"set_palette","scope":"site","background":"#ffe066"} derives harmonious card, accent, secondary and readable text colors from the exact requested hue. Optional foreground, accent, card, secondary hex values. The old name soft means secondary; use secondary in tool calls. Use this for an overall color or palette request; black is #000000, black/gray means a neutral black palette (not navy), sunny yellow is #ffe066. If the user refers to this webpage, use page:<visible slug>; whole website uses site. Do not select a preset instead of the requested color.
set_theme: {"tool":"set_theme","theme":"warm"} (${SitePalettes.names}). Only use if a named theme is requested. Theme changes preserve all explicit colors.
set_design: {"tool":"set_design","scope":"page:home","token":"card.background","value":"#dddddd"}.
Scope site, page:<slug>, section:<slug>:<index>. More specific inherits and overrides less specific. Null resets to inherited/default. Color=#RRGGBB; numbers have no units; weight=100..900 by 100; columns=1..4. For square corners set card.radius, media.radius, button.radius to the NUMBER 0, not "none" or "0px". For section scope only card.radius and media.radius are allowed.
Allowed tokens grouped by type and allowed scope:
${tokens(registry)}
Change only what the user asks. Never overwrite an existing post, product, or other entry to add a new one. New content entries are created through the interview flow; if asked to add an entry here, return {"cannot_do":"Use Add content to create a new entry."}. No arbitrary CSS/HTML, no invented facts or media. Use page/section scope when requested; site scope for global changes. Use only a single add_page call in a reply containing add_page. Do not repeat completed tools. If unsupported return {"cannot_do":"specific reason"}.
Visible page: $activePage
Selected section index: $selectedSection (-1 means no section selected). "This card" or "this section" means the selected section; do not apply it globally.
Completed tools: ${completed}
Current staged site: ${context(plan,activePage)}
User request: $request
""".trimIndent()
 fun fillPrompt(request:String,site:JSONObject,page:JSONObject):String{
  val slug=page.getString("slug")
  return """
A new page already exists. Fill it using the same edit tools, not an entire page object.
Return short JSON, at most 3 calls:
{"tools":[{"tool":"set_text","target":"$slug:intro","value":"Brief relevant introduction"},{"tool":"add_section","page":"$slug","title":"Relevant heading","text":"Brief starter content"}],"done":true}
Use the new page slug only. Keep content brief, useful and consistent with the site's subject and language. Do not invent personal facts. Use editable starter text when details are unknown. For a blog landing page, set its introduction and use an add_section call with kind="collection" for its Posts list. Do not invent a first article.
Site: ${site.optString("title")} — ${site.optString("tagline")}
New page: ${page.optString("title")} ($slug)
Request: $request
""".trimIndent()
 }
}
