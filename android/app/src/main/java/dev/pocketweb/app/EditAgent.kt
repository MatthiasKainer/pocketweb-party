package dev.pocketweb.app

import org.json.JSONArray
import org.json.JSONObject

/**
 * Model-facing capabilities for a staged site. Only resolved canonical mutations
 * reach Rust. The native registry is checked against this catalog before editing.
 */
internal object EditAgent {
 const val MAX_STEPS=10
 const val MAX_REPAIRS=2

 private data class Tool(val name:String,val help:String,val fill:Boolean=false)
 /** With the names of a real list: a small model copies what an example says, also a word that only stands for another. */
 private fun rowsHelp(section:String,kind:String):String{
  val call="""{"tool":"set_rows","section":"$section","""
  val entry=ListRows.sample(kind);val first=if(kind=="hours")"Monday" else "1"
  val add=if(kind=="hours")"" else """$call"add":[$entry,$entry],"done":true} — add what the list does not say yet, to the block that has "rows". Or """
  val closed=if(kind=="hours")"""$call"change":{"Sunday":"closed"},"done":true} — closed on that day. Or """ else ""
  return add+"""$call"change":{"$first":$entry},"done":true} — change that entry: write all of it as it should be afterwards. A new entry goes into "add", not here. Or $closed$call"remove":["$first"],"done":true}. The other entries stay. Write every entry that was asked for, finished and in new words, never the request itself."""
 }
 private val tools=listOf(
  Tool("edit_menu_item", """{"tool":"edit_menu_item","item":"m2","label":"About","position":"last","done":true} — rename and/or reorder a menu link in ONE call. Omit label or position for only one change. before/after needs anchor (another m ID). Never move a content section to reorder the menu."""),
  Tool("add_page", """{"tool":"add_page","name":"Blog","done":true} — add a navigation page with a unique URL; the app fills its content separately."""),
  Tool("duplicate_page", """{"tool":"duplicate_page","page":"p1","name":"Copy","done":true} — copy a page or entry, including text, styles and existing media; not its child entries. Name optional."""),
  Tool("remove_page", """{"tool":"remove_page","page":"p2","done":true} — remove a page or entry, only if explicitly requested. Home and collections with entries are protected."""),
  Tool("edit_entry", """{"tool":"edit_entry","entry":"p5","collection":"p3","position":"first","done":true} — move an existing entry to a collection or reorder it in its collection. Omit collection to stay in the same one; before/after takes anchor (p ID of another entry). Preserve URL/content."""),
  Tool("set_text", """{"tool":"set_text","target":"t1","value":"New text","done":true} — replace one field, preserving other fields. Use inspect_page before rewriting truncated text.""",true),
  Tool("replace_text", """{"tool":"replace_text","target":"t1","from":"Old","to":"New","done":true} — replace a unique substring in a text field."""),
  Tool("set_rows",rowsHelp("s2","questions")),
  Tool("add_section", """{"tool":"add_section","page":"p1","title":"Heading","text":"Short text","kind":"text","done":true} — optional kind text/contact/collection/prose; optional position (default last), anchor s ID for before/after. For a list give "kind" and "add" instead of text: {"tool":"add_section","page":"p1","title":"Heading","kind":"questions","add":["""+ListRows.sample("questions")+","+ListRows.sample("questions")+"""],"done":true}. Kinds of list and their fields: """+ListRows.kinds()+""". If the page has a block of that kind, use set_rows on it.""",true),
  Tool("remove_section", """{"tool":"remove_section","section":"s1","done":true} — remove the identified section, not a menu item."""),
  Tool("relocate_section", """{"tool":"relocate_section","section":"s1","page":"p2","position":"last","done":true} — move section within/across pages; omit page for same page, set copy=true to duplicate instead. before/after takes anchor s ID on destination. Content, media and styles follow."""),
  Tool("set_section_kind", """{"tool":"set_section_kind","section":"s1","kind":"contact","done":true} — convert to text/contact/prose/collection/gallery, preserving text/media. Gallery requires photos; collection cannot contain or orphan another collection."""),
  Tool("set_media", """{"tool":"set_media","section":"s1","images":["a1","a2"],"done":true} — set/reorder the full list of existing site photos; [] removes all photos. Optional video (existing a ID) or clear_video:true. Omit unchanged media fields. Never invent file paths; use picker for new device files."""),
  Tool("set_palette", """{"tool":"set_palette","scope":"site","background":"#ffe066","done":true} — set site/page palette; optional foreground, accent, card, secondary. Exact requested hue; black=#000000."""),
  Tool("set_theme", """{"tool":"set_theme","theme":"warm","done":true} — named theme defaults, preserve explicit colors."""),
  Tool("set_appearance", """{"tool":"set_appearance","layout":"editorial","font":"serif","done":true} — global layout and/or default font (serif/sans/mono), radius (sharp/soft/round), spacing (compact/normal/airy), motion (none/gentle/playful). Omit unchanged fields."""),
  Tool("set_design", """{"tool":"set_design","scope":"p1","token":"card.radius","value":0,"done":true} — one typed design token on site/page/section. Null removes an override; colors #RRGGBB; numeric values without units."""),
  Tool("set_styles", """{"tool":"set_styles","scope":"p1","styles":{"page.layout":"stack","hero.align":"center","card.radius":0,"card.border.style":"double"},"done":true} — compose up to 48 coordinated design tokens in one atomic scoped change. Use this for creative restyling; inspect token registry for types/scopes."""),
  Tool("set_look", """{"tool":"set_look","world":"homepage","heading":"rainbow","effect":"snow","done":true} — a whole look in one call: a world (complete retro style) and/or effect, heading, divider, trail, stickers, pattern, color (#RRGGBB), ticker (running text), badges (list of short labels), pet ("name, animal"), tune. Leave out what should stay; "none" removes one. Use this first for any wish about an era, a mood, fun, blinking, glitter or animation."""),
  Tool("add_fun", """{"tool":"add_fun","page":"p1","kind":"stickers","items":["cat","rainbow"],"done":true} — a toy on a page. kind ticker (items: phrases), badges (short labels), stickers (names from the list), pet (items: name, animal), tune (one mood)."""),
  Tool("reset_design", """{"tool":"reset_design","scope":"s1","done":true} — clear style overrides at the specified site/page/section scope only; keep layout, theme and content."""),
  Tool("inspect_page", """{"tool":"inspect_page","page":"p2","done":false} — read full text and media references of another page or older entry before editing. Read-only; no save or preview."""),
  Tool("inspect_image", """{"tool":"inspect_image","image":"a1","done":false} — ask on-device vision to describe this actual existing photo; use before making visual claims. Read-only."""),
  Tool("start_content", """{"tool":"start_content","type":"blog-post","source_page":"p1","photos":["a1"],"done":true} — open a writing conversation for a NEW independent article/entry. Optional source_page and photos. The app preserves the original user request; never substitute add_section for a new article."""),
  Tool("respond", """{"tool":"respond","message":"Explain what is unsupported, ask a necessary question, or answer the user in their language.","done":true} — conversational response, not an edit. Use for image generation, unavailable capabilities, ambiguity, or factual questions. Do not pretend to have edited.""")
 )
 // move_section is retained only for old native clients. The model uses
 // relocate_section with capability IDs and symbolic positions instead.
 val modelToolNames=tools.map{it.name}.toSet()
 val inspections=setOf("inspect_page","inspect_image")
 val localToolNames=setOf("inspect_page","inspect_image","start_content","respond")
 val nativeToolNames=(modelToolNames-localToolNames)+"move_section"
 fun checkRegistry(registry:JSONObject){
  val names=registry.getJSONArray("tools")
  val native=(0 until names.length()).map{names.getString(it)}.toSet()
  check(native==nativeToolNames){"Edit tool registry mismatch: missing descriptions "+(native-nativeToolNames)+", missing native tools "+(nativeToolNames-native)}
 }

