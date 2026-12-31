package dev.pocketweb.app

import android.app.ActivityManager
import android.content.Context
import android.net.ConnectivityManager
import android.os.Build
import android.os.StatFs
import com.google.ai.edge.litertlm.Backend
import com.google.ai.edge.litertlm.Conversation
import com.google.ai.edge.litertlm.ConversationConfig
import com.google.ai.edge.litertlm.Engine
import com.google.ai.edge.litertlm.EngineConfig
import com.google.ai.edge.litertlm.LiteRtLmJniException
import com.google.ai.edge.litertlm.ThinkingConfig
import kotlinx.coroutines.suspendCancellableCoroutine
import java.io.File
import java.io.InputStream
import java.io.RandomAccessFile
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.Locale
import java.util.concurrent.Executors
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/**
 * The open model a phone without Gemini Nano can download and run itself: Gemma 4 E2B (Apache 2.0),
 * fetched without a login from one pinned revision. The rules here need no phone, so tests cover them.
 */
internal object LocalModel{
 const val NAME="Gemma 4"
 const val FILE="gemma-4-E2B-it.litertlm"
 const val URL="https://huggingface.co/litert-community/gemma-4-E2B-it-litert-lm/resolve/0cf3bf1bda4b23e529296ca85ea8ba97807e027c/"+FILE
 const val BYTES=2_588_147_712L
 const val SHA256="181938105e0eefd105961417e8da75903eacda102c4fce9ce90f50b97139a63c"
 const val SIZE="2.6 GB"
 // Phones sold with 8 GB, which report a little less than that. Smaller ones run out of memory on a long prompt.
 const val MIN_RAM=7_516_192_768L
 // Free storage kept beyond the file itself.
 const val SPARE=536_870_912L
 // Prompt and answer together, the window the Nano prompts are already written for. Memory grows steeply with it.
 const val CONTEXT=4096
 private fun gb(bytes:Long)=String.format(Locale.US,"%.1f GB",bytes/1e9)
 /** Why this phone cannot run the model, or null when it plausibly can. */
 fun unsupported(ramBytes:Long,abis64:List<String>):String?=when{
  "arm64-v8a" !in abis64->I18n.now("lm.thisPhoneCannotRun")
  ramBytes<MIN_RAM->I18n.now("l.ram","gb" to gb(ramBytes))
  else->null
 }
 /** Why the download cannot start, or null when there is room. [have] is what an earlier try already fetched. */
 fun noRoom(freeBytes:Long,have:Long):String?{
  val needed=BYTES-have.coerceIn(0,BYTES)+SPARE
  return if(freeBytes<needed)I18n.now("l.storage","need" to gb(needed),"free" to gb(freeBytes)) else null
 }
 /**
  * Who writes. A chosen cloud model or "nano" is used or nothing is ("none"); otherwise Gemini Nano,
  * then the downloaded open model, then a cloud model, then the template. Choosing the open model
  * puts it first once it is downloaded.
  */
 fun choose(selected:String,nano:Boolean,open:Boolean,cloud:Boolean):String=when{
  selected=="nano"->if(nano)"nano" else "none"
  selected!="auto"&&selected!="open"->if(cloud)"cloud" else "none"
  selected=="open"&&open->"open"
  nano->"nano"
  open->"open"
  cloud->"cloud"
  else->"template"
 }
 /** What the app shows: none (this phone cannot run it), download, downloading or ready. */
 fun state(unsupported:Boolean,ready:Boolean,busy:Boolean):String=when{
  ready->"ready"
  unsupported->"none"
  busy->"downloading"
  else->"download"
 }
 fun percent(done:Long,total:Long=BYTES):Int=if(total<=0)0 else (done.coerceIn(0,total)*100/total).toInt()
 /** One answer to a download request. [resumed] says the stream starts where it was asked to, not at zero. */
 class Source(val resumed:Boolean,val stream:InputStream)
 /** Adds to [part] from where an earlier try stopped. False when [stop] ended it early; the part stays. */
 fun fetch(part:File,open:(Long)->Source,stop:()->Boolean,progress:(Long)->Unit):Boolean{
  part.parentFile?.mkdirs()
  val have=if(part.isFile)part.length() else 0L
  val source=open(have)
  source.stream.use{input->
   RandomAccessFile(part,"rw").use{out->
    var done=if(source.resumed)have else 0L
    out.setLength(done);out.seek(done)
    val buffer=ByteArray(65536)
    while(true){
     if(stop())return false
     val n=input.read(buffer)
     if(n<0)break
     out.write(buffer,0,n);done+=n;progress(done)
    }
   }
  }
  return true
 }
 fun sha256(file:File):String{
  val digest=MessageDigest.getInstance("SHA-256")
  file.inputStream().use{input->
   val buffer=ByteArray(65536)
   while(true){val n=input.read(buffer);if(n<0)break;digest.update(buffer,0,n)}
  }
  return digest.digest().joinToString(""){"%02x".format(it)}
 }
 /** Moves a finished download into place when its size and SHA-256 are right. A wrong file is deleted. */
 fun accept(part:File,target:File,bytes:Long=BYTES,sha:String=SHA256):Boolean{
  if(part.length()!=bytes||sha256(part)!=sha){part.delete();return false}
  return part.renameTo(target)
 }
}

