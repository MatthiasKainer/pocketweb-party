package dev.pocketweb.app

import org.json.JSONArray
import org.json.JSONObject
import kotlin.random.Random

/**
 * A look from a wish in plain words. The model only picks names; the engine (retro.rs) turns them into colours, frames,
 * lettering and toys, and brings what was not named. The lists come from the engine, so a new world needs no change here.
 * The questions are small and come one after the other: a phone's model fills in every field it is shown, asked for or not.
 */
internal object LookWriter{
 private fun names(look:JSONObject,key:String):List<String>{
  val a=look.optJSONArray(key)?:JSONArray()
  return (0 until a.length()).map{a.getString(it)}
 }
 private fun worlds(look:JSONObject)=listed(look,"worlds")
 private fun listed(look:JSONObject,key:String):List<JSONObject>{
  val a=look.optJSONArray(key)?:JSONArray()
  return (0 until a.length()).map{a.getJSONObject(it)}
 }
 /** How the words of a page in this world sound, or nothing for an ordinary site. */
 fun voice(look:JSONObject,plan:JSONObject):String{
  val world=plan.optJSONObject("design")?.optJSONObject("styles")?.optString("page.world").orEmpty()
  return worlds(look).firstOrNull{it.optString("id")==world}?.optString("voice").orEmpty()
 }
 /** In another order every time: a small model leans towards what it reads first, and one wish should not always end in one look. */
 private fun mixed(look:JSONObject,key:String,seed:Int)=names(look,key).shuffled(Random(seed+key.length)).joinToString(", ")
 const val KEEP="keep";const val MODERN="none"
 /** First the direction only: a whole retro world, plain and modern, or leave the style alone. */
 fun worldPrompt(request:String,look:JSONObject,plan:JSONObject,creating:Boolean,seed:Int):String{
  val now=plan.optJSONObject("design")?.optJSONObject("styles")?.optString("page.world").orEmpty()
  return """
Somebody ${if(creating)"wants a new website" else "wants to change the look of their website"}. Which style do they mean?
- $MODERN: modern, clean, professional, calm or elegant${if(creating)". Also every request that names no style: a business, a practice, a shop, a portfolio, a blog" else ""}
${if(creating)"" else "- $KEEP: the style stays as it is, they only want something added to it or taken away: one effect, a sticker, music, special letters\n"}${worlds(look).shuffled(Random(seed)).joinToString("\n"){"- "+it.optString("id")+": "+it.optString("about")}}
${if(creating||now.isEmpty())"" else "The site has the style $now now.\n"}Request: $request
JSON only, first the wish in three words, then one name from the list: {"wish":"...","style":"..."}
""".trim()
 }
 /**
  * One wrong answer would cost a site its whole style, and a list of worlds invites one ("fire" sounds like several).
  * So what happens to the style is asked first, by itself, and the list comes only after "replace".
  */
 const val REPLACE="replace"
 /** [about]: the world the site has, or null for a plain one, which has no style to go back from. */
 fun fatePrompt(request:String,about:String?):String{
  val choices="one of $KEEP, ${if(about==null)"calmer" else "plain"}, $REPLACE"
  return """
A website has this style: ${about?:"modern and plain"}.
Its owner asks for something. Does the site keep this style?
- $KEEP: yes. Something appears on the page, moves over it, is added, removed, or gets wilder. Also whenever the request names no other style. Examples: "hearts falling down", "more glitter", "stop the music"
${if(about==null)"- calmer: it stays a modern site, only calmer, simpler, warmer or more elegant than now. Example: \"a little less busy\"\n" else "- plain: no, it becomes a normal, modern, serious, simple or elegant site. Example: \"no more playing around, just a tidy page\"\n"}- $REPLACE: no, ${if(about==null)"the whole site gets another look: an era, how websites used to be, a kind of website, a scene" else "it becomes another style that the request describes: an era, a kind of website, a scene"}. Example: "I want it like a comic book"
Request: $request
JSON only, first what one sees on the page afterwards, then $choices: {"afterwards":"...","style":"..."}
""".trim()
 }
 fun fate(raw:JSONObject):String=when(raw.optString("style").trim().lowercase().substringBefore(':').trim()){
  KEEP->KEEP
  "plain",MODERN->MODERN
  // A plain site has no style to lose: the list, which has modern on it too, decides.
  REPLACE,"calmer"->REPLACE
  else->throw IllegalArgumentException("Choose one name from the list, only the name.")
 }
 fun world(raw:JSONObject,look:JSONObject,creating:Boolean):String{
  val said=listOf("style","world").firstNotNullOfOrNull{raw.opt(it) as? String}.orEmpty().trim().lowercase()
  val name=said.substringBefore(':').trim()
  if(name==KEEP&&!creating)return KEEP
  if(name==MODERN||name.startsWith("modern"))return MODERN
  worlds(look).firstOrNull{it.optString("id")==name}?.let{return name}
  // A small model may copy the description instead of the name in front of it.
  val about=worlds(look).filter{said.length>7&&it.optString("about").lowercase().let{a->said in a||a in said}}
  require(about.size==1){"Choose one name from the list, only the name."}
  return about[0].optString("id")
 }
 /** Then what goes on a page in that world. */
 fun toysPrompt(request:String,look:JSONObject,plan:JSONObject,world:String,creating:Boolean,seed:Int):String="""
A website gets this style: ${worlds(look).firstOrNull{it.optString("id")==world}?.optString("about").orEmpty()}.
Choose what fits the request and makes the page fun. JSON only, one flat object. Use names exactly as listed.
heading (letters of the big heading): ${mixed(look,"heading",seed)}
effect (moves over the page): ${mixed(look,"effect",seed)}
stickers (a set of pictures): ${mixed(look,"stickers",seed)}
ticker: one short sentence that runs across the page
badges: two to four funny labels of two to four words
pet: only if there is an animal or creature in the request: its name, then one of ${names(look,"sticker").filter{it in animals}.shuffled(Random(seed)).joinToString(", ")}
tune: only if the request is about music, sound or games: ${mixed(look,"tune",seed)}
color_word and color: only if the request names a colour for the background: the word copied from the request, and the colour as #RRGGBB
Write ticker and badges in the language of the request and about ${if(creating)"what the request is about" else "this site: "+plan.optString("title").take(90)+". "+plan.optString("tagline").take(120)}
Request: $request
{"heading":"...","effect":"...","stickers":"...","ticker":"...","badges":["...","..."]}
""".trim()
 /** Or only what was asked for, one thing at a time. */
 fun addPrompt(request:String,look:JSONObject,plan:JSONObject):String{
  val styles=plan.optJSONObject("design")?.optJSONObject("styles")?:JSONObject()
  val now=listOf("page.effect" to "effect","heading.effect" to "heading","hero.stickers" to "stickers","page.trail" to "trail","page.divider" to "divider","page.pattern" to "pattern").filter{styles.optString(it.first).isNotEmpty()}.joinToString(", "){it.second+" "+styles.optString(it.first)}
  return """
Somebody wants to add something to their website, or take it away. Which of these do they ask for? List only what they ask for, usually one thing.
- effect (moves over the page): ${names(look,"effect").joinToString(", ")}
- heading (letters of the big heading): ${names(look,"heading").joinToString(", ")}
- stickers (a set of pictures at the top): ${names(look,"stickers").joinToString(", ")}
- trail (behind the finger or mouse): ${names(look,"trail").joinToString(", ")}
- divider (lines between the parts): ${names(look,"divider").joinToString(", ")}
- pattern (background): ${names(look,"pattern").joinToString(", ")}
- ticker (running text): the sentence
- badges (little labels): the text of one label
- pet: its name, then one of ${names(look,"sticker").filter{it in animals}.joinToString(", ")}
- tune (music): ${names(look,"tune").joinToString(", ")}
Take something away with the name "none".
${if(now.isEmpty())"" else "On the site now: $now\n"}Request: $request
JSON only: {"add":[{"what":"...","name":"..."}]}
""".trim()
 }
 /** What to add, from an answer that may have put the name in the wrong place ("what":"snow") or made one up ("dancing" stickers). */
 fun additions(raw:JSONObject,look:JSONObject,seed:Int,request:String=""):JSONObject{
  val out=JSONObject()
  val list=raw.optJSONArray("add")?:raw.optJSONObject("add")?.let{JSONArray().put(it)}?:JSONArray()
  val free=setOf("ticker","badges","pet")
  for(i in 0 until list.length()){
   val one=list.optJSONObject(i)?:continue
   val said=listOf("what","name").map{one.optString(it).trim()}
   fun words(t:String)=t.lowercase().split(Regex("[^a-z0-9]+")).filter{it.isNotEmpty()}
   val field=said.firstNotNullOfOrNull{t->fields.firstOrNull{f->f!="world"&&f!="color"&&words(t).any{it.trimEnd('s')==f.trimEnd('s')}}}
   val name=said.lastOrNull{t->field==null||words(t).none{it.trimEnd('s')==field.trimEnd('s')}}?:said[1]
   if(field in free){
    if(name.isEmpty()||name=="...")continue
    if(field=="badges")out.put(field,(out.optJSONArray(field)?:JSONArray()).put(name)) else out.put(field!!,name)
    continue
   }
   if(field!=null&&name.lowercase()=="none"){out.put(field,"none");continue}
   val lists=if(field!=null)listOf(field) else listOf("effect","heading","stickers","trail","divider","pattern","tune")
   val found=lists.firstNotNullOfOrNull{f->names(look,f).firstOrNull{n->said.any{t->words(t).any{it.trimEnd('s')==n.trimEnd('s')}}}?.let{f to it}}
   when{
    found!=null->out.put(found.first,found.second)
    // One picture by name ("a duck"): the engine shows the set it belongs to.
    field=="stickers"&&names(look,"sticker").any{it in words(name)}->out.put(field,names(look,"sticker").first{it in words(name)})
    // A made-up name: what the request itself names comes before chance.
    field!=null&&(names(look,field)+(if(field=="stickers")names(look,"sticker") else emptyList())).any{it in words(request)}->
     out.put(field,(names(look,field)+(if(field=="stickers")names(look,"sticker") else emptyList())).first{it in words(request)})
    field!=null->names(look,field).randomOrNull(Random(seed))?.let{out.put(field,it)}
   }
  }
  require(out.length()>0){"Name at least one thing from the list with \"what\" and \"name\"."}
  return out
 }
 /** A plain site made different, still plain: everyday colours and a layout. */
 fun plainPrompt(request:String,look:JSONObject,plan:JSONObject,seed:Int):String{
  val theme=plan.optString("theme");val layout=plan.optJSONObject("design")?.optString("layout").orEmpty()
  fun list(key:String,now:String)=listed(look,key).filter{it.optString("id")!=now}.shuffled(Random(seed))
  return """
Choose other colours and another layout for a modern website, so that it looks as the request says. Use names exactly as listed.
colours: ${list("themes",theme).joinToString(", "){it.optString("id")+" ("+it.optString("about")+")"}}
layouts:
${list("layouts",layout).joinToString("\n"){"- "+it.optString("id")+": "+it.optString("about")}}
Request: $request
JSON only: {"colours":"...","layout":"..."}
""".trim()
 }
 fun plain(raw:JSONObject,look:JSONObject):JSONArray{
  val calls=JSONArray()
  fun said(vararg keys:String)=keys.map{raw.optString(it).trim().lowercase().substringBefore(':').substringBefore(' ')}.firstOrNull{it.isNotEmpty()}
  listed(look,"themes").firstOrNull{it.optString("id")==said("colours","colors","theme")}?.let{calls.put(JSONObject().put("tool","set_theme").put("theme",it.optString("id")))}
  listed(look,"layouts").firstOrNull{it.optString("id")==said("layout","layouts")}?.let{calls.put(JSONObject().put("tool","set_appearance").put("layout",it.optString("id")))}
  require(calls.length()>0){"Choose one name from colours and one from layouts."}
  return calls
 }
 private val decided=listOf("page.world","page.effect","page.trail","page.divider","page.pattern","hero.stickers","heading.effect")
 /** The choice as tool calls, one set_look for a retro one. None: a new site stays the modern site it is. */
 suspend fun choose(phone:AgentPhone,request:String,look:JSONObject,plan:JSONObject,creating:Boolean,seed:Int,page:String?=null,extra:Boolean=false):JSONArray{
  val now=plan.optJSONObject("design")?.optJSONObject("styles")?.optString("page.world").orEmpty()
  val about=worlds(look).firstOrNull{it.optString("id")==now}?.optString("about")
  val fate=when{extra->KEEP;creating->REPLACE;else->askValidated(phone,fatePrompt(request,about),"Look",1,2){fate(it)}}
  val world=if(fate!=REPLACE)fate else askValidated(phone,worldPrompt(request,look,plan,creating,seed),"Look",1,2){world(it,look,creating)}
  if(world==MODERN){
   if(creating)return JSONArray()
   val styles=plan.optJSONObject("design")?.optJSONObject("styles")
   // Nothing retro to take away: then it is the plain look itself that should change.
   if(decided.none{styles?.has(it)==true})return askValidated(phone,plainPrompt(request,look,plan,seed),"Look",1,2){plain(it,look)}
   return one(call(JSONObject().put("world",MODERN),seed,request,page))
  }
  if(world==KEEP)return askValidated(phone,addPrompt(request,look,plan),"Look",1,2){one(call(additions(it,look,seed,request),seed,request,page))}
  // The world alone is a finished look; an unusable list of toys does not cost it.
  val toys=try{askValidated(phone,toysPrompt(request,look,plan,world,creating,seed),"Look",1){it}}
   catch(e:IllegalStateException){phone.log("No toys chosen",e);JSONObject()}
  return one(call(toys.put("world",world),seed,request,page))
 }
 private fun one(call:JSONObject)=JSONArray().put(call)
 private val animals=setOf("cat","dog","dragon","duck","fish","dolphin","butterfly","bat","ghost","alien","wizard","mushroom")
 private val fields=listOf("world","effect","heading","stickers","divider","trail","pattern","color","ticker","badges","pet","tune")
 /** Every name there is, short, for a model that sees all tools at once. */
 fun catalogue(look:JSONObject):String="world ("+worlds(look).joinToString("; "){it.optString("id")+": "+it.optString("about")}+"); "+
  listOf("effect","heading","divider","trail","stickers","pattern","tune","sticker").joinToString("; "){it+" "+names(look,it).joinToString(",")}
 /** The answer as a set_look call; the seed picks among the mixes a world has, so the same wish does not always look the same. */
 fun call(raw:JSONObject,seed:Int,request:String,page:String?=null):JSONObject{
  val source=raw.optJSONObject("look")?:raw
  val call=JSONObject().put("tool","set_look").put("seed",seed)
  for(key in fields){
   val value=source.opt(key)?:continue
   when{
    value is JSONArray&&key=="badges"->call.put(key,value)
    value is JSONArray->value.optString(0).takeIf{it.isNotBlank()}?.let{call.put(key,it)}
    value is JSONObject->value.keys().asSequence().mapNotNull{value.opt(it) as? String}.joinToString(", ").takeIf{it.isNotBlank()}?.let{call.put(key,it)}
    value is String&&value.isNotBlank()&&value.trim()!="..."->call.put(key,DirectEdits.normalizedColor(value).takeIf{key=="color"}?:value.trim())
   }
  }
  // Small models like to add a colour nobody asked for: it counts only with the word it comes from.
  val word=source.optString("color_word").trim().lowercase()
  if(call.has("color")&&(word.length<3||word !in request.lowercase())&&call.getString("color").lowercase() !in request.lowercase())call.remove("color")
  require(fields.any{call.has(it)}){"Return a JSON object with at least one of: "+fields.joinToString(", ")+"."}
  page?.let{call.put("page",it)}
  return call
 }
}