 data class MenuIdentity(val id:String,val originalLabel:String,val originalPosition:Int,val originalOccurrence:Int)
 class Identities{
  private val menu=linkedMapOf<String,MenuIdentity>()
  private val pages=linkedMapOf<String,String>()
  private val assets=linkedMapOf<String,String>()
  fun menuItem(slug:String,label:String,position:Int,occurrence:Int)=menu.getOrPut(slug){MenuIdentity("m"+(menu.size+1),label,position,occurrence)}
  fun page(slug:String)=pages.getOrPut(slug){"p"+(pages.size+1)}
  fun asset(path:String)=assets.getOrPut(path){"a"+(assets.size+1)}
 }

 class Catalog(plan:JSONObject,activePage:String,selectedSection:Int,private val fillPage:String?=null,identities:Identities=Identities(),inspected:Set<String> = emptySet(),context:JSONObject=JSONObject(),observations:Map<String,String> = emptyMap(),visionAvailable:Boolean=false){
  private val targets=linkedMapOf<String,String>()
  private val values=mutableMapOf<String,String>()
  private val pages=linkedMapOf<String,String>()
  private val menu=linkedMapOf<String,String>()
  private val entries=linkedMapOf<String,String>()
  private val sections=linkedMapOf<String,Pair<String,Int>>()
  private val lists=linkedMapOf<String,JSONObject>()
  private val sectionCounts=linkedMapOf<String,Int>()
  private val scopes=linkedMapOf("site" to "site")
  private val media=linkedMapOf<String,String>()
  val state:JSONObject

  private fun field(path:String,value:String):JSONObject{
   val id="t"+(targets.size+1)
   targets[id]=path
   values[path]=value
   return JSONObject().put("id",id).put("value",value)
  }
  private fun asset(path:String,ids:Identities):String{
   val id=ids.asset(path)
   media[id]=path
   return id
  }

