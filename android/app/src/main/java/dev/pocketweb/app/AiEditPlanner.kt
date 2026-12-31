package dev.pocketweb.app

import org.json.JSONArray
import org.json.JSONObject

/** Each model todo is a single validated, undoable Rust edit. */
internal data class AiTodo(val target:String,val kind:String,val instruction:String){
 val label:String get()=when(kind){
  "design","site"->"Personalize website design"
  "sections"->"Edit sections on "+target
  "add-page"->"Add one page"
  "remove-page"->"Remove "+target
  else->"Edit "+target
 }
}
internal data class AiTodoPlan(val todos:List<AiTodo>,val cannotDo:List<String>,val note:String="")
internal object AiEditPlanner {
 private val pageKinds=setOf("text","page","sections","remove-page")
 private val siteKinds=setOf("design","site","add-page")
 fun preset(user:String):JSONObject? {
  val words=user.lowercase().trim().trimEnd('.','!','?').replace(Regex("\\s+")," ")
  val named=Regex("^(?:use|switch to|apply|set) (?:the )?("+SitePalettes.colors.keys.joinToString("|")+") theme$").matchEntire(words)
  if(named!=null)return JSONObject().put("theme",named.groupValues[1])
  val theme=when {
   words in setOf("warm colors","warmer colors","warm colours","warmer colours","make the colors warmer","make the colours warmer","give it warmer colors","give it warmer colours","make it warmer","make the site warmer","make the website warmer","use warm colors","use warm colours","use warmer colors","use warmer colours","wärmere farben","mach die farben wärmer","wärmere farben bitte","use warm theme","use the warm theme")->"warm"
   words in setOf("dark mode","make it dark","make the site dark","make the website dark","use dark mode","use night theme","use the night theme","switch to dark mode","dunkler modus")->"night"
   words in setOf("light mode","make it light","use light mode","use minimal theme","use the minimal theme","switch to light mode")->"minimal"
   words in setOf("use editorial theme","use the editorial theme")->"editorial"
   else->return null
  }
  val colors=when(theme){
   "warm"->listOf("#faf2e8","#29241f","#a34832")
   "night"->listOf("#171717","#f5f5f5","#d4d4d4")
   "minimal"->listOf("#ffffff","#1c2326","#2a5b60")
   else->listOf("#faf8f1","#1b2c2b","#32695d")
  }
  val full=if(theme=="night")listOf("#171717","#f5f5f5","#d4d4d4","#333333","#262626") else palettes.getValue(theme)
  return JSONObject().put("theme",theme).put("design",JSONObject().put("background",colors[0]).put("foreground",colors[1]).put("accent",colors[2]).put("soft",full[3]).put("card",full[4]))
 }
 private val paletteRoles=listOf("background","foreground","accent","soft","card")
 private val palettes=SitePalettes.colors
 private val namedColors=mapOf(
  "black" to "#000000","white" to "#ffffff","gray" to "#808080","grey" to "#808080",
  "red" to "#b91c1c","blue" to "#2563eb","navy" to "#172554","green" to "#167349",
  "teal" to "#0f766e","orange" to "#c2410c","yellow" to "#eab308","purple" to "#7e22ce",
  "pink" to "#be185d","brown" to "#854d0e","beige" to "#f5f0e5",
  "schwarz" to "#000000","weiß" to "#ffffff","weiss" to "#ffffff","grau" to "#808080",
  "blau" to "#2563eb","rot" to "#b91c1c","grün" to "#167349")
 private val colorWord="(?:#[0-9a-f]{6}|"+namedColors.keys.joinToString("|")+")"
 private fun color(value:String):String?=namedColors[value]?:value.takeIf{it.matches(Regex("#[0-9a-f]{6}"))}
 private fun channels(hex:String):List<Int> = (1..5 step 2).map{hex.substring(it,it+2).toInt(16)}
 private fun luminance(hex:String):Double {
  val v=channels(hex).map{val x=it/255.0;if(x<=0.04045)x/12.92 else Math.pow((x+0.055)/1.055,2.4)}
  return 0.2126*v[0]+0.7152*v[1]+0.0722*v[2]
 }
 private fun readable(ink:String,bg:String):Boolean {
  val a=luminance(ink);val b=luminance(bg)
  return (maxOf(a,b)+0.05)/(minOf(a,b)+0.05)>=4.5
 }
 private fun matchesColor(hex:String,name:String):Boolean {
  val (r,g,b)=channels(hex)
  return when(name){
   "blue","blau","navy"->b>=r+6 && b>=g-8
   "gray","grey","grau"->maxOf(r,g,b)-minOf(r,g,b)<=8 && r in 40..235
   "black","schwarz"->maxOf(r,g,b)<=35
   "white","weiß","weiss"->minOf(r,g,b)>=235
   else->hex.equals(color(name),true)
  }
 }
 fun effectiveColors(current:JSONObject):Map<String,String> {
  val base=palettes[current.optString("theme")]?:palettes.getValue("editorial")
  val design=current.optJSONObject("design")
  val styles=design?.optJSONObject("styles")
  val aliases=mapOf("background" to "page.background","foreground" to "page.color","accent" to "accent.color","soft" to "secondary.background","card" to "card.background")
  return paletteRoles.mapIndexed{i,k->k to (styles?.optString(aliases.getValue(k))?.lowercase()?.let{color(it)}?:design?.optString(k)?.lowercase()?.let{color(it)}?:base[i])}.toMap()
 }
 // Only execute unambiguous single-color edits locally. Mixed prose and
 // content changes still go through AI.
 fun localDesign(user:String,current:JSONObject):JSONObject? {
  preset(user)?.let{return it}
  val words=user.lowercase().trim().trimEnd('.','!','?').replace(Regex("\\s+")," ")
  val colors=effectiveColors(current)
  val result=JSONObject()
  val roles="(?:card backgrounds?|cards?|background|page background|site background|text|text color|foreground|accent|accent color|borders?|border color|secondary color)"
  val explicit=Regex("^(?:please )?(?:make|change|set|turn|use) (?:the )?($roles)(?: colou?rs?)? (?:to |be )?($colorWord)$").matchEntire(words)
   ?:Regex("^(?:the )?($roles)(?: colou?rs?)? (?:are|is) (?:still )?$colorWord[,; ]+(?:but )?(?:should be|make (?:them|it)) ($colorWord)$").matchEntire(words)
  if(explicit!=null){
   val role=when(explicit.groupValues[1]){
    "card","cards","card background","card backgrounds"->"card"
    "text","text color","foreground"->"foreground"
    "accent","accent color"->"accent"
    "border","borders","border color","secondary color"->"soft"
    else->"background"
   }
   val requested=explicit.groupValues[2]
   val value=if(role=="card"&&requested in setOf("gray","grey","grau"))"#d9d9d9" else color(requested)!!
   result.put(role,value)
   if(role=="background"&&!readable(colors.getValue("foreground"),value))
    result.put("foreground",if(luminance(value)>0.179)"#000000" else "#ffffff")
   return JSONObject().put("design",result)
  }
  val correction=Regex("^($colorWord)[, ]+not ($colorWord)$").matchEntire(words)
  if(correction!=null){
   val wanted=correction.groupValues[1];val rejected=correction.groupValues[2]
   val matching=paletteRoles.filter{matchesColor(colors.getValue(it),rejected)}
   if(matching.isEmpty())return null
   val value=color(wanted)!!
   for(role in matching){
    val chosen=if(wanted in setOf("black","schwarz")&&role in setOf("card","soft")&&"background" in matching){
     if(role=="card")"#252525" else "#404040"
    }else value
    result.put(role,chosen)
   }
   val bg=result.optString("background",colors.getValue("background"))
   val fg=result.optString("foreground",colors.getValue("foreground"))
   if(!readable(fg,bg))result.put("foreground",if(luminance(bg)>0.179)"#000000" else "#ffffff")
   if(result.has("accent")&&!readable(result.getString("accent"),bg))
    result.put("accent",if(luminance(bg)>0.179)"#000000" else "#ffffff")
   return JSONObject().put("design",result)
  }
  return null
 }
 private fun pageSlug(title:String):String {
  val ascii=java.text.Normalizer.normalize(title,java.text.Normalizer.Form.NFD).replace(Regex("\\p{M}"),"")
  return ascii.lowercase().replace(Regex("[^a-z0-9]+"),"-").trim('-').take(35).trimEnd('-').ifBlank{"page"}
 }
 private fun newPage(title:String,current:JSONObject,intro:String="",heading:String=title,section:JSONObject?=null):JSONObject {
  if(title.isBlank()||title.codePointCount(0,title.length)>70)throw IllegalArgumentException("Choose a page name of at most 70 characters.")
  val pages=current.optJSONArray("pages")?:JSONArray()
  if(pages.length()>=6)throw IllegalArgumentException("Maximum six pages.")
  val slug=pageSlug(title)
  if(slug in setOf("pages","search","assets","style","manifest"))throw IllegalArgumentException("Choose a different page name.")
  for(i in 0 until pages.length()){
   if(pages.optJSONObject(i)?.optString("slug")==slug)throw IllegalArgumentException("A page named "+title+" already exists.")
  }
  val blog=slug=="blog"
  val sections=JSONArray()
  if(section!=null)sections.put(section)
  else if(blog)sections.put(JSONObject().put("title","First post").put("text","Write your first post here."))
  return JSONObject().put("slug",slug).put("title",title).put("heading",heading.ifBlank{title})
   .put("intro",intro.ifBlank{if(blog)"Posts and updates." else "Write an introduction here."}).put("sections",sections)
 }
 fun simplePageName(user:String):String? {
  val words=user.trim().trimEnd('.','!','?')
  if(Regex("(?i)\\b(?:and|then|also)\\s+(?:add|change|remove|delete|rewrite|make|set)\\b").containsMatchIn(words))return null
  val title=when{
   words.matches(Regex("(?i)^(?:please )?(?:add|create) (?:a |an |the )?(?:new )?blog page$"))->"Blog"
   words.matches(Regex("(?i)^(?:please )?(?:add|create) (?:a |an |the )?(?:new )?(?:about|contact|portfolio|projects|gallery|services|news|faq) page$"))->
    words.substringBeforeLast(" ").substringAfterLast(" ").replaceFirstChar{it.uppercase()}
   else->Regex("(?i)^(?:please )?(?:add|create) (?:a |an |the )?(?:new )?page (?:called|named|titled) (.{1,70})$").matchEntire(words)?.groupValues?.get(1)?.trim()?.trim('"','\'')
  }?:return null
  return title
 }
 fun localPage(user:String,current:JSONObject):JSONObject? {
  val title=simplePageName(user)?:return null
  return JSONObject().put("add_pages",JSONArray().put(newPage(title,current)))
 }
 fun usablePageResponse(response:JSONObject,current:JSONObject):JSONObject {
  val body=response.optJSONObject("page")?:response.optJSONObject("result")?:response
  if(cannotDo(body)!=null)return body
  val title=(body.opt("title") as? String)?.trim().orEmpty()
  if(title.isEmpty())throw IllegalArgumentException("AI returned no page name.")
  val heading=(body.opt("heading") as? String)?.trim().orEmpty()
  val intro=(body.opt("intro") as? String)?.trim().orEmpty()
  val section=body.optJSONObject("section")?:body.optJSONArray("sections")?.optJSONObject(0)
  return JSONObject().put("page",newPage(title,current,intro,heading,section))
 }
 fun directSite(user:String):AiTodo? {
  val words=user.lowercase()
  if(Regex("^(?:please )?(?:add|create) (?:a |an |the )?(?:new )?page (?:about|for|with) .+").matches(words))
   return AiTodo("site","add-page",user)
  val scoped=Regex("\\b(page|section|block|paragraph|headline|intro|navigation|home|about|projects|contact|blog|seite|abschnitt|überschrift)\\b").containsMatchIn(words)
  val compound=Regex("\\b(and|also|then|und|auch|danach)\\b").containsMatchIn(words)
  if(compound&&Regex("\\b(add|remove|delete|rewrite|shorten|write|translate|text|copy|löschen|umschreiben|kürzen)\\b").containsMatchIn(words))return null
  val appearance=Regex("\\b(colou?rs?|palette|theme|font|typography|layout|spacing|corners?|rounded|radius|animation|motion|background|accent|cards?|borders?|design|style|dark|light|warmer|cooler|minimalist|farben?|schrift|abstand|hintergrund|dunkel|hell|wärmer)\\b").containsMatchIn(words) || Regex("^"+colorWord+"[, ]+not "+colorWord+"$").matches(words.trimEnd('.','!','?'))
  val metadata=Regex("\\b(site|website|webseite)\\b.{0,30}\\b(title|name|tagline|titel|name|slogan)\\b|\\b(rename the (site|website)|tagline|slogan)\\b").containsMatchIn(words)
  if(scoped && !Regex("\\b(all|every|whole|entire|site-wide|global|alle|gesamte)\\b").containsMatchIn(words))return null
  return when {
   metadata->AiTodo("site","site",user)
   appearance->AiTodo("site","design",user)
   else->null
  }
 }
 fun usableSiteResponse(response:JSONObject,kind:String):JSONObject {
  val body=response.optJSONObject("patch")?:response.optJSONObject("result")?:response
  if(cannotDo(body)!=null)return body
  val out=JSONObject()
  val theme=body.optString("theme")
  if(theme.isNotBlank()){
   if(theme !in SitePalettes.colors.keys)throw IllegalArgumentException("AI returned an unknown theme: "+theme.take(40))
   out.put("theme",theme)
  }
  val source=body.optJSONObject("design")?:body.optJSONObject("tokens")?:body.optJSONObject("styles")?:body
  val tokens=JSONObject()
  val enums=mapOf("font" to setOf("serif","sans","mono"),"layout" to (SitePalettes.layouts+setOf("grid","stack")),"radius" to setOf("sharp","soft","round"),"spacing" to setOf("compact","normal","airy"),"motion" to setOf("none","gentle","playful"))
  for(key in listOf("background","foreground","accent","card","soft")){
   if(!source.has(key))continue
   val value=source.optString(key)
   if(!value.matches(Regex("#[0-9a-fA-F]{6}")))throw IllegalArgumentException("AI returned invalid "+key+" color. Expected #RRGGBB.")
   tokens.put(key,value)
  }
  for((key,allowed) in enums){
   if(!source.has(key))continue
   val value=source.optString(key)
   if(value !in allowed)throw IllegalArgumentException("AI returned invalid "+key+".")
   tokens.put(key,value)
  }
  if(tokens.length()>0)out.put("design",tokens)
  if(kind=="site")for(key in listOf("title","tagline")){
   val value=body.opt(key) as? String
   if(!value.isNullOrBlank())out.put(key,value)
  }
  if(out.length()==0)throw IllegalArgumentException("AI returned no usable site-wide fields (keys: "+body.keys().asSequence().take(6).joinToString(", ").take(120)+").")
  return out
 }
 fun planningPrompt(user:String,current:JSONObject,activePage:String):String {
  val pages=current.optJSONArray("pages")?:JSONArray()
  val list=mutableListOf<String>()
  for(i in 0 until pages.length()){
   val p=pages.optJSONObject(i)?:continue
   list.add(p.optString("slug")+" ("+p.optString("title").take(50)+")")
  }
  return """
Plan only the requested website edit. Return JSON, no prose.
{"todos":[{"target":"home","kind":"text","instruction":"Shorten intro"}]}
For a site-wide appearance request: {"todos":[{"target":"site","kind":"design","instruction":"Change the requested style"}]}.
For changing the site name or tagline: {"todos":[{"target":"site","kind":"site","instruction":"Change requested site metadata"}]}.
At most 2 tasks. Each task changes one field or one section. Use target site for design/site/add-page; otherwise an existing page slug. Kinds: text, sections, design, site, add-page, remove-page.
Default to the visible page unless the user explicitly names another page or the whole site. Preserve unrelated content and facts. Never invent credentials. No backend, remote code or generated media.
If unsupported or too broad: {"cannot_do":"Explain what cannot be done; suggest a smaller request"}
Pages: ${list.joinToString(", ")}
Visible page: $activePage
Request: $user
""".trimIndent()
 }
 fun stepPrompt(todo:AiTodo,current:JSONObject):String {
  val pages=current.optJSONArray("pages")?:JSONArray()
  var page:JSONObject?=null
  for(i in 0 until pages.length()){
   val p=pages.optJSONObject(i)?:continue
   if(p.optString("slug")==todo.target){page=p;break}
  }
  val target=todo.target;val kind=todo.kind
  val instruction=todo.instruction
  // Keep the text context bounded without cutting JSON in the middle.
  val context=JSONObject()
  if(page!=null){
   context.put("title",page.optString("title"))
   context.put("heading",page.optString("heading"))
   context.put("intro",page.optString("intro"))
   val sections=page.optJSONArray("sections")?:JSONArray()
   val blocks=JSONArray()
   for(i in 0 until sections.length()){
    val section=sections.optJSONObject(i)?:continue
    blocks.put(JSONObject().put("index",i).put("title",section.optString("title"))
     .put("text",section.optString("text").take(220))
     .put("excerpt",section.optString("text").length>220))
   }
   context.put("sections",blocks)
  }
  val format=when(kind){
   "design","site"->"""
{"theme":"night"} or {"design":{"accent":"#123456"}}. Return ONLY requested tokens.
Themes ${SitePalettes.names}. Design background/foreground/accent/card/soft hex (card = section card background; soft = secondary surfaces and borders); font serif/sans/mono; layout grid/stack/${SitePalettes.layouts.joinToString("/")}; radius sharp/soft/round; spacing compact/normal/airy; motion none/gentle/playful. No page changes. For an explicitly requested site title or tagline (kind site), return only {"title":"Name"} or {"tagline":"Text"}.
"""
   "add-page"->"""
{"title":"Page","intro":"Short intro"}
Only the new page name and a short introduction. Optionally add one "section":{"title":"Heading","text":"Short paragraph"} if explicitly requested. The application creates the slug and heading. Keep it very short.
"""
   "remove-page"->"""{"confirm":true} only if the user explicitly asked to remove this page."""
   "sections"->"""
For editing existing text, use {"field":"section:0:text","value":"New text"} or section:0:title (zero-based index).
For adding a section, use {"append_section":{"title":"Heading","text":"Short paragraph"}}.
Never return the complete section list.
"""
   else->"""
{"field":"heading","value":"New headline"} or {"field":"intro","value":"New intro"} or {"field":"section:0:text","value":"New text"} or {"field":"section:0:title","value":"New heading"}.
Return exactly one changed field. Limits: heading 110, intro 480, section title 100, section text 950 characters. Keep unchanged facts.
"""
  }
  val design=if(kind in setOf("design","site"))"Current theme: "+current.optString("theme")+"; effective colors: "+JSONObject(effectiveColors(current))+"; overrides: "+current.optJSONObject("design") else ""
  return """
Edit ONE part of the site. Return one compact JSON object, no markdown or explanation.
Target: $target. Request: $instruction
$format
$design
Page: $context
If impossible: {"cannot_do":"Specific reason"}
Write in the requested language. Do not invent facts. If a section has excerpt=true and the full text is needed, ask the user to select that section and use Rewrite instead.
""".trimIndent()
 }
 fun rewritePrompt(text:String,instruction:String,limit:Int):String = """
Rewrite ONLY the supplied text according to the request.
Return {"value":"rewritten text"} with no other fields or commentary.
Preserve facts unless explicitly asked otherwise. Keep the output under $limit characters.
Text: ${JSONObject.quote(text)}
Request: $instruction
""".trimIndent()
 fun rewriteValue(response:JSONObject,limit:Int):String {
  val raw=response.opt("value")
  val value=(raw as? String)?.trim().orEmpty()
  if(value.isBlank())throw IllegalArgumentException("AI returned no rewritten text.")
  if(value.codePointCount(0,value.length)>limit)throw IllegalArgumentException("AI rewrite exceeded the $limit character limit.")
  return value
 }
 /**
  * Extract complete JSON. A small model miscounts brackets: one too many is left out, a list closed too late is closed. An answer
  * that just ends is never completed. Errors NEVER include source text.
  */
 fun extractObject(output:String):JSONObject {
  if(output.length>60000)throw IllegalArgumentException("AI output too long.")
  val open=ArrayDeque<Char>();val out=StringBuilder();var quoted=false;var escaped=false
  for(ch in output){
   if(open.isEmpty()&&ch!='{')continue
   if(quoted){
    out.append(ch)
    if(escaped)escaped=false
    else if(ch=='\\')escaped=true
    else if(ch=='"')quoted=false
    continue
   }
   when(ch){
    '"'->{quoted=true;out.append(ch)}
    '{','['->{open.addLast(ch);out.append(ch)}
    ']'->if(open.last()=='['){open.removeLast();out.append(ch)}
    '}'->{
     while(open.last()=='['){open.removeLast();out.append(']')}
     open.removeLast();out.append(ch)
     if(open.isEmpty()){
      try{return JSONObject(out.toString())}
      catch(_:Exception){throw IllegalArgumentException("AI returned malformed JSON. Try a shorter change.")}
     }
    }
    else->out.append(ch)
   }
  }
  throw IllegalArgumentException("AI response was incomplete. Try a shorter change.")
 }
 fun decodePlan(plan:JSONObject,user:String,current:JSONObject,activePage:String):AiTodoPlan {
  val array=current.optJSONArray("pages")?:JSONArray()
  val slugs=mutableSetOf<String>()
  for(i in 0 until array.length())array.optJSONObject(i)?.optString("slug")?.let{slugs.add(it)}
  val todos=mutableListOf<AiTodo>();val limits=mutableListOf<String>()
  when(val unsupported=plan.opt("cannot_do")){
   is JSONArray->{
    for(i in 0 until minOf(5,unsupported.length())){
     val reason=unsupported.optString(i).trim().take(180)
     if(reason.isNotBlank())limits.add(reason)
    }
   }
   is String->{if(unsupported.isNotBlank())limits.add(unsupported.take(180))}
  }
  val rows=plan.optJSONArray("todos")?:plan.optJSONArray("tasks")?:plan.optJSONArray("edits")
   ?:plan.optJSONObject("todo")?.let{JSONArray().put(it)}
   ?:if(plan.has("kind")||plan.has("type"))JSONArray().put(plan) else null
  if(rows!=null&&rows.length()>2)limits.add("The request contains more than two edits. Only the first two were considered; make the remaining changes separately.")
  if(rows!=null)for(i in 0 until minOf(2,rows.length())){
   val item=rows.optJSONObject(i)?:continue
   val kind=item.optString("kind",item.optString("type","text")).lowercase().replace('_','-')
   var target=item.optString("target",item.optString("slug","")).trim()
   if(kind in siteKinds)target="site" else if(target.isEmpty()&&activePage in slugs)target=activePage
   val instruction=item.optString("instruction",item.optString("description",user))
    .trim().take(460)
   if(instruction.isBlank())continue
   if(kind !in siteKinds&&kind !in pageKinds){limits.add("Unsupported task: "+kind);continue}
   if(kind in pageKinds&&target !in slugs){limits.add("Unknown page: "+target.take(35));continue}
   if(kind=="remove-page"&&target=="home"){limits.add("Cannot remove home page.");continue}
   todos.add(AiTodo(target,kind,instruction))
  }
  if(todos.isEmpty()&&limits.isEmpty())throw IllegalArgumentException("AI planning returned no usable edit (keys: "+plan.keys().asSequence().take(6).joinToString(", ").take(120)+").")
  return AiTodoPlan(todos,limits,plan.optString("note").take(180))
 }
 fun command(todo:AiTodo,response:JSONObject):String=
  JSONObject().put("target",todo.target).put("kind",todo.kind).put("content",response).toString()
 fun cannotDo(response:JSONObject):String? = when(val value=response.opt("cannot_do")){
  is String->value.trim().take(260).takeIf{it.isNotBlank()}
  is JSONArray->(0 until minOf(3,value.length())).map{value.optString(it)}
   .filter{it.isNotBlank()}.joinToString("; ").take(260).takeIf{it.isNotBlank()}
  else->null
 }
}