/** The model file on this phone, its download, and the loaded engine. One per app process. */
internal object LocalModelHost{
 // Loading, generating and releasing take turns on one thread.
 private val worker=Executors.newSingleThreadExecutor()
 private var engine:Engine?=null
 @Volatile private var talking:Conversation?=null
 @Volatile var busy=false
  private set
 @Volatile private var done=0L
 @Volatile private var stop=false
 /** What happened to the last download, for Settings. Empty when there is nothing to say. */
 @Volatile var note=""
  private set
 /** Called on any thread whenever the download moves on. */
 @Volatile var listener:(()->Unit)?=null

 private fun file(c:Context)=File(File(c.noBackupFilesDir,"models"),LocalModel.FILE)
 private fun part(c:Context)=File(file(c).path+".part")
 fun ready(c:Context)=file(c).length()==LocalModel.BYTES
 fun started(c:Context)=part(c).isFile
 fun unsupported(c:Context):String?{
  val memory=ActivityManager.MemoryInfo()
  (c.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager).getMemoryInfo(memory)
  return LocalModel.unsupported(memory.totalMem,Build.SUPPORTED_64_BIT_ABIS.toList())
 }
 fun state(c:Context)=LocalModel.state(unsupported(c)!=null,ready(c),busy)
 fun percent(c:Context)=LocalModel.percent(if(busy)done else part(c).length())

 private fun open(from:Long):LocalModel.Source{
  val c=URL(LocalModel.URL).openConnection() as HttpURLConnection
  c.connectTimeout=15_000;c.readTimeout=30_000
  c.setRequestProperty("Accept-Encoding","identity")
  if(from>0)c.setRequestProperty("Range","bytes="+from+"-")
  val status=c.responseCode
  if(status!=200&&status!=206){c.disconnect();throw java.io.IOException("HTTP "+status)}
  return LocalModel.Source(status==206,c.inputStream)
 }
 /** Starts or carries on the download. Only ever called from the person pressing Download. */
 fun download(c:Context,wifiOnly:Boolean){
  val app=c.applicationContext
  if(busy||ready(app))return
  busy=true;stop=false;note="";done=part(app).length()
  Thread{
   try{
    val part=part(app)
    part.parentFile?.mkdirs()
    LocalModel.noRoom(StatFs(app.noBackupFilesDir.path).availableBytes,part.length())?.let{throw IllegalStateException(it)}
    val network=app.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
    val wait=I18n.now("lm.waitingForWiFi")
    if(wifiOnly&&network.isActiveNetworkMetered)throw IllegalStateException(wait)
    var checked=System.currentTimeMillis()
    var metered=false
    var shown=-1
    val whole=part.length()>=LocalModel.BYTES||LocalModel.fetch(part,{open(it)},{
     val now=System.currentTimeMillis()
     if(wifiOnly&&now-checked>2000){checked=now;metered=network.isActiveNetworkMetered}
     stop||metered
    }){n->
     done=n
     val percent=LocalModel.percent(n)
     if(percent!=shown){shown=percent;listener?.invoke()}
    }
    if(whole){
     note=I18n.now("lm.checkingTheFile")
     listener?.invoke()
     note=if(LocalModel.accept(part,file(app)))"" else I18n.now("lm.theDownloadedFileWas")
    }else note=if(stop)I18n.now("lm.pausedPressDownloadTo") else wait
   }catch(e:IllegalStateException){note=e.message.orEmpty()}
   catch(e:Exception){
    android.util.Log.w("PocketWeb","Model download stopped",e)
    note=I18n.now("lm.theDownloadStoppedCheck")
   }finally{busy=false;listener?.invoke()}
  }.start()
 }
 fun pause(){stop=true}
 fun delete(c:Context){
  stop=true
  release()
  worker.execute{file(c.applicationContext).delete();part(c.applicationContext).delete();note="";listener?.invoke()}
 }

 private fun engine(c:Context):Engine=engine?:Engine(EngineConfig(modelPath=file(c).path,backend=Backend.CPU(),maxNumTokens=LocalModel.CONTEXT,cacheDir=c.cacheDir.path)).also{
  it.initialize()
  engine=it
 }
 private suspend fun <T> work(run:()->T):T=suspendCancellableCoroutine{next->
  worker.execute{
   if(next.isActive)try{next.resume(run())}
   catch(e:Throwable){next.resumeWithException(if(e is Exception)e else IllegalStateException(I18n.now("l.failed","why" to e.toString())))}
  }
  next.invokeOnCancellation{try{talking?.cancelProcess()}catch(_:Exception){}}
 }
 /** Loads the model when it is not loaded yet, which takes several seconds. */
 suspend fun load(c:Context){
  val app=c.applicationContext
  work{engine(app)}
 }
 /** One answer to one prompt, each in a fresh conversation. Cancelling the caller stops the model. */
 suspend fun generate(c:Context,prompt:String):String{
  val app=c.applicationContext
  return work{
   engine(app).createConversation(ConversationConfig(thinkingConfig=ThinkingConfig(enableThinking=false))).use{talk->
    talking=talk
    try{talk.sendMessage(prompt).toString()}
    catch(e:LiteRtLmJniException){
     android.util.Log.w("PocketWeb","Open model gave no answer",e)
     throw IllegalStateException(I18n.now("lm.theModelOnThis"))
    }finally{talking=null}
   }
  }.takeIf{it.isNotBlank()}?:throw IllegalStateException(I18n.now("c.noText","name" to LocalModel.NAME))
 }
 /** Frees the model's memory once the current answer is done. The next request loads it again. */
 fun release(){
  worker.execute{
   try{engine?.close()}catch(e:Exception){android.util.Log.w("PocketWeb","Model close failed",e)}
   engine=null
  }
 }
}
