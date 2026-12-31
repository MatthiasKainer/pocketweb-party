package dev.pocketweb.app

import org.json.JSONArray
import org.json.JSONObject

/** All media references are checked against the current saved/staged site.
 * A local path or old conversation alone is not evidence that a photo exists.
 */
internal object AgentContext {
 val contentTypes=setOf("blog-post","project","product","service","case-study","event","announcement","news","tutorial","how-to","faq","team-member","testimonial","portfolio","recipe","travel-guide","review","comparison","resource","documentation","release-notes","job","real-estate","workshop","course","podcast","newsletter","publication","story","fundraiser")
 fun photos(plan:JSONObject,page:String?=null,section:Int?=null):Set<String>{
  val out=linkedSetOf<String>()
  fun add(value:Any?){
   val path=value as? String?:return
   if(path.startsWith("media/")&&path.endsWith(".jpg")&&path.length<=80&&path.removePrefix("media/").removeSuffix(".jpg").all{it.isLetterOrDigit()&&it.code<128||it=='-'})out.add(path)
  }
  for(p in ToolEditPlanner.pageList(plan)){
   if(page!=null&&p.optString("slug")!=page)continue
   val blocks=p.optJSONArray("sections")?:JSONArray()
   for(i in 0 until blocks.length()){
    if(section!=null&&i!=section)continue
    val b=blocks.optJSONObject(i)?:continue
    add(b.opt("image"))
    val images=b.optJSONArray("images")?:JSONArray()
    for(j in 0 until images.length())add(images.opt(j))
   }
  }
  return out
 }
 fun selectedPhotos(plan:JSONObject,requested:JSONArray?):List<String>{
  if(requested==null)return emptyList()
  require(requested.length()<=3){I18n.now("ag.chooseUpToThree")}
  val known=photos(plan)
  val selected=(0 until requested.length()).map{requested.optString(it)}.distinct()
  require(selected.all{it in known}){I18n.now("ag.aSelectedPhotoIs")}
  return selected
 }
 fun pageBrief(plan:JSONObject,page:String):String{
  val p=ToolEditPlanner.pageList(plan).firstOrNull{it.optString("slug")==page}?:return ""
  val sections=p.optJSONArray("sections")?:JSONArray()
  val blocks=JSONArray()
  for(i in 0 until sections.length()){
   val b=sections.optJSONObject(i)?:continue
   blocks.put(JSONObject().put("title",b.optString("title")).put("text",b.optString("text").take(500)))
  }
  return JSONObject().put("heading",p.optString("heading")).put("intro",p.optString("intro")).put("sections",blocks).toString().take(4000)
 }
}