/**
 * What kind of change a request is. A phone's model has a window of about 4,000 tokens: all tools, all tokens and the whole site
 * do not fit in it. One very short question decides which few tools the next one shows.
 */
internal object EditRouter{
 private class Part(val id:String,val about:String,val example:String,val tools:Set<String>)
 private val parts=listOf(
  Part("lists","what a list says: prices, opening hours, dates, questions and answers, customer quotes, links or numbers. Add, change, remove or make up entries, or start such a list","on Saturday we open at ten",setOf("set_rows","add_section")),
  Part("look","the style of the whole site: an era, a mood, a theme, modern or retro, calm or wild","make it feel like summer",emptySet()),
  Part("decoration","add or remove one playful decoration, the style stays: something that moves over the page, animated letters, stickers, badges, running text, a pet, music","put a duck on my page",emptySet()),
  Part("detail","how one exact thing looks: a colour, size, corner, border, spacing or alignment","the buttons should be bigger",setOf("set_design","set_styles","set_palette","set_theme","set_appearance","reset_design")),
  Part("words","change, shorten, translate or correct text inside a page: a heading, an introduction. Also the site's name","shorten the introduction",setOf("set_text","replace_text","set_rows","inspect_page")),
  Part("fill_site","write the texts of the site: fill it with content, replace empty or sample texts on its pages","my pages are still empty, write something",emptySet()),
  Part("pages","pages and the menu: add, rename, remove, copy or reorder a page, call a page something else","call the Contact page Say hi",setOf("edit_menu_item","add_page","duplicate_page","remove_page","edit_entry")),
  Part("sections","blocks on a page: add, remove, move or convert a block, contact details, photos that are on the site","move the first block down",setOf("add_section","remove_section","relocate_section","set_section_kind","set_media","set_rows","add_fun")),
  Part("new_post","write a new article, post or entry","write a post about our trip",setOf("start_content")),
  Part("no_change","only when nothing on the site should change: the person asks something, or wants what no website can do","who visited my site",setOf("respond")))
 val ids=parts.map{it.id}
 /** Answered by LookWriter instead of a tool call. */
 val looks=setOf("look","decoration")
 /** Who has selected a list talks about it: whatever text the request seemed to be about, its entries are meant. Looks, pages and photos stay. */
 fun onList(kinds:Set<String>):Set<String>{
  val loose=setOf("fill_site","new_post","no_change")
  return if(kinds.any{it in loose||it=="words"})kinds-loose+"lists" else kinds
 }
 fun tools(chosen:Set<String>):Set<String> = parts.filter{it.id in chosen}.flatMap{it.tools}.toSet()+"respond"
 fun prompt(request:String,without:Set<String> = emptySet(),blocks:String=""):String="""
What does this request want to change on a website? Pick the kind that fits best; add a second one only if the request clearly asks for two different things.
${parts.filter{it.id !in without}.joinToString("\n"){"- "+it.id+": "+it.about+". Example: "+it.example}}
$blocks
Request: $request
JSON only, first what should be different afterwards in a few words, then the kind: {"different":"...","kinds":["..."]}
""".trim()
 fun decode(raw:JSONObject):Set<String>{
  val given=raw.opt("kinds")?:raw.opt("kind")
  val list=when(given){is JSONArray->(0 until given.length()).map{given.optString(it)};is String->given.split(',',' ');else->emptyList()}
  val out=list.map{it.trim().lowercase()}.filter{it in ids}.take(2).toCollection(linkedSetOf())
  require(out.isNotEmpty()){"Choose from: "+ids.joinToString(", ")+"."}
  return out
 }
}