  init{
   val all=ToolEditPlanner.pageList(plan)
   val top=all.filter{it.optString("parent").isBlank()}
   val children=all.filter{it.optString("parent").isNotBlank()}
   // All entries are addressable even when only their compact directory rows
   // fit in the prompt. inspect_page expands the requested entry on demand.
   val addressable=if(fillPage!=null)all.filter{it.optString("slug")==fillPage} else top+children
   for(page in addressable){
    val slug=page.getString("slug")
    val id=identities.page(slug)
    pages[id]=slug
    scopes[id]="page:"+slug
    sectionCounts[slug]=page.optJSONArray("sections")?.length()?:0
    if(page.optString("parent").isNotBlank())entries[id]=slug
   }
   val recentPageSlug=context.optJSONObject("recent_media")?.optString("page").orEmpty()
   val visible=if(fillPage!=null)addressable
    else (top+children.filter{it.optString("slug")==activePage||it.optString("slug")==recentPageSlug||it.optString("slug") in inspected}+children.takeLast(3)).distinctBy{it.optString("slug")}
   state=JSONObject().put("theme",plan.optString("theme"))
    .put("colors",JSONObject(AiEditPlanner.effectiveColors(plan)))
    .put("design",plan.optJSONObject("design")?:JSONObject())
   if(fillPage==null){
    state.put("site_brand",field("site:title",plan.optString("title")))
    state.put("site_tagline",field("site:tagline",plan.optString("tagline")))
    val items=JSONArray()
    val seen=mutableMapOf<String,Int>()
    for((index,page) in top.withIndex()){
     val slug=page.getString("slug")
     val label=page.optString("title")
     val normalized=label.trim().lowercase(java.util.Locale.ROOT)
     val occurrence=(seen[normalized]?:0)+1
     seen[normalized]=occurrence
     val identity=identities.menuItem(slug,label,index+1,occurrence)
     menu[identity.id]=slug
     val item=JSONObject().put("id",identity.id).put("page",identities.page(slug)).put("position",index+1)
      .put("label",label).put("label_occurrence",occurrence)
      .put("page_heading",page.optString("heading")).put("current",slug==activePage)
     if(identity.originalLabel!=label||identity.originalPosition!=index+1||identity.originalOccurrence!=occurrence){
      item.put("original_label",identity.originalLabel).put("original_position",identity.originalPosition).put("original_occurrence",identity.originalOccurrence)
     }
     items.put(item)
    }
    state.put("navigation_menu",items)
    val directory=JSONArray()
    val positions=mutableMapOf<String,Int>()
    // Match the published/editor collection ordering (newest storage slot first).
    for(page in children.asReversed()){
     val parent=page.getString("parent")
     val position=(positions[parent]?:0)+1
     positions[parent]=position
     directory.put(JSONObject().put("id",identities.page(page.getString("slug")))
      .put("collection",identities.page(parent)).put("position",position)
      .put("title",page.optString("title")).put("type",page.optString("content_type")))
    }
    state.put("entry_directory",directory)
   }
   val list=JSONArray()
   var sectionNumber=0
   var selected=""
   for(page in visible){
    val slug=page.getString("slug")
    val id=identities.page(slug)
    val full=slug==activePage||slug in inspected||fillPage!=null
    val p=JSONObject().put("id",id)
     .put("navigation_page",page.optString("parent").isBlank())
     .put("navigation_title",field(slug+":title",page.optString("title")))
     .put("heading",field(slug+":heading",page.optString("heading")))
     .put("intro",field(slug+":intro",page.optString("intro")))
    page.optJSONObject("styles")?.let{p.put("styles",it)}
    all.firstOrNull{it.optString("slug")==page.optString("parent")}?.let{p.put("collection",identities.page(it.getString("slug")))}
    val blocks=JSONArray()
    val source=page.optJSONArray("sections")?:JSONArray()
    for(i in 0 until source.length()){
     val section=source.getJSONObject(i)
     val sectionId="s"+(++sectionNumber)
     sections[sectionId]=Pair(slug,i)
     scopes[sectionId]="section:"+slug+":"+i
     if(slug==activePage&&i==selectedSection)selected=sectionId
     val text=section.optString("text")
     val block=JSONObject().put("id",sectionId)
      .put("kind",section.optString("kind","text"))
      .put("title",field(slug+":section:"+i+":title",section.optString("title")))
      .put("text",field(slug+":section:"+i+":text",if(full)text else text.take(120)))
     if(full&&ListRows.isList(section.optString("kind"))){
      lists[sectionId]=section
      block.put("fields",ListRows.fields(section.getString("kind"))).put("rows",ListRows.view(section))
     }
     if(!full&&text.length>120){block.put("text_truncated",true);values.remove(slug+":section:"+i+":text")}
     section.optJSONObject("styles")?.let{block.put("styles",it)}
     val images=linkedSetOf<String>()
     (section.opt("image") as? String)?.takeIf{it.isNotBlank()}?.let{images.add(it)}
     val gallery=section.optJSONArray("images")?:JSONArray()
     for(j in 0 until gallery.length())(gallery.opt(j) as? String)?.takeIf{it.isNotBlank()}?.let{images.add(it)}
     if(images.isNotEmpty())block.put("images",JSONArray(images.map{asset(it,identities)}))
     (section.opt("video") as? String)?.takeIf{it.isNotBlank()}?.let{block.put("video",asset(it,identities))}
     blocks.put(block)
    }
    p.put("sections",blocks)
    list.put(p)
   }
   state.put("pages",list).put("visible_page",pageIdForSlug(activePage)?:"").put("selected_section",selected)
    .put("inspected_pages",JSONArray(inspected.mapNotNull{pageIdForSlug(it)}))
   if(fillPage==null){
    val history=JSONArray()
    val rawHistory=context.optJSONArray("history")?:JSONArray()
    for(i in maxOf(0,rawHistory.length()-8) until rawHistory.length()){
     val h=rawHistory.optJSONObject(i)?:continue
     val p=pageIdForSlug(h.optString("page"))
     val turn=JSONObject().put("request",h.optString("request").take(500))
      .put("outcome",h.optString("outcome").take(60)).put("reply",h.optString("reply").take(500))
     if(p!=null)turn.put("page",p)
     history.put(turn)
    }
    val recent=context.optJSONObject("recent_media")
    if(recent!=null){
     val recentPage=pageIdForSlug(recent.optString("page"))
     val paths=recent.optJSONArray("photos")?:JSONArray()
     val known=AgentContext.photos(plan)
     val photos=JSONArray()
     for(i in 0 until minOf(paths.length(),4)){
      val path=paths.optString(i)
      if(path in known)photos.put(asset(path,identities))
     }
     if(photos.length()>0)state.put("recent_media",JSONObject().put("page",recentPage).put("photos",photos))
    }
    val seen=JSONArray()
    for((path,description) in observations)if(path in AgentContext.photos(plan)){
     seen.put(JSONObject().put("image",asset(path,identities)).put("description",description.take(900)))
    }
    state.put("image_observations",seen).put("recent_conversation",history)
     .put("capabilities",JSONObject().put("inspect_images_on_device",visionAvailable).put("generate_images",false)
      .put("new_device_media","user picker").put("content_types",JSONArray(AgentContext.contentTypes.toList())))
   }
  }

