package dev.pocketweb.app

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import org.json.JSONArray
import org.json.JSONObject
import kotlin.random.Random

/**
 * What writing a site needs from the phone. MainActivity is one; the testbench (tools/lab) is another, so what is measured
 * there is the code that ships.
 */
internal interface AgentPhone{
 /** Which model answers, for messages: nano, open, a provider's id. */
 val engine:String
 /** Whether this model can look at a photo of the site. */
 val vision:Boolean
 /** A model on the phone: a window of about 4,000 tokens, question and answer together. */
 val small:Boolean
 /** The language the person uses the app in, as a code. */
 val language:String
 /** One engine call; throws IllegalStateException with the engine's words when it refuses. */
 suspend fun native(action:String,payload:String):JSONObject
 suspend fun ask(instruction:String,prose:Boolean=false,timeoutMs:Long=85_000L):String
 suspend fun observePhoto(path:String):String
 fun report(phase:Int,message:String,preview:JSONObject?=null,page:String?=null)
 fun w(key:String,vararg vars:Pair<String,Any>):String
 fun log(message:String,e:Throwable)
}

/** The model's answers stayed unusable. The reason is for the model and the log, never for the person. */
internal class Unclear(reason:String):IllegalStateException(reason)

/** The language to write in, named for the model: the request's own, else the one given. Null when the request is in neither of the app's languages. */
internal object Tongue{
 private val names=mapOf("de" to "German","en" to "English")
 private val marks=mapOf(
  "de" to setOf("der","die","das","und","ist","ich","mit","für","ein","eine","mein","meine","nicht","auf","wie","soll","mach","bitte","über","im","zu","von"),
  "en" to setOf("the","and","is","my","with","for","a","an","of","to","on","make","please","it","about","like","that","i","in","we"))
 fun of(request:String,fallback:String):String?{
  val words=request.lowercase().split(Regex("[^\\p{L}]+")).filter{it.isNotEmpty()}
  val hits=marks.mapValues{(_,set)->words.count{it in set}}
  val best=hits.maxBy{it.value}
  return if(best.value==0&&words.size>4)null else names[if(hits.values.count{it==best.value}>1)fallback else best.key]
 }
 fun line(request:String,fallback:String)=of(request,fallback)?.let{"Write every text in $it."}?:"Write every text in the language of the user's request."
}

internal suspend fun <T> askValidated(phone:AgentPhone,instruction:String,stage:String,phase:Int,repairLimit:Int=1,agent:Boolean=false,validateResponse:suspend (JSONObject)->T):T{
 var nextPrompt=instruction
 for(attempt in 0..repairLimit){
  currentCoroutineContext().ensureActive()
  val raw=phone.ask(nextPrompt)
  try{return validateResponse(AiEditPlanner.extractObject(raw))}
  catch(invalid:IllegalArgumentException){
   val reason=invalid.message?:"Invalid AI response."
   if(attempt==repairLimit)throw Unclear(stage+" ("+phone.engine+"): "+reason)
   phone.report(phase,phone.w("m.gen.secondTry"))
   nextPrompt=if(agent)EditAgent.repairPrompt(instruction,raw,reason) else
    instruction+"\nThe previous response was rejected: "+reason.take(250)+". Return only a corrected, short JSON object that makes the requested change. Follow the example keys exactly."
  }
 }
 error("Unreachable repair loop")
}

