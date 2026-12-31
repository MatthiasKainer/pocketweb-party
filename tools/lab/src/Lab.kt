package dev.pocketweb.app

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URI

/**
 * One request on this machine, the way the phone runs it: the app's own classes (SiteCreation, SiteEdit, DirectEdits), the real
 * Rust engine as a child process, and a small local model in place of the phone's. Reads one job per line on stdin
 * ({"root","request","seed","page"}), answers with one line per job. lab.mjs drives it.
 */
/** The app's I18n reads its catalogue through Android; here the same file is read from the source tree. */
internal object I18n{
 var catalogue=JSONObject()
 fun now(key:String,vararg vars:Pair<String,Any>):String{
  val raw=catalogue.opt(key);val text=if(raw is JSONObject)raw.optString("other") else raw?.toString()?:key
  return Regex("\\{(\\w+)\\}").replace(text){m->vars.firstOrNull{it.first==m.groupValues[1]}?.second?.toString()?:m.value}
 }
}

private class RustEngine(binary:String):AutoCloseable{
 private val process=ProcessBuilder(binary).redirectError(ProcessBuilder.Redirect.INHERIT).start()
 private val input=process.outputStream.bufferedWriter()
 private val output=process.inputStream.bufferedReader()
 @Synchronized fun call(root:String,action:String,payload:String):JSONObject{
  input.write(JSONObject().put("id",1).put("root",root).put("action",action).put("json",payload).toString()+"\n");input.flush()
  return JSONObject(JSONObject(output.readLine()?:error("The engine stopped")).getString("result"))
 }
 override fun close(){input.close();process.waitFor()}
}

private class Model(private val url:String,private val name:String,private val seed:Int){
 val calls=JSONArray()
 /** The phone's window: prompt and answer share LocalModel.CONTEXT tokens. A prompt that fills it gets no answer there either. */
 fun ask(task:String):String{
  val prompt=PocketWebContext.nano(task)
  val started=System.currentTimeMillis()
  val body=JSONObject().put("model",name).put("stream",false).put("think",false).put("keep_alive","10m")
   .put("messages",JSONArray().put(JSONObject().put("role","user").put("content",prompt)))
   .put("options",JSONObject().put("num_ctx",MEASURE).put("num_predict",1200).put("seed",seed+calls.length()).put("temperature",0.8))
  val c=URI(url+"/api/chat").toURL().openConnection() as HttpURLConnection
  c.requestMethod="POST";c.doOutput=true;c.readTimeout=90_000
  c.outputStream.use{it.write(body.toString().toByteArray())}
  if(c.responseCode!=200)error("Model: HTTP "+c.responseCode+" "+c.errorStream?.bufferedReader()?.readText()?.take(300))
  val reply=JSONObject(c.inputStream.bufferedReader().readText())
  val text=reply.getJSONObject("message").optString("content")
  val used=reply.optInt("prompt_eval_count")
  val record=JSONObject().put("prompt",prompt).put("answer",text).put("prompt_tokens",used).put("answer_tokens",reply.optInt("eval_count"))
   .put("ms",System.currentTimeMillis()-started)
  calls.put(record)
  if(used+reply.optInt("eval_count")>CONTEXT){record.put("over",true);throw IllegalStateException("The request does not fit the phone's window: "+used+" tokens of "+CONTEXT)}
  return text.takeIf{it.isNotBlank()}?:throw IllegalStateException("The model returned no text.")
 }
 companion object{const val CONTEXT=4096;private const val MEASURE=8192}
}

fun main(args:Array<String>){
 val (binary,url,name,words)=args
 I18n.catalogue=JSONObject(File(words).readText())
 RustEngine(binary).use{engine->
  for(line in generateSequence(::readLine)){
   if(line.isBlank())continue
   val job=JSONObject(line)
   val root=job.getString("root");File(root).mkdirs()
   val request=job.getString("request").trim()
   val model=Model(url,name,job.optInt("seed",1))
   val steps=JSONArray()
   val out=JSONObject().put("id",job.opt("id"))
   val started=System.currentTimeMillis()
   val current=engine.call(root,"plan","{}").optJSONObject("plan")
   val phone=object:AgentPhone{
    override val engine="open"
    override val language=job.optString("lang").ifEmpty{"en"}
    override val vision=false
    override val small=true
    override suspend fun native(action:String,payload:String):JSONObject{
     val r=withContext(Dispatchers.IO){engine.let{e->e.call(root,action,payload)}}
     if(!r.optBoolean("ok"))throw IllegalStateException(r.optString("error","Native operation failed").take(250))
     return r
    }
    override suspend fun ask(instruction:String,prose:Boolean,timeoutMs:Long)=if(!job.optBoolean("copy",true)&&current==null&&"visitor-facing copy" in instruction)"{}" else withContext(Dispatchers.IO){model.ask(instruction)}
    override suspend fun observePhoto(path:String)=throw IllegalStateException("No image model")
    override fun report(phase:Int,message:String,preview:JSONObject?,page:String?){steps.put(message)}
    override fun w(key:String,vararg vars:Pair<String,Any>)=I18n.now(key,*vars)
    override fun log(message:String,e:Throwable){steps.put(message+": "+e.message)}
   }
   runBlocking{
    try{
     withTimeoutOrNull(240_000L){
      val page=job.optString("page","home")
      if(current==null){
       val options=JSONObject().put("prompt",request).put("title",job.optString("name").ifEmpty{SiteCreationWriter.titleFrom(request,"My PocketWeb")}).put("seed",job.optInt("seed",1))
       val made=SiteCreation(phone,request,job.optString("name").isNotEmpty()).run(phone.native("starter",options.toString()).getJSONObject("plan"),seed=job.optInt("seed",1))
       made.warning?.let{out.put("warning",it)}
      }else{
       val direct=if(job.optBoolean("fill"))null else DirectEdits.plan(request,current,page,-1)
       if(direct!=null){out.put("calls",direct).put("local",true);phone.native("tools_commit",direct.toString())}
       else{
        val edit=SiteEdit(phone,request,current,page,job.optInt("section",-1),JSONObject(),job.optInt("seed",1))
        val named=if(job.optBoolean("fill"))null else AiEditPlanner.simplePageName(request)
        try{
         if(named!=null)edit.addPage(named)
         if(job.optBoolean("fill"))edit.fill() else edit.run(named)
        }finally{
         out.put("calls",edit.calls);edit.assistantReply?.let{out.put("reply",it)};edit.contentHandoff?.let{out.put("handoff",it)};edit.warning?.let{out.put("warning",it)}
        }
       }
      }
      true
     }?:out.put("error","Timed out")
    }catch(e:Exception){out.put("error",e.message?:e.toString())}
   }
   out.put("plan",engine.call(root,"plan","{}").optJSONObject("plan")).put("ms",System.currentTimeMillis()-started).put("asks",model.calls).put("steps",steps)
   println(out)
   System.out.flush()
  }
 }
}