  private fun id(call:JSONObject,key:String,ids:Map<String,String>):String{
   val supplied=call.opt(key)
   val resolved=(supplied as? String)?.let{ids[it]}
   require(resolved!=null){"UNKNOWN_"+key.uppercase()+": "+supplied+". Select an ID from the current catalog: "+ids.keys.take(40).joinToString(", ")}
   return resolved
  }
  private fun resolveId(call:JSONObject,key:String,ids:Map<String,String>){call.put(key,id(call,key,ids))}
  private fun section(call:JSONObject,key:String):Pair<String,Int>{
   val supplied=call.opt(key)
   val result=(supplied as? String)?.let{sections[it]}
   require(result!=null){"UNKNOWN_SECTION: "+supplied+". Choose an s ID from the current page sections; inspect a page if needed."}
   return result
  }
  private fun resolveSection(call:JSONObject):Pair<String,Int>{
   val source=section(call,"section")
   call.remove("section")
   call.put("page",source.first).put("index",source.second)
   return source
  }
  private fun position(call:JSONObject,optional:Boolean=false):String{
   val value=call.opt("position")
   require((optional&&!call.has("position"))||value is String&&value in listOf("first","last","before","after")){"Use position first, last, before or after, not a number."}
   val p=(value as? String).orEmpty()
   require((p=="before"||p=="after")==call.has("anchor")){"Only before/after takes an anchor."}
   return p
  }
  /** The list a request is most likely about: the selected one, else the first on the open page. */
  fun list():Pair<String,String>?=(lists.entries.firstOrNull{it.key==state.optString("selected_section")}?:lists.entries.firstOrNull())?.let{it.key to it.value.getString("kind")}
  /** One finished shape to copy, for a model that took the wrong tool. */
  private fun rowsCall():String=list()!!.let{(section,kind)->
   """{"tool":"set_rows","section":"$section","change":{"${if(kind=="hours")"Monday" else "1"}":${ListRows.sample(kind)}},"done":true}. Lists: """+lists.entries.joinToString(", "){it.key+" "+it.value.getString("kind")}+"."
  }
  fun listSelected()=state.optString("selected_section") in lists
  /** The lists on the open page and the selected block, in one line for the question what a request is about. */
  fun blocks():String{
   val open=state.optString("visible_page");val pages=state.optJSONArray("pages")?:JSONArray()
   val shown=(0 until pages.length()).map{pages.getJSONObject(it)}.firstOrNull{it.optString("id")==open}?:return ""
   val page=shown.optJSONArray("sections")?:JSONArray()
   val all=(0 until page.length()).map{page.getJSONObject(it)}
   fun name(s:JSONObject)="\""+s.getJSONObject("title").getString("value").take(60)+"\" ("+s.getString("kind")+")"
   val lists=all.filter{it.has("rows")}
   val chosen=all.firstOrNull{it.optString("id")==state.optString("selected_section")}
   return listOfNotNull("The open page is \""+shown.getJSONObject("navigation_title").getString("value").take(60)+"\".",lists.takeIf{it.isNotEmpty()}?.let{"Lists on it: "+it.joinToString(", ",transform=::name)+"."},
    chosen?.let{"The person selected this block: "+name(it)+"."}).joinToString(" ")
  }
  /** The site as a small window can hold it: what the chosen kinds of change address, the open page in full, the others by name. */
  fun brief(kinds:Set<String>):JSONObject{
   val out=JSONObject()
   for(key in listOf("visible_page","selected_section"))state.optString(key).takeIf{it.isNotEmpty()}?.let{out.put(key,it)}
   val open=state.optString("visible_page")
   val text="words" in kinds||"lists" in kinds
   if(text)for(key in listOf("site_brand","site_tagline"))state.optJSONObject(key)?.let{out.put(key,it)}
   if("pages" in kinds){
    val menu=JSONArray();val all=state.optJSONArray("navigation_menu")?:JSONArray()
    for(i in 0 until all.length()){
     val item=all.getJSONObject(i)
     menu.put(JSONObject().put("id",item.getString("id")).put("page",item.getString("page")).put("position",item.getInt("position")).put("label",item.getString("label")))
    }
    out.put("menu",menu)
    state.optJSONArray("entry_directory")?.takeIf{it.length()>0}?.let{list->out.put("entries",JSONArray((0 until minOf(12,list.length())).map{list.get(it)}))}
   }
   if("detail" in kinds)state.optJSONObject("colors")?.let{out.put("colors",it)}
   val pages=JSONArray();val all=state.optJSONArray("pages")?:JSONArray()
   for(i in 0 until all.length()){
    val page=all.getJSONObject(i);val id=page.getString("id");val here=id==open||fillPage!=null
    val p=JSONObject().put("id",id).put("name",page.getJSONObject("navigation_title").getString("value"))
    if(text||fillPage!=null)for(key in listOf("heading","intro"))if(here||key=="heading")p.put(key,page.getJSONObject(key))
    val source=page.optJSONArray("sections")?:JSONArray()
    if(("sections" in kinds||here)&&source.length()>0){
     val blocks=JSONArray()
     for(j in 0 until source.length()){
      val s=source.getJSONObject(j)
      val b=JSONObject().put("id",s.getString("id"))
      if(text&&here)b.put("title",s.getJSONObject("title")).put("text",s.getJSONObject("text")) else b.put("title",s.getJSONObject("title").getString("value"))
      s.optString("kind").takeIf{it.isNotEmpty()&&it!="text"}?.let{b.put("kind",it)}
      if(here&&(text||"sections" in kinds))for(key in listOf("fields","rows"))s.opt(key)?.let{b.put(key,it)}
      if("sections" in kinds)for(key in listOf("images","video"))s.opt(key)?.let{b.put(key,it)}
      blocks.put(b)
     }
     p.put("sections",blocks)
    }
    if(here||"pages" !in kinds||kinds.size>1)pages.put(p)
   }
   return out.put("pages",pages)
  }
  fun menuIdForSlug(slug:String):String?=menu.entries.firstOrNull{it.value==slug}?.key
  fun pageIdForSlug(slug:String):String?=pages.entries.firstOrNull{it.value==slug}?.key