/** Writes a new site: the starter owns the structure, the model fills in one page at a time. [named]: the person typed the name, so the starter has it and it stays. */
internal class SiteCreation(private val phone:AgentPhone,private val request:String,private val named:Boolean=false){
 class Created(val plan:JSONObject,val warning:String?,val unchanged:Boolean)
 /** [dress]: the look is still open, so the model may choose one from the request. Without an answer the starter's own look stays. */
 suspend fun run(starter:JSONObject,dress:Boolean=true,seed:Int=Random.nextInt(1_000_000)):Created{
  var warning:String?=null
  phone.report(1,phone.w("m.preparingYourWebsiteTemplate"))
  var draft=starter
  val look=phone.native("edit_registry","{}").optJSONObject("look")?:JSONObject()
  if(dress&&LookWriter.voice(look,draft).isEmpty())try{
   LookWriter.choose(phone,request,look,draft,true,seed).optJSONObject(0)?.let{call->
    call.remove("tool")
    draft=phone.native("dress",JSONObject().put("plan",draft).put("look",call).toString()).getJSONObject("plan")
   }
  }catch(cancel:CancellationException){throw cancel}
  catch(e:Exception){phone.log("No look chosen",e)}
  val voice=LookWriter.voice(look,draft)
  phone.report(1,phone.w("m.yourWebsiteStructureIs"),draft,"home")
  val missingPages=mutableListOf<String>()
  val pageSlugs=ToolEditPlanner.pageList(draft).map{it.getString("slug")}
  // The small model writes one short page at a time. Rust owns every
  // required field, layout, slug and section identity.
  suspend fun copyPage(slug:String,fields:List<String>?=null):JSONObject?{
   val page=ToolEditPlanner.pageList(draft).first{it.getString("slug")==slug}
   val instruction=SiteCreationWriter.prompt(request,draft,page,fields,voice,Tongue.line(request,phone.language),named)
   return try{
    val answer=AiEditPlanner.extractObject(phone.ask(instruction,timeoutMs=if(fields==null)40_000L else 15_000L))
    // A retry can only fill the still-missing slots, never overwrite
    // successfully written copy or the selected appearance.
    if(fields==null)answer else JSONObject().apply{
     for(field in fields)if(answer.has(field))put(field,answer.get(field))
    }
   }
   catch(cancel:CancellationException){throw cancel}
   catch(e:Exception){
    phone.log("Page copy unavailable: "+slug,e)
    null
   }
  }
  suspend fun applyCopy(slug:String,copy:JSONObject?):Set<String>{
   if(named)for(key in listOf("site_title","site_name","title"))copy?.remove(key)
   val result=phone.native("starter_fill",JSONObject().put("plan",draft).put("page",slug).put("copy",copy?:JSONObject()).toString())
   draft=result.getJSONObject("plan")
   val missing=result.getJSONArray("missing")
   return (0 until missing.length()).map{missing.getString(it)}.toSet()
  }
  for((index,slug) in pageSlugs.withIndex()){
   currentCoroutineContext().ensureActive()
   val page=ToolEditPlanner.pageList(draft).first{it.getString("slug")==slug}
   phone.report(2,phone.w("m.gen.writingPage","page" to page.getString("title"),"i" to index+1,"n" to pageSlugs.size),draft,slug)
   var missing=applyCopy(slug,copyPage(slug))
   if(missing.isNotEmpty()){
    phone.report(2,phone.w("m.gen.finishingPage","page" to page.getString("title")),draft,slug)
    val remaining=applyCopy(slug,copyPage(slug,missing.toList()))
    missing=missing.intersect(remaining)
   }
   if(missing.isNotEmpty())missingPages.add(page.getString("title"))
   phone.report(2,phone.w("m.pageReady"),draft,slug)
  }
  if(missingPages.isNotEmpty()){
   warning=phone.w("m.gen.starterLeft","pages" to missingPages.joinToString(", "))
  }
  currentCoroutineContext().ensureActive()
  phone.report(3,phone.w("m.validatingAndSavingYour"),draft,"home")
  // No model-supplied plan reaches this boundary. Save the validated
  // staged template exactly once, preserving undo and replacement rules.
  val result=phone.native("save",draft.toString())
  return Created(draft,warning,result.optBoolean("unchanged"))
 }
}

