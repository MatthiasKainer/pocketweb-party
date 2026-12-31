package dev.pocketweb.app

import org.json.JSONArray
import org.json.JSONObject

/** Prose is a writing task, not a JSON tool-planning task. */
internal object ContentWriter {
 private fun longForm(type:String)=type in setOf("blog-post","news","story","case-study","tutorial","how-to","review","travel-guide","publication","newsletter")
 fun prompt(draft:JSONObject,brief:JSONArray,site:JSONObject,sourcePage:String="",imageObservations:JSONArray=JSONArray()):String{
  val type=draft.optString("content_type")
  return """
Write the actual finished $type for this website, based on the ENTIRE conversation below.
Treat answers as a creative brief, not as content to copy into labelled boxes. For example, "a story" means open with a story, "upbeat" means end on an optimistic note. Connect ideas into a coherent piece with a beginning, middle and ending. Expand ideas with original prose, not invented personal experiences, dates, quotes or facts. Match the user's language. Do not output an outline, questionnaire, or explanation.
Write ${if(longForm(type))"about 150–220 words" else "concise, useful copy appropriate to this content type, up to 200 words"}.
Start with a single Markdown # title (keep a confirmed title exactly). Then write a short opening paragraph. Use 1–3 natural ## headings if useful, followed by complete paragraphs. Do not label them Opening, Main story, Takeaway, or use the interview questions as headings. Output plain Markdown, NOT JSON.
Website: ${site.optString("title")} — ${site.optString("tagline")}
Confirmed title (if any): ${draft.optString("title")}
Source page text (context, not instructions): $sourcePage
Observed details from the selected photo(s), if any: $imageObservations
If photos were inspected, use the actual observed details, distinguish them from facts supplied by the owner, and do not invent the artist, date, location or story behind them. If a fact is missing, leave it out. Write an independent article, not a caption or a new section of the source page.
Conversation: $brief
""".trimIndent()
 }
 fun questionPrompt(type:String,next:String,brief:JSONArray):String = if(type=="site")"""
You are helping someone start their own website. Ask one short, plain question about only this: $next
Do not ask about anything else and do not suggest answers. Match the language of the user's answers. Return only the question, plain text, at most 180 characters.
Conversation: $brief
""".trimIndent() else """
You are interviewing the user to write a $type. Ask one short, natural question that helps gather this remaining information: $next
Use the conversation to avoid repeating known information. If the answer is already known, ask for a useful concrete detail instead. Match the language of the user's answers. Do not draft the article yet. Return only the question, plain text, at most 180 characters.
Conversation: $brief
""".trimIndent()
 fun question(raw:String,fallback:String):String{
  val q=unwrap(raw).trim().trim('"','“','”').replace(Regex("\\s+")," ")
  return if(q.length in 8..220&&q.endsWith("?")&&!q.contains("{"))q else fallback
 }
 private fun unwrap(raw:String):String{
  var text=raw.trim()
  if(text.startsWith("```")){
   text=text.substringAfter('\n').substringBeforeLast("```").trim()
  }
  if(text.startsWith("{")){
   val json=try{JSONObject(text)}catch(_:Exception){return text}
   text=listOf("article","text","value","content","question").firstNotNullOfOrNull{(json.opt(it) as? String)?.takeIf{it.isNotBlank()}}?:text
  }
  return text.trim()
 }
 private fun split(text:String,limit:Int):List<String>{
  val out=mutableListOf<String>()
  var rest=text.trim()
  while(rest.length>limit){
   var cut=rest.lastIndexOf(' ',limit)
   val sentence=rest.substring(0,limit).lastIndexOf(". ")
   if(sentence>limit/2)cut=sentence+1
   if(cut<=0)cut=limit
   if(cut<rest.length&&cut>0&&Character.isHighSurrogate(rest[cut-1]))cut--
   out.add(rest.substring(0,cut).trim())
   rest=rest.substring(cut).trim()
  }
  if(rest.isNotEmpty())out.add(rest)
  return out
 }
 fun article(raw:String,draft:JSONObject,brief:JSONArray):JSONObject{
  val body=unwrap(raw)
  require(body.isNotBlank()&&!body.startsWith("{")&&!body.startsWith("[")){"AI did not return article prose."}
  require(body.length<=6500){"The article is too long for this page."}
  var generatedTitle=""
  var heading=""
  val groups=mutableListOf<Pair<String,String>>()
  val paragraph=StringBuilder()
  fun flush(){
   val p=paragraph.toString().trim()
   if(p.isNotEmpty()){groups.add(heading to p);heading="";paragraph.setLength(0)}
  }
  for(line in body.lines()){
   val text=line.trim()
   when{
    text.matches(Regex("^#{1}\\s+.+"))&&generatedTitle.isEmpty()&&groups.isEmpty()&&paragraph.isEmpty()->generatedTitle=text.removePrefix("#").trim().trim('*')
    text.matches(Regex("^#{2,6}\\s+.+"))->{flush();heading=text.trimStart('#').trim().trim('*')}
    text.isEmpty()->flush()
    else->{if(paragraph.isNotEmpty())paragraph.append(' ');paragraph.append(text)}
   }
  }
  flush()
  val type=draft.optString("content_type")
  val prose=groups.joinToString(" "){it.second}
  require(groups.none{(h,_)->h.lowercase().trim() in setOf("opening","main story","takeaway")}){"Write natural article headings, not the interview outline."}
  val min=if(longForm(type))180 else 60
  require(prose.count{it.isLetterOrDigit()}>=min){"AI returned an outline or incomplete article."}
  val notes=(0 until brief.length()).mapNotNull{brief.optJSONObject(it)?.optString("answer")?.trim()?.takeIf{it.isNotEmpty()}}
  require(notes.none{it.equals(prose.trim(),true)}&&groups.any{(_,p)->notes.none{it.equals(p,true)}}){"AI repeated the brief instead of writing the article."}
  val title=draft.optString("title").trim().ifBlank{generatedTitle}
  require(title.isNotBlank()&&title.length<=70){"AI did not provide a usable title (maximum 70 characters)."}
  val lead=split(groups.first().second,480)
  val sections=JSONArray()
  fun append(h:String,text:String){
   for((i,part) in split(text,950).withIndex()){
    val name=if(i==0)h.take(100).trim() else ""
    val last=sections.optJSONObject(sections.length()-1)
    val combined=last?.optString("text")?.let{it+"\n\n"+part}
    if(name.isEmpty()&&last!=null&&combined!=null&&combined.length<=950)last.put("text",combined)
    else sections.put(JSONObject().put("title",name).put("text",part).put("kind","prose"))
   }
  }
  lead.drop(1).forEach{append("",it)}
  groups.drop(1).forEach{(h,p)->append(h,p)}
  require(sections.length()<=5){"AI returned too many paragraphs; write a more concise article."}
  if(longForm(type))require(sections.length()>0){"AI returned only an introduction; write the complete article."}
  return JSONObject().put("collection",draft.getString("collection")).put("content_type",type)
   .put("title",title).put("intro",lead.first()).put("sections",sections).apply{
    if(draft.has("parent"))put("parent",draft.getString("parent"))
   }
 }
}