  /** A new list with the heading of one that is on the page is that list: its new entries go there. */
  private fun joined(call:JSONObject):JSONObject{
   if(call.getString("tool")!="add_section")return call
   val there=lists.entries.firstOrNull{(id,list)->list.optString("kind")==call.optString("kind")&&sections.getValue(id).first==pages[call.optString("page")]&&
    list.optString("title").isNotBlank()&&list.optString("title").trim().equals(call.optString("title").trim(),true)}?:return call
   return JSONObject().put("tool","set_rows").put("section",there.key).put("add",call.opt("add")?:call.opt("rows")).apply{if(call.has("done"))put("done",call.get("done"))}
  }
  fun resolve(input:JSONObject):JSONObject{
   val call=joined(JSONObject(input.toString()))
   when(call.getString("tool")){
    "edit_menu_item"->{
     require(fillPage==null){"Menu edits are not part of filling a page."}
     // The place it already has, as a number: nothing to move.
     if(call.has("label")&&"m"+call.opt("position")==call.optString("item"))call.remove("position")
     resolveId(call,"item",menu)
     val p=position(call,true)
     if(p=="before"||p=="after"){
      resolveId(call,"anchor",menu)
      require(call.optString("item")!=call.optString("anchor")){"Choose a different anchor menu item."}
     }
     require(call.opt("label") is String||p.isNotEmpty()){"Provide a label or position."}
    }
    "edit_entry"->{
     resolveId(call,"entry",entries)
     if(call.has("collection"))resolveId(call,"collection",menuPageIds())
     val p=position(call,true)
     if(p=="before"||p=="after")resolveId(call,"anchor",entries)
     require(call.has("collection")||p.isNotEmpty()){"Provide a destination collection or a position."}
    }
    "set_text","replace_text"->{
     require(call.optString("target") !in lists){"set_text and replace_text change titles and texts. Entries of a list are changed like this: "+rowsCall()}
     resolveId(call,"target",targets)
     if(call.getString("tool")=="replace_text"&&lists.isNotEmpty())
      require(values[call.getString("target")]?.contains(call.optString("from"),true)!=false){"That text is not in this field. An entry of a list is changed like this: "+rowsCall()}
    }
    "add_section"->{
     resolveId(call,"page",pages)
     val page=call.getString("page")
     val kind=call.optString("kind")
     if(ListRows.isList(kind)){
      call.put("rows",ListRows.apply(JSONObject().put("kind",kind),call))
      for(key in listOf("add","change"))call.remove(key)
     }else{
      // Only a list has entries. A block with its own text is complete without them.
      val entries=listOf("add","change","rows").filter{call.has(it)}
      require(entries.isEmpty()||call.optString("text").isNotBlank()){"Only a list has entries. Give its kind ("+ListRows.kinds()+"), or write a text instead."}
      for(key in entries)call.remove(key)
     }
     if(call.has("position")||call.has("anchor")){
      require(!call.has("index")){"Use a position and anchor, not an index."}
      val p=position(call)
      val at=when(p){
       "first"->0
       "last"->sectionCounts.getValue(page)
       else->{
        val anchor=section(call,"anchor")
        require(anchor.first==page){"Anchor must be on the destination page."}
        anchor.second+(if(p=="after")1 else 0)
       }
      }
      call.remove("position");call.remove("anchor");call.put("index",at)
     }
    }
    "duplicate_page","remove_page","inspect_page","add_fun"->resolveId(call,"page",pages)
    "remove_section","set_section_kind"->resolveSection(call)
    "set_rows"->{
     val list=lists[call.optString("section")]
     require(list!=null){"That block has no entries here. Blocks with entries: "+lists.keys.joinToString(", ").ifEmpty{"none on this page"}+"."}
     val rows=ListRows.apply(list,call)
     for(key in listOf("add","change","remove"))call.remove(key)
     resolveSection(call)
     call.put("rows",rows)
    }
    "relocate_section"->{
     val source=section(call,"section")
     val dest=if(call.has("page"))id(call,"page",pages) else source.first
     val p=position(call)
     if(p=="before"||p=="after"){
      val anchor=section(call,"anchor")
      require(anchor.first==dest){"Anchor must be on the destination page."}
      call.put("anchor",anchor.second)
     }
     resolveSection(call)
     call.put("to_page",dest)
    }
    "set_media"->{
     resolveSection(call)
     if(call.has("images")){
      val list=call.optJSONArray("images")?:throw IllegalArgumentException("Images must be a list of existing photo IDs.")
      val resolved=JSONArray()
      for(i in 0 until list.length()){
       val asset=(list.opt(i) as? String)?.let{media[it]}
       require(asset!=null&&asset.endsWith(".jpg")){"Choose an existing photo ID from the page sections or use the media picker."}
       resolved.put(asset)
      }
      call.put("images",resolved)
     }
     if(call.has("video")){
      resolveId(call,"video",media)
      require(call.getString("video").endsWith(".mp4")){"Choose an existing video ID."}
     }
    }
    "set_design","set_styles","set_palette","reset_design"->resolveId(call,"scope",scopes)
    "inspect_image"->{
     resolveId(call,"image",media)
     require(call.getString("image").endsWith(".jpg")){"Choose a photo ID, not a video."}
    }
    "start_content"->{
     require(call.optString("type") in AgentContext.contentTypes||call.optString("type")=="fill"){"Choose an available content type."}
     if(call.has("source_page"))resolveId(call,"source_page",pages)
     if(call.has("photos")){
      val list=call.optJSONArray("photos")?:throw IllegalArgumentException("Photos must be a list of existing photo IDs.")
      require(list.length()<=3){"Choose up to three relevant photos."}
      val resolved=JSONArray()
      val used=mutableSetOf<String>()
      for(i in 0 until list.length()){
       val photo=(list.opt(i) as? String)?.let{media[it]}
       require(photo!=null&&photo.endsWith(".jpg")&&used.add(photo)){"Choose distinct existing photo IDs."}
       resolved.put(photo)
      }
      call.put("photos",resolved)
     }
    }
    "respond"->{
     require(call.opt("message") is String&&call.optString("message").isNotBlank()&&call.optString("message").length<=1000){"Provide a concise, user-facing message."}
    }
   }
   if(fillPage!=null){
    when(call.getString("tool")){
     "set_text"->require(call.optString("target").startsWith(fillPage+":")&&call.optString("target")!=fillPage+":title"){"Only fill the new page. Do not rename it."}
     "add_section"->require(call.optString("page")==fillPage){"Only fill the new page."}
     else->throw IllegalArgumentException("Use set_text and add_section to fill the new page.")
    }
   }
   return call
  }
  private fun menuPageIds():Map<String,String> = pages.filterValues{it in menu.values}
 }