/** One edit request on a saved site: tool calls staged one after the other, saved once. */
internal class SiteEdit(private val phone:AgentPhone,private val request:String,private val current:JSONObject,private val activePage:String,private val selectedSection:Int,private val editorContext:JSONObject,private val seed:Int=Random.nextInt(1_000_000)){
 var calls=JSONArray()
  private set
 var staged:JSONObject=current
  private set
 private var previewPage=activePage
 var openedPage:String?=null
  private set
 var warning:String?=null
  private set
 var alreadyApplied=false
  private set
 var assistantReply:String?=null
  private set
 var contentHandoff:JSONObject?=null
  private set
 /** Facts only the person knows come first: the app asks for them in its chat, then calls fill. */
 private fun askForContent(){contentHandoff=JSONObject().put("type","fill").put("request",request)}
 private suspend fun previewTools(all:JSONArray):JSONObject{
  return try{phone.native("tools_preview",all.toString()).getJSONObject("plan")}
   catch(e:IllegalStateException){throw IllegalArgumentException(e.message?:"Invalid edit tool")}
 }
 private suspend fun stageTools(next:JSONArray,validated:JSONObject?=null):JSONObject{
  val all=ToolEditPlanner.append(calls,next)
  val previous=staged
  val candidate=validated?:previewTools(all)
  if(candidate.toString()==previous.toString())throw IllegalArgumentException("The tools did not change the website.")
  previewPage=EditAgent.previewPage(next.optJSONObject(0),previous,candidate,previewPage)
  calls=all;staged=candidate
  phone.report(2,phone.w("m.previewingChanges"),candidate,previewPage)
  return candidate
 }
 suspend fun addPage(name:String){
  phone.report(1,phone.w("m.addingPage"))
  stageTools(JSONArray().put(ToolEditPlanner.addPage(name)))
  openedPage=ToolEditPlanner.newPages(current,staged).single().getString("slug")
 }
 suspend fun commitDefaultPage(){
  val page=ToolEditPlanner.newPages(current,staged).single()
  stageTools(ToolEditPlanner.defaultPageContent(page))
  currentCoroutineContext().ensureActive()
  phone.report(3,phone.w("m.savingPage"))
  phone.native("tools_commit",calls.toString())
 }
 private val plainKinds=setOf("","text","feature")
 /**
  * Writes the texts of the site that is there, page by page, from what the person told in the chat. Blank ones first: only when
  * nothing is blank are the texts written anew. Names, menus, prices, hours, posts and every other block with rows stay.
  */
 suspend fun fill(){
  val look=phone.native("edit_registry","{}").optJSONObject("look")?:JSONObject()
  val voice=LookWriter.voice(look,current)
  val language=Tongue.line(request,current.optString("lang").ifEmpty{phone.language})
  fun slots(page:JSONObject):Map<String,Boolean>{
   val out=linkedMapOf("intro" to page.optString("intro").isBlank())
   val sections=page.optJSONArray("sections")?:JSONArray()
   for(i in 0 until sections.length())sections.getJSONObject(i).let{s->if(s.optString("kind") in plainKinds)out["s"+(i+1)+"_text"]=s.optString("text").isBlank()}
   return out
  }
  val pages=ToolEditPlanner.pageList(current).filter{!Regex("post-\\d+x*").matches(it.getString("slug"))}
  val blanks=pages.any{true in slots(it).values}
  var draft=current
  var written=0
  for((index,first) in pages.withIndex()){
   currentCoroutineContext().ensureActive()
   val slug=first.getString("slug")
   var left=slots(first).filterValues{it||!blanks}.keys.toList()
   phone.report(2,phone.w("m.gen.writingPage","page" to first.getString("title"),"i" to index+1,"n" to pages.size),draft,slug)
   for(attempt in 0..1){
    if(left.isEmpty())break
    val page=ToolEditPlanner.pageList(draft).first{it.getString("slug")==slug}
    val copy=try{AiEditPlanner.extractObject(phone.ask(SiteCreationWriter.prompt(request,draft,page,left,voice,language),timeoutMs=40_000L))}
     catch(cancel:CancellationException){throw cancel}
     catch(e:Exception){phone.log("Page not filled: "+slug,e);continue}
    val kept=JSONObject().apply{for(field in left)if(copy.optString(field).isNotBlank())put(field,copy.getString(field))}
    if(kept.length()==0)continue
    draft=phone.native("starter_fill",JSONObject().put("plan",draft).put("page",slug).put("copy",kept).toString()).getJSONObject("plan")
    written+=kept.length()
    left=left.filter{!kept.has(it)}
   }
   phone.report(2,phone.w("m.pageReady"),draft,slug)
  }
  if(written==0)throw Unclear("No page text was written")
  currentCoroutineContext().ensureActive()
  phone.report(3,phone.w("m.savingYourChange"))
  staged=draft
  phone.native("save",draft.toString())
  openedPage=activePage
 }
 suspend fun run(namedPage:String?){
  // Every accepted call advances the staged snapshot; a rejection leaves it intact.
  val capabilities=phone.native("edit_registry","{}")
  EditAgent.checkRegistry(capabilities)
  val registry=capabilities.getJSONArray("tokens")
  val layouts=capabilities.getJSONArray("layouts")
  val themes=capabilities.getJSONArray("themes")
  val look=capabilities.optJSONObject("look")?:JSONObject()
  val page=EditAgent.Catalog(staged,activePage,selectedSection)
  val blocks=page.blocks()
  // A model on the phone first says what kind of change this is; a cloud model sees everything at once.
  var kinds:Set<String> = if(!phone.small||namedPage!=null)emptySet() else{
   phone.report(1,phone.w("m.preparingTheNextChange"))
   askValidated(phone,EditRouter.prompt(request,blocks=blocks),"Edit",1){EditRouter.decode(it).let{found->if(page.listSelected())EditRouter.onList(found) else found}}
  }
  if("fill_site" in kinds){askForContent();return}
  var agentSteps=0
  val agentIdentities=EditAgent.Identities()
  val inspectedPages=linkedSetOf<String>()
  val imageObservations=linkedMapOf<String,String>()
  suspend fun agentStep(fillSlug:String?=null,complete:(JSONObject)->Boolean={true}):EditAgent.Step{
   if(agentSteps>=EditAgent.MAX_STEPS)throw IllegalStateException(phone.w("m.thisRequestNeedsToo"))
   currentCoroutineContext().ensureActive()
   val previous=staged
   val catalog=EditAgent.Catalog(previous,fillSlug?:activePage,if(fillSlug!=null)-1 else selectedSection,fillSlug,agentIdentities,inspectedPages,editorContext,imageObservations,phone.vision)
   val phase=if(calls.length()==0)1 else 2
   val label=if(fillSlug==null)"Edit" else "Fill page"
   phone.report(phase,if(fillSlug==null)phone.w("m.preparingTheNextChange") else phone.w("m.fillingTheNewPage"))
   val instruction=if(phone.small&&fillSlug==null)EditAgent.smallPrompt(request,catalog,registry,calls,kinds-EditRouter.looks,look)
    else EditAgent.prompt(request,catalog,registry,calls,fillSlug!=null,layouts,themes,look)
   val (step,candidate)=askValidated(phone,instruction,label,phase,EditAgent.MAX_REPAIRS,true){raw->
    // A small model often leaves out "done" after the one step that was needed.
    if(phone.small&&fillSlug==null&&!raw.has("done")&&raw.has("tool"))raw.put("done",raw.optString("tool") !in EditAgent.inspections)
    val next=EditAgent.decode(raw,catalog)
    next.call?.takeIf{it.optString("tool")=="set_look"&&!it.has("seed")}?.put("seed",seed)
    val kind=next.call?.optString("tool")
    val local=kind!=null&&kind in EditAgent.localToolNames
    if(local&&fillSlug!=null)throw IllegalArgumentException("Finish the new page content first.")
    if(kind=="inspect_page"&&next.call!!.optString("page") in inspectedPages)throw IllegalArgumentException("That page is already inspected. Use its current fields.")
    if(kind=="inspect_image"&&next.call!!.optString("image") in imageObservations)throw IllegalArgumentException("That photo is already inspected. Use image_observations.")
    if(kind=="inspect_image"&&!phone.vision)throw IllegalArgumentException("Photo inspection is unavailable with this provider. Explain this via respond.")
    val candidate=if(next.call==null||local)previous else previewTools(ToolEditPlanner.append(calls,JSONArray().put(next.call)))
    if(next.call!=null&&!local&&candidate.toString()==previous.toString()&&(!next.done||calls.length()>0||fillSlug!=null))
     throw IllegalArgumentException("The requested change is already present. Do not repeat applied steps.")
    if(next.call==null&&calls.length()==0)throw IllegalArgumentException("No edits have been applied. Use respond to answer or explain why.")
    if(next.done&&!complete(candidate))throw IllegalArgumentException("The new page still needs an introduction and a starter section. Continue with done=false until both are present.")
    Pair(next,candidate)
   }
   agentSteps++
   step.call?.let{call->
    when(call.optString("tool")){
     "inspect_page"->inspectedPages.add(call.getString("page"))
     "inspect_image"->{
      val photo=call.getString("image")
      phone.report(phase,phone.w("m.lookingAtYourPhoto"))
      try{
       require(photo in AgentContext.photos(previous)){phone.w("m.thePhotoIsNo")}
       imageObservations[photo]=phone.observePhoto(photo)
      }catch(cancel:CancellationException){throw cancel}
      catch(e:Exception){
       assistantReply=phone.w("m.gen.photoNotInspected","why" to (e.message?:phone.w("m.gen.noImageModel")))
       return EditAgent.Step(null,true)
      }
     }
     "respond"->assistantReply=call.getString("message")+(if(calls.length()>0)"\n\n"+phone.w("m.gen.nothingSaved") else "")
     "start_content"->if(call.getString("type")=="fill")askForContent() else{
      // A writing handoff never commits a partially planned edit.
      val photos=AgentContext.selectedPhotos(current,call.optJSONArray("photos"))
      contentHandoff=JSONObject().put("type",call.getString("type")).put("request",request)
       .put("source_page",call.optString("source_page",activePage)).put("photos",JSONArray(photos))
     }
     else->if(candidate.toString()!=previous.toString())stageTools(JSONArray().put(call),candidate)
      else if(step.done&&calls.length()==0)alreadyApplied=true
    }
   }
   return step
  }
  suspend fun fillPage(page:JSONObject){
   val slug=page.getString("slug")
   fun complete(plan:JSONObject):Boolean{
    val p=ToolEditPlanner.pageList(plan).first{it.optString("slug")==slug}
    val sections=p.optJSONArray("sections")?:JSONArray()
    val hasSection=if(slug=="blog")(0 until sections.length()).any{sections.optJSONObject(it)?.optString("kind")=="collection"} else sections.length()>0
    return p.optString("intro")!=page.optString("intro")&&hasSection
   }
   for(round in 0 until 4){
    val step=agentStep(slug,::complete)
    if(step.done)return
   }
   throw IllegalStateException(phone.w("m.theNewPageNeeds"))
  }
  if(namedPage!=null){
   val page=ToolEditPlanner.newPages(current,staged).single()
   try{fillPage(page)}
   catch(cancel:CancellationException){throw cancel}
   catch(e:Exception){
    warning=phone.w("m.pageCreatedWithStarter")
    val slug=page.getString("slug")
    val p=ToolEditPlanner.pageList(staged).first{it.optString("slug")==slug}
    val defaults=ToolEditPlanner.defaultPageContent(page)
    if(p.optString("intro")==page.optString("intro"))stageTools(JSONArray().put(defaults.getJSONObject(0)))
    val sections=p.optJSONArray("sections")?:JSONArray()
    val missing=if(slug=="blog")(0 until sections.length()).none{sections.optJSONObject(it)?.optString("kind")=="collection"} else sections.length()==0
    if(missing)stageTools(JSONArray().put(defaults.getJSONObject(1)))
   }
  }else{
   if(kinds.any{it in EditRouter.looks})try{
    stageTools(LookWriter.choose(phone,request,look,staged,false,seed,activePage,"look" !in kinds))
   }catch(e:RuntimeException){
    if(e is CancellationException||(e !is IllegalArgumentException&&e !is Unclear))throw e
    // Nothing to change about the look: then the request was about something else.
    phone.log("No look came of it",e)
    kinds=kinds-EditRouter.looks
    if(kinds.isEmpty())kinds=askValidated(phone,EditRouter.prompt(request,EditRouter.looks,blocks),"Edit",1){EditRouter.decode(it)}-EditRouter.looks
    if(kinds.isEmpty())throw Unclear("No kind of change fits")
    if("fill_site" in kinds){askForContent();return}
   }
   var done=kinds.isNotEmpty()&&(kinds-EditRouter.looks).isEmpty()
   while(!done&&agentSteps<EditAgent.MAX_STEPS){
    val previous=staged
    val step=agentStep()
    if(assistantReply!=null||contentHandoff!=null)return
    for(page in ToolEditPlanner.newPages(previous,staged)){
     openedPage=page.getString("slug")
     // Duplicated pages already carry their original content.
     if(step.call?.optString("tool")=="add_page")fillPage(page)
    }
    if(step.done){done=true;break}
   }
   if(!done)throw IllegalStateException(phone.w("m.thisRequestNeedsMore"))
  }
  if(calls.length()==0){
   if(alreadyApplied)return
   throw IllegalStateException(phone.w("m.noChangesWereMade"))
  }
  currentCoroutineContext().ensureActive()
  phone.report(3,phone.w("m.savingYourChange"))
  val committed=phone.native("tools_commit",calls.toString())
  if(!committed.optBoolean("changed"))throw IllegalStateException(phone.w("m.nothingChanged"))
  openedPage=previewPage
 }
}