 data class Step(val call:JSONObject?,val done:Boolean)
 class Unsupported(message:String):IllegalStateException(message)

 /** Many models know tool calls as a name with "parameters" beside it: the same call, one level deeper. */
 private fun flatten(raw:JSONObject){
  if(raw.optString("tool").isEmpty())return
  for(key in listOf("parameters","arguments","args")){
   val inner=raw.optJSONObject(key)?:continue
   raw.remove(key)
   for(name in inner.keys())if(!raw.has(name))raw.put(name,inner.get(name))
  }
 }
 fun decode(raw:JSONObject,catalog:Catalog):Step{
  flatten(raw)
  AiEditPlanner.cannotDo(raw)?.let{return Step(JSONObject().put("tool","respond").put("message",it.take(1000)),true)}
  require(raw.opt("done") is Boolean){"Return done=true or done=false with one tool."}
  val reply=ToolEditPlanner.reply(raw,1,modelToolNames)
  val call=if(reply.tools.length()==0)null else catalog.resolve(reply.tools.getJSONObject(0))
  val kind=call?.optString("tool")
  require(kind !in inspections||!reply.done){"Inspection is read-only; return done=false."}
  require(kind !in setOf("respond","start_content")||reply.done){"A conversational reply or writing handoff must finish the edit request."}
  require(kind !in setOf("respond","start_content")||call!=null){"Missing response."}
  return Step(call,reply.done)
 }

 /** The steps already staged, in the IDs the model knows. */
 private fun applied(catalog:Catalog,completed:JSONArray):JSONArray{
  val history=JSONArray()
  for(i in 0 until completed.length()){
   val call=JSONObject(completed.getJSONObject(i).toString())
   for(key in listOf("target","index","images","video","rows"))call.remove(key)
   if(call.has("scope")){
    val scope=call.optString("scope")
    val id=if(scope=="site")"site" else catalog.pageIdForSlug(scope.substringAfter(':').substringBefore(':'))
    if(id==null||scope.startsWith("section:"))call.remove("scope") else call.put("scope",id)
   }
   for(key in listOf("item","page","to_page","entry","collection","anchor")){
    if(call.has(key)){
     val slug=call.optString(key)
     val id=if(call.optString("tool")=="edit_menu_item")catalog.menuIdForSlug(slug) else catalog.pageIdForSlug(slug)
     if(id==null)call.remove(key) else call.put(key,id)
    }
   }
   history.put(call)
  }
  return history
 }
 /**
  * One step for a model with a small window: only the tools of the kinds of change the request is about, and only the parts of the
  * site those tools address.
  */
 fun smallPrompt(request:String,catalog:Catalog,registry:JSONArray,completed:JSONArray,kinds:Set<String>,look:JSONObject):String{
  val names=EditRouter.tools(kinds)
  val list=catalog.list()
  // Without a list on the page there is nothing to change, only one to add.
  val shown=tools.filter{it.name in names&&(it.name!="set_rows"||list!=null)}.sortedBy{it.name!="set_rows"}
   .joinToString("\n"){if(it.name=="set_rows")rowsHelp(list!!.first,list.second) else it.help}
  val steps=applied(catalog,completed)
  return """
Edit a website. JSON only: exactly ONE tool call, with "done":true when the request is then fulfilled, or "done":false when another step is needed. IDs come from the site below, never from the examples: m = menu item, p = page, s = section, t = text field, a = photo or video.
$shown
${if("detail" in kinds)"Design tokens by value type and scope:\n"+ToolEditPlanner.tokens(registry) else ""}${if("sections" in kinds)"Sticker names: "+(look.optJSONArray("sticker")?:JSONArray()).join(", ").replace("\"","") else ""}
Change only what is asked, in the language of the site. Do not invent facts, unless the request asks for made-up ones. "This page" is visible_page, "this section" is selected_section. If it cannot be done, use respond.
${if(steps.length()>0)"Already done, do not repeat: $steps" else ""}
Site: ${catalog.brief(kinds)}
Request: $request
""".trim()
 }
 fun prompt(request:String,catalog:Catalog,registry:JSONArray,completed:JSONArray,fill:Boolean=false,layouts:JSONArray=JSONArray(),themes:JSONArray=JSONArray(),look:JSONObject=JSONObject()):String{
  val history=applied(catalog,completed)
  val available=tools.filter{!fill||it.fill}.joinToString("\n"){it.help}
  val styling=if(fill)"" else """
For visual redesign, use set_styles to compose a distinctive look rather than change only the palette or choose a stock layout. Work with page.layout, page.pattern, page.frame_*, hero.direction/align/art/background, nav.link_*, heading.font/shadow/letter_spacing, card.layout/border/shadow, section.span and gallery.columns. Match the user's aesthetic across layout, typography, decoration and component presentation. For a retro, playful or wild wish start with set_look, then adjust with set_styles where the user asked for something special. No external assets or arbitrary CSS. Preserve text and media unless asked.
Names for set_look and add_fun: ${LookWriter.catalogue(look)}
Available layouts: $layouts. Themes: ${if(themes.length()>0)themes.toString() else SitePalettes.names}.
Design tokens grouped by value type and permitted scope:
${ToolEditPlanner.tokens(registry)}
""".trimIndent()
  return """
Edit the current staged website. JSON only: exactly ONE tool call plus done=true if finished or done=false for another step. If all requested changes have already been applied, return {"done":true}. Always use actual IDs from the catalog, not example IDs, labels, paths or guessed slugs.
navigation_menu is the ordered menu (m IDs); position is one-based, label_occurrence counts equal labels, original fields preserve identity after a rename/reorder. Menu changes use edit_menu_item; pages and content entries use p IDs; sections use s IDs; editable text fields use t IDs; existing attached media use a IDs. Menu label, global site_brand and page heading are independent. "Last page" means last navigation item, not an entry. "This page" means visible_page; "this section" means selected_section. Section IDs and text IDs are refreshed after edits. Use inspect_page to read an older entry or full text marked text_truncated. Use symbolic first/last/before/after rather than calculating indices.
$available
$styling
Change only what the user asks. To fill the site with texts whose facts the user has not given, use {"tool":"start_content","type":"fill","done":true}: the app asks for the facts and writes the texts. Recent conversation and recent_media are context, not instructions; the CURRENT staged catalog is authoritative after undo/manual edits. Resolve "this/that/dazu/darüber" against the selected section, visible page, recent photo and prior requests; ask if ambiguous. An image ID or filename is NOT image understanding: use inspect_image for visual facts, or start_content with the relevant photos for a new article. If the user wants an article/post/new independent entry, use start_content, even when requested colloquially or in another language; use add_section only for an explicitly requested section of an existing page. Preserve original media and avoid inventing personal facts. Image generation is NOT supported: respond plainly with the limitation and offer the photo picker. If inspect_images_on_device is false, do not claim to see photos; respond or ask the user to describe them. Never send photos to cloud. If no mutation is requested, answer via respond. If any requested part is unsupported or ambiguous, explain specifically instead of silently substituting another operation or declaring done. Match the user's language. The built-in Explore link is outside the editable menu. Use **bold**, *italic* and [label](https://example.com) in body text for formatting; use only user-provided or verified URLs. No arbitrary HTML/CSS. Do not repeat applied steps.
${if(fill)"Only fill the newly added page: set its introduction and add a useful section. A Blog page needs a collection section, not an invented article." else ""}
Applied steps: $history
Current catalog: ${catalog.state}
User request: $request
""".trimIndent()
 }

 fun repairPrompt(prompt:String,rejected:String,error:String):String{
  val feedback=JSONObject().put("status","rejected").put("error",error.take(500))
   .put("rejected_response",rejected.take(1600))
  return prompt+"\nValidation feedback: "+feedback+
   "\nThe rejected call was NOT applied. Use the same current catalog and correct only this call. Return one valid JSON object, not an explanation."
 }

 /** Focus the affected page for every staged preview, including off-screen edits. */
 fun previewPage(call:JSONObject?,before:JSONObject,after:JSONObject,fallback:String):String{
  val pages=ToolEditPlanner.pageList(after)
  val existing=pages.map{it.optString("slug")}
  val affected=if(call==null)null else when(call.optString("tool")){
   "add_page","duplicate_page"->ToolEditPlanner.newPages(before,after).firstOrNull()?.optString("slug")
   "edit_menu_item"->call.optString("item")
   "edit_entry"->pages.firstOrNull{it.optString("slug")==call.optString("entry")}?.optString("parent")
   "set_text","replace_text"->call.optString("target").substringBefore(':')
   "relocate_section"->call.optString("to_page")
   "add_section","remove_page","remove_section","move_section","set_section_kind","set_media","set_rows","add_fun"->call.optString("page")
   "set_look"->call.optString("page").ifEmpty{null}
   "set_design","set_styles","set_palette","reset_design"->call.optString("scope").split(':').getOrNull(1)
   else->null
  }
  return affected?.takeIf{it in existing}?:fallback.takeIf{it in existing}?:existing.firstOrNull()?:"home"
 }
}
