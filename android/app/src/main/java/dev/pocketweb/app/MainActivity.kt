package dev.pocketweb.app

import android.app.*
import android.content.Intent
import android.net.Uri
import android.graphics.Color
import android.graphics.BitmapFactory
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.speech.RecognizerIntent
import android.text.InputType
import android.webkit.*
import android.widget.*
import android.view.View
import android.os.Build
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.inputmethod.InputMethodManager
import com.google.mlkit.genai.common.FeatureStatus
import com.google.mlkit.genai.common.DownloadStatus
import com.google.mlkit.genai.prompt.Generation
import com.google.mlkit.genai.prompt.ImagePart
import com.google.mlkit.genai.prompt.TextPart
import com.google.mlkit.genai.prompt.generateContentRequest
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.collect
import org.json.*
import java.io.File
import java.net.*
import java.io.RandomAccessFile
import java.util.concurrent.Executors

class MainActivity:Activity(){
 private external fun nativeCall(root:String,action:String,input:String):String
 private val bg get()=if(resources.configuration.uiMode and android.content.res.Configuration.UI_MODE_NIGHT_MASK == android.content.res.Configuration.UI_MODE_NIGHT_YES)Color.rgb(12,29,22) else Color.rgb(247,242,232)
 private val ink by lazy {if(resources.configuration.uiMode and android.content.res.Configuration.UI_MODE_NIGHT_MASK == android.content.res.Configuration.UI_MODE_NIGHT_YES)Color.rgb(247,242,232) else Color.rgb(22,61,46)}
 private val jobs=Executors.newCachedThreadPool()
 private val scope=CoroutineScope(SupervisorJob()+Dispatchers.Main)
 private lateinit var root:String
 private lateinit var web:WebView
 private lateinit var entry:EditText
 private lateinit var build:Button
 private lateinit var undoButton:Button
 private lateinit var redoButton:Button
 @Volatile private var editBusy=false
 private var historyCanUndo=false
 private var historyCanRedo=false
 private val nativeLock=Any()
 private lateinit var status:TextView
 private var server:ServerSocket?=null
 private var plan:JSONObject?=null
 private var postPhotos:List<String> =emptyList()
 private var generation:Job?=null
 private var interviewQuestionJob:Job?=null
 private var provider="auto"
 // Keys stay in memory only and are gone when the app closes.
 private val cloudKeys=mutableMapOf<String,String>()
 private lateinit var visualEditor:VisualEditor
 private lateinit var localPublisher:LocalPublisher
 private var activeGenerationId:String?=null
 private var dictateWaiter:String?=null
 private var lastEngine="phone"
 private var nanoReady:Boolean?=null
 // Set while Settings is open, so the open model's download shows its progress there.
 private var openRefresh:(()->Unit)?=null
 private val openListener:()->Unit={runOnUiThread{
  if(!isDestroyed){
   openRefresh?.invoke()
   // A build may be waiting for the download to finish.
   if(!LocalModelHost.busy)web.evaluateJavascript("window.__pocket&&__pocket.models&&__pocket.models()",null)
  }
 }}
 private var keepAwake=true
 private var resumeStarted=false
 private fun runningOnEmulator():Boolean{
  val fingerprint=Build.FINGERPRINT.lowercase()
  val model=Build.MODEL.lowercase()
  return fingerprint.contains("generic")||fingerprint.contains("emulator")||model.contains("sdk")||model.contains("emulator")
 }
 private fun px(n:Int)=(n*resources.displayMetrics.density).toInt()
 private fun shape(c:Int)=GradientDrawable().apply{setColor(c);cornerRadius=px(25).toFloat()}
 private fun btn(name:String,run:()->Unit)=Button(this).apply{
  text=name;isAllCaps=false;textSize=16f;setTextColor(if(ink==Color.rgb(247,242,232))Color.rgb(22,61,46) else Color.WHITE);background=shape(ink);setOnClickListener{run()}
 }
 private fun label(name:String,size:Float)=TextView(this).apply{text=name;textSize=size;setTextColor(ink)}
 override fun onCreate(savedInstanceState:Bundle?){
  super.onCreate(savedInstanceState)
  I18n.words(this)
  if(Build.VERSION.SDK_INT>=Build.VERSION_CODES.R)window.setDecorFitsSystemWindows(false)
  root=File(filesDir,"pocketweb").absolutePath
  localPublisher=LocalPublisher(File(root))
  provider=getPreferences(MODE_PRIVATE).getString("provider","auto")?:"auto"
  LocalModelHost.listener=openListener
  keepAwake=getPreferences(MODE_PRIVATE).getBoolean("keep_awake",true)
  val e2e=intent?.getStringExtra("e2e")
  if(!e2e.isNullOrBlank()&&(applicationInfo.flags and android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE)!=0){
   try{
    val saved=nativeJson("generate",offlinePlan(e2e).toString())
    if(saved.has("error")) android.util.Log.e("PocketWebHost",saved.getString("error"))
    else{
     val signed=nativeJson("publish","{}")
     if(signed.has("error")) android.util.Log.e("PocketWebHost",signed.getString("error"))
     else android.util.Log.i("PocketWebHost",beginHosting(null, publicRecord()))
    }
   }catch(e:Exception){android.util.Log.e("PocketWebHost",e.message?:"Could not host")}
  }
  status=TextView(this)
  entry=EditText(this)
  build=Button(this)
  undoButton=Button(this)
  redoButton=Button(this)
  if((applicationInfo.flags and android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE)!=0)
   WebView.setWebContentsDebuggingEnabled(true)
  web=WebView(this).apply{
   settings.javaScriptEnabled=true
   settings.domStorageEnabled=true
   settings.allowFileAccess=false
   settings.mediaPlaybackRequiresUserGesture=true
   setBackgroundColor(bg)
   addJavascriptInterface(ShellBridge(),"PocketBridge")
   webChromeClient=object:WebChromeClient(){
    // Android's own dialog is headed "The page at http://127.0.0.1 says".
    override fun onJsConfirm(view:WebView?,url:String?,message:String?,result:android.webkit.JsResult):Boolean{
     if(isFinishing)return false
     AlertDialog.Builder(this@MainActivity).setMessage(message)
      .setPositiveButton(w("m.ok")){_,_->result.confirm()}
      .setNegativeButton(w("m.cancel")){_,_->result.cancel()}
      .setOnCancelListener{result.cancel()}.show()
     return true
    }
   }
   webViewClient=object:WebViewClient(){
    override fun shouldOverrideUrlLoading(view:WebView?,request:WebResourceRequest?):Boolean{
     val url=request?.url?:return true
     if(url.host=="127.0.0.1"&&url.port==shellPort){
      if(url.path=="/__edit"||url.path=="/__section")return true
      return false
     }
     if((url.scheme=="https"||url.scheme=="tel"||url.scheme=="mailto"||url.scheme=="sms")&&request.isForMainFrame&&request.hasGesture()){
      try{startActivity(Intent(Intent.ACTION_VIEW,url))}catch(_:Exception){}
     }
     return true
    }
    override fun onPageFinished(view:WebView?,url:String?){
     // The first insets came before the page could take them.
     view?.requestApplyInsets()
     val waiting=unsaid.toList();unsaid.clear();waiting.forEach{(message,error)->toastJs(message,error)}
     if(nanoReady==false) markEngineOffline()
    }
    override fun onRenderProcessGone(view:WebView?,detail:RenderProcessGoneDetail?):Boolean{
     // A dead renderer must not take the published site down with it.
     return true
    }
   }
  }
  setContentView(web)
  if(Build.VERSION.SDK_INT>=Build.VERSION_CODES.R){
   web.setOnApplyWindowInsetsListener{view,insets->
    val bars=insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
    val ime=insets.getInsets(WindowInsets.Type.ime())
    val limit=resources.displayMetrics.heightPixels/3
    val top=bars.top.coerceAtMost(limit)
    // Padding the WebView does not move the page. The composer reads --kb.
    view.setPadding(bars.left.coerceAtMost(limit),top,bars.right.coerceAtMost(limit),bars.bottom.coerceAtMost(limit))
    // It does not end above the system bar either, so the keyboard counts from the bottom of the screen.
    val keyboard=ime.bottom/resources.displayMetrics.density
    view.post{
     val visible=android.graphics.Rect()
     view.getWindowVisibleDisplayFrame(visible)
     val location=IntArray(2)
     view.getLocationOnScreen(location)
     val measured=if(insets.isVisible(WindowInsets.Type.ime())&&visible.bottom>0)
      (location[1]+view.height-visible.bottom).coerceAtLeast(0)/resources.displayMetrics.density
      else 0f
     // The page keeps its controls clear of the system's buttons, gesture bar and clock: by as much as those lie over it.
     val screen=resources.displayMetrics.density
     val whole=if(Build.VERSION.SDK_INT>=Build.VERSION_CODES.R)windowManager.currentWindowMetrics.bounds.height() else view.rootView.height
     val over=(top-location[1]).coerceAtLeast(0)/screen
     val under=(bars.bottom-(whole-location[1]-view.height)).coerceAtLeast(0)/screen
     web.evaluateJavascript("window.__pocket&&__pocket.setEdge&&__pocket.setEdge("+under+","+over+")",null)
     web.evaluateJavascript("window.__pocket&&__pocket.setKeyboard&&__pocket.setKeyboard("+keyboard+","+measured+")",null)
    }
    insets
   }
   web.requestApplyInsets()
  }
  visualEditor=VisualEditor(this,File(root),{plan},{action,value,done->invoke(action,value,done)},{reloadPlan()},{message->toastJs(message)},{message->toastJs(message,true)})
  // Photos and a video for a new post wait here until the screen asks for them with "takePost".
  visualEditor.onPost={paths->
   postPhotos=paths
   web.evaluateJavascript("window.__pocket&&__pocket.compose&&__pocket.compose()",null)
  }
  Following.signedMove={site,note->nativeJson("move-verify",JSONObject().put("id",site).put("note",note).toString()).optBoolean("ok")}
  jobs.execute{serve()}
  jobs.execute{syncName();if(Hosts.mine(File(root)).optString("domain").isNotEmpty())Hosts.domainLive(File(root),ownId(),Following::get)}
  reloadPlan()
  resumeHostingIfNeeded()
  // No Firebase configuration in this build means no knocks.
  try{com.google.firebase.messaging.FirebaseMessaging.getInstance().token.addOnSuccessListener{KnockService.save(this,it)}}catch(_:Exception){}
  openForKnock()
  postShared()
  signRequested()
  openRequested()
  // News while the app is on screen (KnockService.event) comes here and is shown as a banner; the screen reads the new item at once.
  val filter=android.content.IntentFilter(KnockService.LIVE)
  if(Build.VERSION.SDK_INT>=33)registerReceiver(news,filter,RECEIVER_NOT_EXPORTED) else @Suppress("UnspecifiedRegisterReceiverFlag") registerReceiver(news,filter)
 }
 private val news=object:android.content.BroadcastReceiver(){
  override fun onReceive(context:android.content.Context,intent:Intent){
   if(!this@MainActivity::web.isInitialized)return
   val ev=JSONObject().put("kind",intent.getStringExtra("kind").orEmpty()).put("title",intent.getStringExtra("title").orEmpty()).put("text",intent.getStringExtra("text").orEmpty())
   web.evaluateJavascript("window.__pocket&&__pocket.news&&__pocket.news("+JSONObject.quote(ev.toString())+")",null)
  }
 }
 // With "Keep online when screen is off" switched off, the site is open only while this app is.
 override fun onStop(){
  super.onStop()
  // News that came as a banner and was not dealt with goes into the notification shade now.
  try{KnockService.later(this)}catch(_:Exception){}
  if(!keepAwake)try{stopService(Intent(this,HostService::class.java))}catch(_:Exception){}
 }
 // Back goes through the page first: it closes an open sheet or menu, else goes one screen back. Only on home does it leave the app.
 @Deprecated("Activity back handling; the page decides")
 override fun onBackPressed(){
  if(!this::web.isInitialized){finish();return}
  web.evaluateJavascript("window.__pocket&&__pocket.back?__pocket.back():false"){handled->if(handled!="true")finish()}
 }
 // The phone turned dark or light while the app is open: the page follows by itself, the window and the system's bars here.
 override fun onConfigurationChanged(now:android.content.res.Configuration){
  super.onConfigurationChanged(now)
  if(!this::web.isInitialized)return
  web.setBackgroundColor(bg)
  window.decorView.setBackgroundColor(bg)
  @Suppress("DEPRECATION") run{window.statusBarColor=bg;window.navigationBarColor=bg}
  val light=now.uiMode and android.content.res.Configuration.UI_MODE_NIGHT_MASK!=android.content.res.Configuration.UI_MODE_NIGHT_YES
  @Suppress("DEPRECATION")
  if(Build.VERSION.SDK_INT>=Build.VERSION_CODES.R){
   val both=android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
   window.insetsController?.setSystemBarsAppearance(if(light)both else 0,both)
  }else{
   val both=View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
   window.decorView.systemUiVisibility=if(light)window.decorView.systemUiVisibility or both else window.decorView.systemUiVisibility and both.inv()
  }
 }
 override fun onNewIntent(intent:Intent){
  super.onNewIntent(intent)
  setIntent(intent)
  openForKnock()
  postShared()
  signRequested()
  openRequested()
 }
 // A guestbook link (pocketweb://sign?site=<id>), a knock link (pocketweb://knock?site=<id>) or a follow link (pocketweb://follow?site=<id>) waits here until the screen asks for it with "takePost".
 // The phone side's words in the app's language (I18n).
 private val w:I18n.Words get()=I18n.words(this)
 private val BROUGHT_DONE get()=w("m.youAlreadyThankedThe")
 private val BROUGHT_NOW get()=w("m.thankYouNotedIt")
 private val GUESTBOOK_OFF get()=w("m.theirGuestbookIsTurned")
 private val BROUGHT_LATER get()=w("m.thankYouNotedIt2")
 private var signSite=""
 private var knockSite=""
 private var followSite=""
 private var openItem=""
 // A tapped notification names what it was about (knock, guest, callback, brought, post); the screen opens there.
 private fun openRequested(){
  val kind=intent?.getStringExtra("open")?:return
  intent.removeExtra("open")
  if(kind !in setOf("knock","guest","callback","brought","post","visit","follow","week","today","like","friend","sent"))return
  openItem=kind
  if(this::web.isInitialized)web.evaluateJavascript("window.__pocket&&__pocket.compose&&__pocket.compose()",null)
 }
 private fun signRequested(){
  val data=intent?.data?:return
  if(data.scheme!="pocketweb"||(data.host!="sign"&&data.host!="knock"&&data.host!="brought"&&data.host!="follow"))return
  intent.data=null
  // The site that showed this one (pocketweb://brought?by=<id>) is kept until this site is published and can say so.
  if(data.host=="brought"){
   val by=data.getQueryParameter("by")?.takeIf{Regex("[0-9a-f]{64}").matches(it)}?:return
   val prefs=getPreferences(MODE_PRIVATE)
   // Said on screen, since with the app already open nothing else changes.
   if(prefs.getString("brought_to","").orEmpty().isNotEmpty()){toastJs(BROUGHT_DONE);return}
   prefs.edit().putString("brought_by",by).apply()
   toastJs(if(servable())BROUGHT_NOW else BROUGHT_LATER)
   return
  }
  val site=data.getQueryParameter("site")?:return
  if(!Regex("[0-9a-f]{64}").matches(site))return
  // A link from another host says which one; a link can be made by anyone, so it does not change what is known already.
  Hosts.learn(File(root),site,data.getQueryParameter("host")?:Hosts.PARTY,Hosts.Word.LINK)
  // The knock link on this phone's own away page: opening the app is all there was to do.
  if(data.host=="knock"&&ownId()==site){toastJs(w("m.thatIsYourOwn"));return}
  when(data.host){"knock"->knockSite=site;"follow"->followSite=site;else->signSite=site}
  web.evaluateJavascript("window.__pocket&&__pocket.compose&&__pocket.compose()",null)
 }
 // Photos sent here with another app's Share become a new post.
 private fun postShared(){
  val shared=intent?:return
  val uris=when(shared.action){
   Intent.ACTION_SEND->listOfNotNull(if(Build.VERSION.SDK_INT>=33)shared.getParcelableExtra(Intent.EXTRA_STREAM,Uri::class.java) else @Suppress("DEPRECATION") shared.getParcelableExtra(Intent.EXTRA_STREAM))
   Intent.ACTION_SEND_MULTIPLE->(if(Build.VERSION.SDK_INT>=33)shared.getParcelableArrayListExtra(Intent.EXTRA_STREAM,Uri::class.java) else @Suppress("DEPRECATION") shared.getParcelableArrayListExtra(Intent.EXTRA_STREAM)).orEmpty()
   else->return
  }
  shared.action=Intent.ACTION_MAIN
  if(uris.isEmpty())return
  if(!File(root,"site/index.html").isFile){toastJs(w("m.buildAWebsiteFirst"),true);return}
  visualEditor.importPost(uris)
 }
 // The owner tapped a knock: open the public site even if hosting was switched off.
 private fun openForKnock(){
  if(intent?.getBooleanExtra("knock",false)!=true)return
  intent.removeExtra("knock")
  if(!servable()||getPreferences(MODE_PRIVATE).getString("visibility","public")=="link")return
  jobs.execute{
   signedNow()
   val record=publicRecord()
   runOnUiThread{if(!isDestroyed)startHost(root,null,record)}
  }
 }
 override fun onResume(){
  super.onResume()
  if(this::root.isInitialized) resumeHostingIfNeeded()
 }
 private fun markEngineOffline(){
  if(!this::web.isInitialized)return
  web.evaluateJavascript("var n=document.getElementById('engine-name');if(n)n.textContent='On this phone';",null)
 }
 private fun toastJs(message:String,error:Boolean=false){
  if(!this::web.isInitialized)return
  // Said while the app is still opening (a shared photo it cannot read), it waits for the page.
  web.evaluateJavascript("window.__pocket&&__pocket.note?(__pocket.note("+JSONObject.quote(message)+","+error+"),1):0"){said->if(said!="1"&&unsaid.size<3)unsaid.add(message to error)}
 }
 private val unsaid=ArrayList<Pair<String,Boolean>>()
 /**
  * On targetSdk 35 the framework no longer protects Views from the status,
  * navigation and IME regions automatically. Keep the composer fully above the
  * keyboard and preserve a readable header below the status bar/camera cutout.
  * The weighted WebView is the area that shrinks while typing.
  */
 private fun applyWindowInsets(frame:LinearLayout){
  if(Build.VERSION.SDK_INT>=Build.VERSION_CODES.R){
   frame.setOnApplyWindowInsetsListener{view,insets->
    val bars=insets.getInsets(
     WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout()
    )
    val ime=insets.getInsets(WindowInsets.Type.ime())
    val bottom=maxOf(bars.bottom,ime.bottom)
    if(view.paddingLeft!=bars.left||view.paddingTop!=bars.top||
       view.paddingRight!=bars.right||view.paddingBottom!=bottom){
     view.setPadding(bars.left,bars.top,bars.right,bottom)
    }
    // Hide incidental helper copy while typing, never the actual input/actions.
    status.visibility=if(insets.isVisible(WindowInsets.Type.ime()))View.GONE else View.VISIBLE
    insets
   }
   val flags=WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or
      WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
   window.decorView.windowInsetsController?.setSystemBarsAppearance(if(ink==Color.rgb(247,242,232))0 else flags,flags)
   frame.requestApplyInsets()
  }else{
   // Pre-Android-11: framework decor fitting + manifest adjustResize handle IME.
   frame.fitsSystemWindows=true
  }
 }

 private fun hideKeyboardAfterSubmit(){
  (getSystemService(INPUT_METHOD_SERVICE) as? InputMethodManager)
   ?.hideSoftInputFromWindow(web.windowToken,0)
  entry.clearFocus()
 }

 private fun invoke(action:String,input:String,done:(JSONObject)->Unit){
  if(editBusy&&action in setOf("inline","structure","patch","generate")){
   done(JSONObject().put("error",w("m.aWebsiteChangeIs")))
   return
  }
  jobs.execute{
   val r=try{synchronized(nativeLock){JSONObject(nativeCall(root,action,input))}}
    catch(e:Exception){JSONObject().put("error",e.message)}
   runOnUiThread{done(r)}
  }
 }
 private fun updateHistoryControls(result:JSONObject){
  historyCanUndo=result.optBoolean("can_undo")
  historyCanRedo=result.optBoolean("can_redo")
  applyHistoryControls()
 }
 private fun applyHistoryControls(){
  val canUndo=historyCanUndo&&!editBusy
  val canRedo=historyCanRedo&&!editBusy
  undoButton.isEnabled=canUndo;undoButton.alpha=if(canUndo)1f else 0.38f
  redoButton.isEnabled=canRedo;redoButton.alpha=if(canRedo)1f else 0.38f
 }
 private fun setBusy(busy:Boolean){
  editBusy=busy
  build.isEnabled=!busy
  applyHistoryControls()
 }
 private suspend fun nativeChecked(action:String,payload:String):JSONObject{
  val result=withContext(Dispatchers.IO){
   try{synchronized(nativeLock){JSONObject(nativeCall(root,action,payload))}}
   catch(e:Exception){JSONObject().put("error",e.message?:"Native operation failed")}
  }
  if(!result.optBoolean("ok")){
   throw IllegalStateException(result.optString("error",w("m.couldNotUpdateThe")).take(250))
  }
  return result
 }
 private fun travelHistory(direction:String){
  if(editBusy)return
  setBusy(true)
  invoke(direction,"{}"){result->
   setBusy(false)
   if(result.optBoolean("ok")){
    status.text=if(direction=="undo")w("m.undidTheLastChange")else w("m.redidTheChange")
    reloadPlan()
   }else alert(result.optString("error",w("m.historyUnavailable")).take(200))
  }
 }
 private fun reloadPlan(){
  invoke("plan","{}"){response->
   if(response.optBoolean("ok")){
    plan=response.optJSONObject("plan")
    updateHistoryControls(response)
    build.text=if(plan==null)"✦ Build" else "✦ Update"
    pushPlanToShell()
   }
  }
 }
 private fun pushPlanToShell(){
  if(!this::web.isInitialized)return
  val payload=JSONObject().put("published", localPublisher.localUrl!=null)
    .put("can_undo",historyCanUndo).put("can_redo",historyCanRedo)
  if(plan!=null)payload.put("draft", plan)
  web.evaluateJavascript("window.__pocket&&__pocket.onPlan&&__pocket.onPlan("+JSONObject.quote(payload.toString())+")",null)
 }
 private fun menu(){
  val choices=arrayOf("Discover the web","Add a website link","Personalize design","Start new","Settings","Sign current site","Public identity")
  AlertDialog.Builder(this).setTitle("PocketWeb").setItems(choices){_,i->
   when(i){
    0->invoke("discover","{}"){r->
     if(r.optBoolean("ok"))web.loadUrl("http://127.0.0.1:$shellPort/discover.html")
     else alert(r.optString("error"))
    }
    1->addBookmark()
    2->designSettings()
    3->AlertDialog.Builder(this).setTitle("Start new?").setMessage("This deletes your current pages, but keeps your signing identity.")
      .setNegativeButton("Cancel",null).setPositiveButton("Start new"){_,_->invoke("clear","{}"){r->
       if(r.optBoolean("ok")){plan=null;entry.setText("");reloadPlan()}else alert(r.optString("error"))
      }}.show()
    4->settings()
    5->invoke("publish","{}"){r->
     if(!r.optBoolean("ok")){alert(r.optString("error"));return@invoke}
     try{
      val url=beginHosting(null, publicRecord())
      alert("Serving on this phone at\n$url")
     }catch(e:Exception){alert(e.message?:"Could not start hosting")}
    }
    6->invoke("identity","{}"){r->alert(r.optString("public_key",r.optString("error")))}

   }
  }.show()
 }
 private fun publishDialog(){
  if(plan==null){alert("Build a website before sharing it.");return}
  val active=localPublisher.localUrl
  val title=if(active==null)"Put it on your own web" else "Sharing on local Wi-Fi"
  val description=if(active==null)
   "Your files remain on this phone. Start local Wi-Fi sharing to let devices on the same network visit. This is not a public internet address and is not P2P or Tor."
   else "Your phone is serving files at:\n$active\n\nVisitors on the same Wi-Fi can read your site until you stop sharing or close the app."
  AlertDialog.Builder(this).setTitle(title).setMessage(description)
   .setNegativeButton("Close",null)
   .setNeutralButton(if(active==null)"How public access works" else "Stop sharing"){_,_->
    if(active!=null){localPublisher.stop();status.text="Local sharing stopped."}
    else alert("Public access still needs a direct reachable HTTPS route, a connected peer relay, or Tor Onion Service. Cloudflare will only store signed discovery metadata; no site files are uploaded.")
   }
   .setPositiveButton(if(active==null)"Share on Wi-Fi" else "Copy link"){_,_->
    if(active!=null){
     val clip=android.content.ClipData.newPlainText("PocketWeb Wi-Fi link",active)
     (getSystemService(CLIPBOARD_SERVICE) as android.content.ClipboardManager).setPrimaryClip(clip)
     status.text="Local link copied."
    }else invoke("publish","{}"){result->
     if(!result.optBoolean("ok")){alert(result.optString("error"));return@invoke}
     try{
      val url=beginHosting(null, publicRecord())
      status.text="Sharing from your phone on Wi-Fi."
      AlertDialog.Builder(this).setTitle("Website available on your Wi-Fi")
       .setMessage("Your phone is serving the signed website at:\n$url\n\nThis is an unencrypted local-network URL. Anyone on that Wi-Fi can access it. No website content is sent to Cloudflare.")
       .setPositiveButton("Copy link"){_,_->
        (getSystemService(CLIPBOARD_SERVICE) as android.content.ClipboardManager)
         .setPrimaryClip(android.content.ClipData.newPlainText("PocketWeb Wi-Fi link",url))
       }.setNegativeButton("Done",null).show()
     }catch(e:Exception){alert(e.message?:"Could not start Wi-Fi server")}
    }
   }.show()
 }
 private fun alert(s:String){AlertDialog.Builder(this).setMessage(s).setPositiveButton(w("m.ok"),null).show()}
 private fun addBookmark(){
  val box=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;setPadding(px(18),px(8),px(18),px(4))}
  val title=EditText(this).apply{hint="Site name";setSingleLine(true)}
  val url=EditText(this).apply{
   hint="https://example.org/";setSingleLine(true)
   inputType=InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
  }
  box.addView(title);box.addView(url)
  AlertDialog.Builder(this).setTitle("Save a link").setView(box).setNegativeButton("Cancel",null)
   .setPositiveButton("Save"){_,_->
    val payload=JSONObject().put("title",title.text.toString().trim()).put("url",url.text.toString().trim())
    invoke("bookmark",payload.toString()){r->
     if(r.optBoolean("ok")){status.text="Link saved to your directory.";web.loadUrl("http://127.0.0.1:$shellPort/discover.html")}
     else alert(r.optString("error"))
    }
   }.show()
 }
 private fun designSettings(){
  if(plan==null){alert("Create your website first, then personalize the design.");return}
  val existing=plan?.optJSONObject("design")
  val box=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;setPadding(px(18),px(4),px(18),px(12))}
  fun colorInput(name:String,value:String):EditText{
   box.addView(label(name,13f))
   return EditText(this).apply{hint="#RRGGBB";setText(value);setSingleLine(true);box.addView(this)}
  }
  val background=colorInput("Background",existing?.optString("background").orEmpty())
  val foreground=colorInput("Text",existing?.optString("foreground").orEmpty())
  val accent=colorInput("Accent",existing?.optString("accent").orEmpty())
  fun selector(name:String,items:List<String>,chosen:String):Spinner{
   box.addView(label(name,13f))
   return Spinner(this).apply{
    adapter=ArrayAdapter(this@MainActivity,android.R.layout.simple_spinner_dropdown_item,items)
    setSelection(items.indexOf(chosen).coerceAtLeast(0));box.addView(this)
   }
  }
  val font=selector("Typography",listOf("serif","sans","mono"),existing?.optString("font","serif")?:"serif")
  val layout=selector("Layout",listOf("grid","stack"),existing?.optString("layout","grid")?:"grid")
  val radius=selector("Corners",listOf("sharp","soft","round"),existing?.optString("radius","soft")?:"soft")
  val spacing=selector("Spacing",listOf("compact","normal","airy"),existing?.optString("spacing","normal")?:"normal")
  AlertDialog.Builder(this).setTitle("Personalize your website").setView(ScrollView(this).apply{addView(box)})
   .setNegativeButton("Cancel",null).setPositiveButton("Apply"){_,_->
    val design=JSONObject()
    for((name,value) in listOf(
     "background" to background.text.toString().trim(),
     "foreground" to foreground.text.toString().trim(),
     "accent" to accent.text.toString().trim()
    )){if(value.isNotEmpty())design.put(name,value)}
    design.put("font",font.selectedItem.toString()).put("layout",layout.selectedItem.toString())
     .put("radius",radius.selectedItem.toString()).put("spacing",spacing.selectedItem.toString())
    invoke("patch",JSONObject().put("schema","pocketweb.patch.v1").put("design",design).toString()){r->
     if(r.optBoolean("ok")){status.text="Design updated.";reloadPlan()}else alert(r.optString("error"))
    }
   }.show()
 }
 private fun cloudModel(selected:String):CloudModel{
  val id=if(selected in CloudModels.names)selected else "cloud"
  val prefs=getPreferences(MODE_PRIVATE)
  return CloudModel(id,cloudKey(id),prefs.getString("model_"+id,"").orEmpty(),prefs.getString("ollama_url","").orEmpty())
 }
 // Read from the keystore once, then kept for as long as the app is open.
 private fun cloudKey(id:String)=cloudKeys.getOrPut(id){KeyVault.get(this,id)}
 private fun settings(){
  val prefs=getPreferences(MODE_PRIVATE)
  val panel=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;setPadding(px(18),px(10),px(18),px(12))}
  panel.addView(label("AI provider",15f))
  val ids=listOf("auto","nano","open")+CloudModels.names.keys
  // Null when this phone can run the open model, else the plain reason it cannot.
  val openWhyNot=LocalModelHost.unsupported(this)
  val choices=listOf(w("m.set.auto"),w("m.set.nano"),w("m.set.open","name" to if(openWhyNot==null)LocalModel.NAME else w("m.set.notAvailable")))+CloudModels.names.map{if(it.key=="ollama")w("m.set.ollama") else w("m.set.withKey","name" to it.value)}
  val dropdown=Spinner(this).apply{
   adapter=object:ArrayAdapter<String>(this@MainActivity,android.R.layout.simple_spinner_dropdown_item,choices){
    override fun areAllItemsEnabled()=openWhyNot==null
    override fun isEnabled(position:Int)=openWhyNot==null||ids[position]!="open"
    override fun getDropDownView(position:Int,convertView:View?,parent:android.view.ViewGroup):View{
     val row=super.getDropDownView(position,convertView,parent)
     row.alpha=if(openWhyNot==null||ids[position]!="open")1f else 0.4f
     return row
    }
   }
   setSelection(ids.indexOf(provider).coerceAtLeast(0))
  }
  panel.addView(dropdown)
  if(openWhyNot!=null)panel.addView(label(w("m.set.openWhyNot","name" to LocalModel.NAME,"size" to LocalModel.SIZE,"why" to openWhyNot),13f))
  val keyLabel=label("",13f)
  val key=EditText(this).apply{
   setSingleLine(true)
   inputType=InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
  }
  val urlLabel=label(w("m.ollamaAddress"),13f)
  val url=EditText(this).apply{
   hint="http://192.168.1.20:11434";setSingleLine(true)
   inputType=InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
   setText(prefs.getString("ollama_url",""))
  }
  val modelLabel=label("",13f)
  val model=EditText(this).apply{setSingleLine(true)}
  for(view in listOf(keyLabel,key,urlLabel,url,modelLabel,model))panel.addView(view)
  // The open model's download lives in the same place as a cloud model's key.
  val openAbout=label(w("m.set.openAbout","name" to LocalModel.NAME,"size" to LocalModel.SIZE),13f)
  val openStatus=label("",13f)
  val openBar=ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal).apply{max=100}
  val openWifi=CheckBox(this).apply{
   text=w("m.downloadOnWiFi");setTextColor(ink);isChecked=prefs.getBoolean("open_wifi_only",true)
   setOnCheckedChangeListener{_,on->prefs.edit().putBoolean("open_wifi_only",on).apply()}
  }
  val openGet=btn(w("m.download")){if(LocalModelHost.busy)LocalModelHost.pause() else LocalModelHost.download(this,openWifi.isChecked)}
  val openDelete=btn(w("m.deleteTheModel")){
   AlertDialog.Builder(this).setMessage(w("m.deleteTheDownloadedModel"))
    .setNegativeButton(w("m.keep"),null).setPositiveButton(w("m.delete")){_,_->LocalModelHost.delete(this)}.show()
  }
  val openViews=listOf(openAbout,openStatus,openBar,openWifi,openGet,openDelete)
  for(view in openViews)panel.addView(view)
  fun showOpen(){
   val chosen=ids[dropdown.selectedItemPosition]=="open"
   for(view in openViews)view.visibility=if(chosen)View.VISIBLE else View.GONE
   if(!chosen)return
   val ready=LocalModelHost.ready(this)
   val busy=LocalModelHost.busy
   val percent=LocalModelHost.percent(this)
   openStatus.text=LocalModelHost.note.ifBlank{when{
    ready->w("m.downloadedAndReady")
    busy->w("m.set.downloading","percent" to percent,"size" to LocalModel.SIZE)
    percent>0->w("m.set.paused","percent" to percent)
    else->w("m.notDownloadedYetUntil")
   }}
   openBar.progress=percent
   openBar.visibility=if(busy||(!ready&&percent>0))View.VISIBLE else View.GONE
   openWifi.visibility=if(ready)View.GONE else View.VISIBLE
   openGet.text=if(busy)w("m.set.pause") else if(percent>0)w("m.set.carryOn") else w("m.set.downloadSize","size" to LocalModel.SIZE)
   openGet.visibility=if(ready)View.GONE else View.VISIBLE
   openDelete.visibility=if(ready||(!busy&&LocalModelHost.started(this)))View.VISIBLE else View.GONE
  }
  val keys=CloudModels.names.keys.associateWith{cloudKey(it)}.toMutableMap()
  val models=CloudModels.names.keys.associateWith{prefs.getString("model_"+it,"").orEmpty()}.toMutableMap()
  var shown:String?=null
  fun keep(){shown?.let{keys[it]=key.text.toString().trim();models[it]=model.text.toString().trim()}}
  fun show(position:Int){
   keep()
   val id=ids[position].takeIf{it in CloudModels.names}?:"cloud"
   shown=id
   val name=CloudModels.names.getValue(id)
   keyLabel.text=name+" API key (kept in this phone's keystore)"+(CloudModels.keyPages[id]?.let{". Get one at "+it}?:"");key.hint=name+" API key";key.setText(keys[id].orEmpty())
   modelLabel.text=name+" model";model.hint=CloudModels.defaults.getValue(id);model.setText(models[id].orEmpty())
   val cloud=if(ids[position]=="nano"||ids[position]=="open")View.GONE else View.VISIBLE
   val needsKey=if(id=="ollama")View.GONE else cloud
   val needsUrl=if(id=="ollama")cloud else View.GONE
   keyLabel.visibility=needsKey;key.visibility=needsKey
   urlLabel.visibility=needsUrl;url.visibility=needsUrl
   modelLabel.visibility=cloud;model.visibility=cloud
   showOpen()
  }
  show(dropdown.selectedItemPosition)
  dropdown.onItemSelectedListener=object:AdapterView.OnItemSelectedListener{
   override fun onItemSelected(parent:AdapterView<*>?,view:View?,position:Int,id:Long){show(position)}
   override fun onNothingSelected(parent:AdapterView<*>?){}
  }
  val info=label(w("m.nanoDownloadsAreOptional"),13f)
  panel.addView(info)
  panel.addView(btn(w("m.installGeminiNano")){downloadNano(info)})
  panel.addView(label(w("m.visitors"),15f).apply{setPadding(0,px(18),0,0)})
  // On unless the owner switched it off: the file says "do not tell me".
  val tell=File(root,"quiet-visits")
  panel.addView(CheckBox(this).apply{
   text=w("m.tellMeWhenSomeone");setTextColor(ink);isChecked=!tell.isFile
   setOnCheckedChangeListener{_,on->if(on)tell.delete() else tell.writeText("1")}
  })
  panel.addView(label(w("m.aQuietNoticeWhen"),13f))
  panel.addView(label(w("m.moveOrRecoverThis"),15f).apply{setPadding(0,px(18),0,0)})
  panel.addView(label(w("m.yourAddressBelongsTo"),13f))
  panel.addView(btn(w("m.showRecoveryPhrase")){showRecoveryPhrase()})
  panel.addView(btn(w("m.saveABackupFile")){
   try{@Suppress("DEPRECATION") startActivityForResult(Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/zip").putExtra(Intent.EXTRA_TITLE,"pocketweb-backup.zip"),231)}catch(_:Exception){alert(w("m.noPlaceToSave"))}
  })
  panel.addView(btn(w("m.restoreFromRecoveryPhrase")){askRecoveryPhrase()})
  panel.addView(btn(w("m.restoreFromABackup")){
   try{@Suppress("DEPRECATION") startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"),232)}catch(_:Exception){alert(w("m.noFilePickerWas"))}
  })
  AlertDialog.Builder(this).setTitle(w("m.settings")).setView(ScrollView(this).apply{addView(panel)})
   .setPositiveButton(w("m.save")){_,_->
    keep()
    provider=ids[dropdown.selectedItemPosition]
    cloudKeys.clear();cloudKeys.putAll(keys)
    if(keys.map{KeyVault.set(this,it.key,it.value)}.any{!it})toastJs(w("m.aKeyCouldNot"),true)
    val edit=prefs.edit().putString("provider",provider).putString("ollama_url",url.text.toString().trim())
    for((id,name) in models)edit.putString("model_"+id,name)
    edit.apply()
    // A build may be waiting for a model to be set up.
    web.evaluateJavascript("window.__pocket&&__pocket.models&&__pocket.models()",null)
   }.setNegativeButton(w("m.close"),null).setOnDismissListener{openRefresh=null}.show()
  openRefresh={showOpen()}
 }
 private fun showRecoveryPhrase(){
  jobs.execute{
   val words=nativeJson("identity-words","{}").optString("words")
   runOnUiThread{
    if(words.isBlank()){alert(w("m.theRecoveryPhraseCould"));return@runOnUiThread}
    val text=label(words,18f).apply{setPadding(px(22),px(12),px(22),0);setTextIsSelectable(true);setLineSpacing(0f,1.35f)}
    // Seeing the words is not writing them down: only the owner's "I have written them down" makes the dashboard say so.
    AlertDialog.Builder(this).setTitle(w("m.recoveryPhrase")).setView(text)
     .setMessage(w("m.writeTheseWordsDown"))
     .setPositiveButton(w("m.iHaveWrittenThem")){_,_->
      getPreferences(MODE_PRIVATE).edit().putLong("backup_words",System.currentTimeMillis()/1000).apply()
      web.evaluateJavascript("window.__pocket&&__pocket.refreshHost&&__pocket.refreshHost()",null)
     }
     .setNegativeButton(w("m.notYet"),null).show()
   }
  }
 }
 private fun askRecoveryPhrase(){
  val words=EditText(this).apply{
   hint="24 words";minLines=4
   inputType=InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
  }
  AlertDialog.Builder(this).setTitle(w("m.restoreFromRecoveryPhrase")).setView(words)
   .setMessage(w("m.thisPhoneTakesOver"))
   .setNegativeButton(w("m.cancel"),null)
   .setPositiveButton(w("m.restore")){_,_->
    stopHosting()
    jobs.execute{
     val before=ownId()
     val result=nativeJson("identity-restore",JSONObject().put("words",words.text.toString()).toString())
     // Another site than the one this phone had: where that one was hosted says nothing about this one.
     if(!result.has("error")&&ownId()!=before)File(root,"host.json").delete()
     if(!result.has("error"))syncName()
     runOnUiThread{if(result.has("error"))alert(result.optString("error")) else recreate()}
    }
   }.show()
 }
 // Left out of a backup: they belong to this phone, not to the site.
 private val backupSkip=setOf("host-status.json","host-resume.json","stats.json","push-token","identity.key.previous","views.json","views.lock","following-cache.json","notices.json","hosts.lock",DirectoryLink.ARRIVING)
 private fun saveBackup(uri:Uri){
  jobs.execute{
   val base=File(root)
   val error=try{
    synchronized(nativeLock){
     (contentResolver.openOutputStream(uri)?:throw IllegalStateException(w("m.backup.noWrite"))).use{out->
      java.util.zip.ZipOutputStream(out.buffered()).use{zip->
       for(file in base.walkTopDown().filter{it.isFile&&it.name !in backupSkip&&it.parentFile?.name!="following-img"}){
        zip.putNextEntry(java.util.zip.ZipEntry(file.relativeTo(base).path))
        file.inputStream().use{it.copyTo(zip)}
        zip.closeEntry()
       }
      }
     }
    }
    null
   }catch(e:Exception){e.message?:"unknown error"}
   if(error==null)getPreferences(MODE_PRIVATE).edit().putLong("backup_file",System.currentTimeMillis()/1000).apply()
   // Where it went, by the name the file picker gave it, and that one copy on the phone is lost with the phone.
   val where=try{contentResolver.query(uri,arrayOf(android.provider.OpenableColumns.DISPLAY_NAME),null,null,null)?.use{c->if(c.moveToFirst())c.getString(0) else null}}catch(_:Exception){null}?:"pocketweb-backup.zip"
   runOnUiThread{toastJs(if(error==null)w("m.backup.saved","file" to where) else w("m.backup.failed","error" to error),error!=null)}
  }
 }
 private fun restoreBackup(uri:Uri){
  stopHosting()
  jobs.execute{
   val base=File(root)
   val fresh=File(base.parentFile,"pocketweb.restore")
   val before=File(base.parentFile,"pocketweb.before")
   val error=try{
    fresh.deleteRecursively();fresh.mkdirs()
    var total=0L
    (contentResolver.openInputStream(uri)?:throw IllegalStateException(w("m.backup.noRead"))).use{input->
     java.util.zip.ZipInputStream(input.buffered()).use{zip->
      while(true){
       val entry=zip.nextEntry?:break
       val target=File(fresh,entry.name)
       if(!target.canonicalPath.startsWith(fresh.canonicalPath+File.separator))throw IllegalStateException(w("m.backup.notOne"))
       if(entry.isDirectory){target.mkdirs();continue}
       target.parentFile?.mkdirs()
       target.outputStream().use{total+=zip.copyTo(it)}
       if(total>2_000_000_000L)throw IllegalStateException(w("m.backup.tooLarge"))
      }
     }
    }
    if(File(fresh,"identity.key").length()!=32L)throw IllegalStateException(w("m.backup.notOne"))
    synchronized(nativeLock){
     before.deleteRecursively()
     if(!base.renameTo(before))throw IllegalStateException(w("m.backup.notReplaced"))
     if(!fresh.renameTo(base)){before.renameTo(base);throw IllegalStateException(w("m.backup.notReplaced"))}
    }
    File(before,"push-token").takeIf{it.isFile}?.copyTo(File(base,"push-token"),true)
    before.deleteRecursively()
    null
   }catch(e:Exception){fresh.deleteRecursively();e.message?:"unknown error"}
   if(error==null)syncName()
   runOnUiThread{if(error!=null)alert(w("m.backup.restoreFailed","error" to error)) else recreate()}
  }
 }
 private fun downloadNano(info:TextView){
  val work=scope.launch{
   val model=Generation.getClient()
   try{
    info.text=w("m.checkingAndroidAicore")
    when(withTimeout(12000){model.checkStatus()}){
     FeatureStatus.AVAILABLE->info.text=w("m.nanoIsReady")
     FeatureStatus.DOWNLOADABLE->{
      info.text=w("m.downloadRequestedWaitingFor")
      withTimeout(90000){model.download().collect{event->
       when(event){
        is DownloadStatus.DownloadStarted->info.text="AICore download started: "+(event.bytesToDownload/1048576)+" MB"
        is DownloadStatus.DownloadProgress->info.text=w("m.nano.downloaded","mb" to event.totalBytesDownloaded/1048576)
        DownloadStatus.DownloadCompleted->info.text=w("m.modelInstalled")
        is DownloadStatus.DownloadFailed->throw IllegalStateException(event.e.message)
       }
      }}
     }
     FeatureStatus.DOWNLOADING->info.text="AICore is already downloading. Progress unavailable from Android."
     else->info.text=w("m.nanoIsNotSupported")
    }
   }catch(e:Exception){info.text=w("m.nano.status","status" to (e.message?:w("m.nano.unavailable")))}
   finally{model.close()}
  }
  AlertDialog.Builder(this).setMessage("AICore manages its own download. You can close Settings; model installation may continue.")
   .setPositiveButton(w("m.ok"),null).setNeutralButton(w("m.cancelDownloadRequest")){_,_->work.cancel()}.show()
 }
 /** Report validated staged previews without saving the website. */
 private fun reportGeneration(id:String,phase:Int,message:String,preview:JSONObject?=null,previewSlug:String?=null){
  if(isDestroyed)return
  val payload=JSONObject().put("id",id).put("phase",phase).put("message",message)
   if(preview!=null)payload.put("preview",preview)
   if(previewSlug!=null)payload.put("pageSlug",previewSlug)
  web.evaluateJavascript("window.__pocket&&__pocket.onProgress&&__pocket.onProgress("+JSONObject.quote(payload.toString())+")",null)
 }
 private fun generate(shellId:String,raw:String,fresh:Boolean,replaceExisting:Boolean,activePage:String,rewriteField:String,selectedSection:Int,interview:JSONObject?=null,polish:Boolean=false,brief:JSONArray?=null,preset:JSONObject?=null,editorContext:JSONObject=JSONObject(),sourcePage:String="",sourcePhotos:JSONArray?=null,template:JSONObject?=null,fill:Boolean=false,siteName:String=""){
  val request=raw.trim()
  if(request.isEmpty()){
   resolveJs(shellId,JSONObject().put("error",w("m.describeWhatToBuild")))
   return
  }
  if(request.length>1600){
   resolveJs(shellId,JSONObject().put("error",w("m.thisRequestIsToo")))
   return
  }
  if(editBusy){
   resolveJs(shellId,JSONObject().put("error",w("m.stillFinishingThePrevious")))
   return
  }
  interviewQuestionJob?.cancel()
  hideKeyboardAfterSubmit()
  setBusy(true)
  activeGenerationId=shellId
  val selectedProvider=provider
  val remote=cloudModel(selectedProvider)
  // Enter the try/finally before yielding, including model initialization.
  generation=scope.launch(start=CoroutineStart.UNDISPATCHED){
   var before:JSONObject?=null
   var snapshotKnown=false
   var cancelled=false
   val problems=mutableListOf<String>()
   val omissions=mutableListOf<String>()
   var warning:String?=null
   var alreadyApplied=false
   var usedPreset=false
   var openedPage:String?=null
   var assistantReply:String?=null
   var contentHandoff:JSONObject?=null
   var noModel=false
   try{
    withTimeout(240_000L){
     reportGeneration(shellId,0,w("m.readingYourSavedSite"))
     val initial=nativeChecked("plan","{}")
     before=initial.optJSONObject("plan")
     snapshotKnown=true
     if(fresh&&before!=null&&!replaceExisting)
      throw IllegalStateException(w("m.aSiteAlreadyExists"))
     val current=if(fresh)null else before
     val articlePhotos=if(interview!=null&&current!=null)AgentContext.selectedPhotos(current,sourcePhotos) else emptyList()
     val rewriteLimit=if(rewriteField.isBlank())0 else when{
      rewriteField=="site:title"->90
      rewriteField=="site:tagline"->240
      rewriteField.matches(Regex("[a-z0-9-]+:heading"))->110
      rewriteField.matches(Regex("[a-z0-9-]+:intro"))->480
      rewriteField.matches(Regex("[a-z0-9-]+:section:(?:[0-9]|1[01]):text"))->950
      rewriteField.matches(Regex("[a-z0-9-]+:section:(?:[0-9]|1[01]):title"))->100
      else->throw IllegalStateException(w("m.selectATextBlock"))
     }
     val rewriteText=if(rewriteLimit>0){
      lookup(current?:throw IllegalStateException(w("m.createASiteBefore")),rewriteField)
       ?.takeIf{it.isNotBlank()}?:throw IllegalStateException(w("m.thisTextBlockIs"))
     }else null
     suspend fun saveInterview(draft:JSONObject){
      currentCoroutineContext().ensureActive()
      val preview=nativeChecked("content_preview",draft.toString())
       reportGeneration(shellId,2,w("m.articleReady"),preview.getJSONObject("plan"),preview.getString("pageSlug"))
       currentCoroutineContext().ensureActive()
       reportGeneration(shellId,3,w("m.savingTheNewEntry"))
      val result=nativeChecked("content_create",draft.toString())
      openedPage=result.getString("pageSlug")
     }
     if(interview!=null&&current==null)throw IllegalStateException(w("m.createAWebsiteBefore"))
     if(interview!=null&&!polish){
      usedPreset=true
      val draft=JSONObject(interview.toString())
      if(articlePhotos.isNotEmpty())draft.put("source_images",JSONArray(articlePhotos))
      saveInterview(draft);return@withTimeout
     }
     val direct=if(current!=null&&rewriteText==null&&interview==null&&!fill){
      DirectEdits.plan(request,current,activePage,selectedSection)
     }else null
     if(direct!=null){
      usedPreset=true
      reportGeneration(shellId,1,w("m.preparingYourChange"))
      currentCoroutineContext().ensureActive()
      val preview=nativeChecked("tools_preview",direct.toString())
       val candidate=preview.getJSONObject("plan")
       reportGeneration(shellId,2,w("m.previewingChanges"),candidate,EditAgent.previewPage(direct.optJSONObject(0),current!!,candidate,activePage))
       currentCoroutineContext().ensureActive()
       reportGeneration(shellId,3,w("m.savingYourChange"))
       val applied=nativeChecked("tools_commit",direct.toString())
      alreadyApplied=!applied.optBoolean("changed")
      return@withTimeout
     }
     val namedPage=if(current!=null&&rewriteText==null&&interview==null&&!fill)AiEditPlanner.simplePageName(request) else null
     // One place to reach the models, the engine and the screen, for the code that writes sites (SiteAgent.kt).
     var asks:(suspend (String,Boolean,Long)->String)={_,_,_->error("No model")}
     var looks:(suspend (String)->String)={error("No model")}
     var sees=false
     val phone=object:AgentPhone{
      override val engine get()=lastEngine
      override val language get()=I18n.words(this@MainActivity).lang
      override val vision get()=sees
      override val small get()=lastEngine=="nano"||lastEngine=="open"
      override suspend fun native(action:String,payload:String)=nativeChecked(action,payload)
      override suspend fun ask(instruction:String,prose:Boolean,timeoutMs:Long)=asks(instruction,prose,timeoutMs)
      override suspend fun observePhoto(path:String)=looks(path)
      override fun report(phase:Int,message:String,preview:JSONObject?,page:String?)=reportGeneration(shellId,phase,message,preview,page)
      override fun w(key:String,vararg vars:Pair<String,Any>)=this@MainActivity.w(key,*vars)
      override fun log(message:String,e:Throwable){android.util.Log.w("PocketWeb",message,e)}
     }
     val edit=current?.let{SiteEdit(phone,request,it,activePage,selectedSection,editorContext)}
     if(namedPage!=null){edit!!.addPage(namedPage);openedPage=edit.openedPage}
     suspend fun commitDefaultPage(){edit!!.commitDefaultPage();usedPreset=true}
     if(template==null&&selectedProvider in CloudModels.names&&!remote.ready){
       if(interview!=null)throw IllegalStateException(w("m.gen.noWriter"))
      if(namedPage!=null){commitDefaultPage();return@withTimeout}
      throw IllegalStateException(remote.missing)
     }
     val openReady=LocalModelHost.ready(this@MainActivity)
     val model=if(template!=null||runningOnEmulator()||selectedProvider in CloudModels.names||(selectedProvider=="open"&&openReady))null else try{
      withTimeoutOrNull(12_000L){withContext(Dispatchers.IO){Generation.getClient()}}
     }catch(cancel:CancellationException){throw cancel}
      catch(e:Exception){android.util.Log.w("PocketWeb","AI client unavailable",e);null}
     try{
      val nano=if(model==null)false else try{
       withTimeoutOrNull(12_000L){withContext(Dispatchers.IO){model.checkStatus()==FeatureStatus.AVAILABLE}}==true
      }catch(cancel:CancellationException){throw cancel}
       catch(e:Exception){android.util.Log.w("PocketWeb","AI status unavailable",e);false}
      nanoReady=nano
      if(template==null&&selectedProvider=="nano"&&!nano){
       if(interview!=null)throw IllegalStateException(w("m.gen.noWriter"))
       if(namedPage!=null){commitDefaultPage();return@withTimeout}
       throw IllegalStateException(w("m.geminiNanoIsNot"))
      }
      val writer=LocalModel.choose(selectedProvider,nano,openReady,remote.ready)
      val open=writer=="open"
      // A template plan from the first-site interview skips the model entirely.
      if(template!=null||writer=="template"){
       if(interview!=null)throw IllegalStateException(w("m.gen.noWriter"))
       if(namedPage!=null){commitDefaultPage();return@withTimeout}
       lastEngine="phone"
       markEngineOffline()
       // Appending the instruction itself to an unrelated page is not an edit.
       if(current!=null||rewriteText!=null)
        {noModel=true;throw IllegalStateException(w("m.noHelper"))}
       if(template==null)warning=w("m.geminiNanoIsUnavailable")
       reportGeneration(shellId,1,w("m.preparingABasicOffline"))
       val output=template?:offlinePlan(request,preset,before,siteName)
       currentCoroutineContext().ensureActive()
       reportGeneration(shellId,3,w("m.validatingAndSavingLocally"),output,"home")
       nativeChecked("save",output.toString())
       rememberStarter(output)
      }else{
       lastEngine=if(nano)"nano" else if(open)"open" else remote.provider
       if(open){
        reportGeneration(shellId,0,w("m.startingTheModelOn"))
        try{LocalModelHost.load(this@MainActivity)}
        catch(cancel:CancellationException){throw cancel}
        catch(e:Exception){
         android.util.Log.w("PocketWeb","Open model did not load",e)
         throw IllegalStateException(w("m.theModelOnThis"))
        }
       }
       suspend fun ask(instruction:String,prose:Boolean=false,timeoutMs:Long=85_000L):String{
        return withTimeoutOrNull(timeoutMs){
         withContext(Dispatchers.IO){
          if(nano)model!!.generateContent(PocketWebContext.nano(instruction)).candidates.firstOrNull()?.text
           ?.takeIf{it.isNotBlank()}?:throw IllegalStateException(w("m.geminiNanoReturnedNo"))
          else if(open)LocalModelHost.generate(this@MainActivity,PocketWebContext.nano(instruction))
          else cloud(remote,instruction,prose,timeoutMs)
         }
        }?:throw IllegalStateException(w("m.theAiDidNot"))
       }
       suspend fun observePhoto(path:String):String{
        if(!nano)throw IllegalStateException(w("m.iCanOnlyInspect"))
        return withTimeoutOrNull(60_000L){
         withContext(Dispatchers.IO){
          val base=File(root,"site").canonicalFile
          val file=File(base,path).canonicalFile
          require(file.parentFile==File(base,"media").canonicalFile&&file.isFile){w("m.theSelectedPhotoIs")}
          val bounds=BitmapFactory.Options().apply{inJustDecodeBounds=true}
          BitmapFactory.decodeFile(file.path,bounds)
          require(bounds.outWidth>0&&bounds.outHeight>0){w("m.thePhotoCouldNot")}
          var sample=1
          while(maxOf(bounds.outWidth,bounds.outHeight)/sample>1024)sample*=2
          val bitmap=BitmapFactory.decodeFile(file.path,BitmapFactory.Options().apply{inSampleSize=sample})
           ?:throw IllegalStateException(w("m.theSelectedPhotoCould"))
          try{
           val prompt=PocketWebContext.nano("Describe the supplied photograph for its owner. Describe visible objects, composition, colors, style and readable text only. Do not infer identity, creator, history, location or facts that are not visible. Say what is uncertain. Return a short factual description.")
           model!!.generateContent(generateContentRequest(ImagePart(bitmap),TextPart(prompt)){
            maxOutputTokens=300
           }).candidates.firstOrNull()?.text?.trim()?.takeIf{it.isNotBlank()}?.take(1600)
            ?:throw IllegalStateException(w("m.theImageModelReturned"))
          }finally{bitmap.recycle()}
         }
        }?:throw IllegalStateException(w("m.photoUnderstandingTimedOut"))
       }
       asks={instruction,prose,timeoutMs->ask(instruction,prose,timeoutMs)}
       looks={observePhoto(it)}
       sees=nano
       if(interview!=null){
         val conversation=brief?:JSONArray().apply{
          put(JSONObject().put("question","Title").put("answer",interview.optString("title")))
          put(JSONObject().put("question","Topic").put("answer",interview.optString("intro")))
          val slots=interview.optJSONArray("sections")?:JSONArray()
          for(i in 0 until slots.length()){
           val slot=slots.getJSONObject(i)
           put(JSONObject().put("question",slot.optString("title")).put("answer",slot.optString("text")))
          }
         }
         val evidence=JSONArray()
         for((index,photo) in articlePhotos.withIndex()){
          reportGeneration(shellId,1,w("m.gen.sourcePhoto","i" to index+1,"n" to articlePhotos.size))
          val description=try{observePhoto(photo)}
          catch(cancel:CancellationException){throw cancel}
          catch(e:Exception){throw IllegalStateException(w("m.gen.photoFailed","why" to (e.message?:w("m.gen.noImageInput"))))}
          evidence.put(description)
         }
         val instruction=ContentWriter.prompt(interview,conversation,current!!,AgentContext.pageBrief(current!!,sourcePage),evidence)
         reportGeneration(shellId,1,w("m.writingYourArticle"))
         val output=ask(instruction,true)
         val article=try{ContentWriter.article(output,interview,conversation)}
         catch(first:IllegalArgumentException){
          reportGeneration(shellId,1,w("m.writingAMoreConcise"))
          try{ContentWriter.article(ask(instruction+"\nThe previous draft was not usable: "+(first.message?:"incomplete article")+". Write a complete, concise article of about 100–140 words with a title and two to four paragraphs. Plain text, not JSON.",true),interview,conversation)}
          catch(second:IllegalArgumentException){throw IllegalStateException(w("m.gen.articleFailed","why" to (second.message?:first.message).orEmpty()))}
         }
         if(articlePhotos.isNotEmpty())article.put("source_images",JSONArray(articlePhotos))
         saveInterview(article)
        }else if(current==null){
        phone.report(1,w("m.preparingYourWebsiteTemplate"))
        val created=SiteCreation(phone,request,siteName.isNotEmpty()).run(starterPlan(request,preset,before,siteName).getJSONObject("plan"),dress=preset==null||listOf("layout","theme","world").all{preset.optString(it).isEmpty()})
        rememberStarter(created.plan)
        warning=created.warning
        alreadyApplied=created.unchanged
       }else if(rewriteText!=null){
        reportGeneration(shellId,1,w("m.rewritingOnlyTheSelected"))
        val value=askValidated(phone,AiEditPlanner.rewritePrompt(rewriteText,request,rewriteLimit),"Rewriting block",1){AiEditPlanner.rewriteValue(it,rewriteLimit)}
        if(value==rewriteText)throw IllegalStateException(w("m.theAiReturnedThe"))
        currentCoroutineContext().ensureActive()
        val rewrite=JSONArray().put(ToolEditPlanner.setText(rewriteField,value))
        val candidate=nativeChecked("tools_preview",rewrite.toString()).getJSONObject("plan")
        reportGeneration(shellId,2,w("m.previewingTheRewrittenText"),candidate,EditAgent.previewPage(rewrite.getJSONObject(0),current!!,candidate,activePage))
        currentCoroutineContext().ensureActive()
        reportGeneration(shellId,3,w("m.savingTheSelectedText"))
        val result=nativeChecked("tools_commit",rewrite.toString())
        if(!result.optBoolean("changed"))throw IllegalStateException(w("m.theTextDidNot"))
       }else{
        try{if(fill)edit!!.fill() else edit!!.run(namedPage)}
        finally{
         warning=edit!!.warning;alreadyApplied=edit.alreadyApplied
         assistantReply=edit.assistantReply;contentHandoff=edit.contentHandoff
         openedPage=edit.openedPage?:openedPage
        }
       }
      }
     }finally{
      withContext(NonCancellable+Dispatchers.IO){
       try{model?.close()}catch(e:Exception){android.util.Log.w("PocketWeb","AI client close failed",e)}
      }
     }
    }
   }catch(timeout:TimeoutCancellationException){
    problems.add(w("m.generationTimedOutTry"))
   }catch(cancel:CancellationException){
    cancelled=true
   }catch(e:Exception){
    // What was said to the model is not for the person to read.
    problems.add(if(e is Unclear||e is IllegalArgumentException)w("m.changeUnclear") else e.message?.take(1000)?:w("m.generationFailed"))
    android.util.Log.w("PocketWeb","Website generation failed",e)
   }finally{
    // A native write may finish just before cancellation. Read the actual saved
    // state, even in a cancelled coroutine, and resolve this request exactly once.
    try{
     withContext(NonCancellable){
      // Reading the current plan after a failure is recovery, not a successful save.
      if(problems.isEmpty()&&!cancelled&&assistantReply==null&&contentHandoff==null)reportGeneration(shellId,4,w("m.readingTheSavedResult"))
      val result=withContext(Dispatchers.IO){nativeJson("plan","{}")}
      if(!result.optBoolean("ok"))throw IllegalStateException(result.optString("error",w("m.couldNotReadThe")))
      val saved=result.optJSONObject("plan")
      plan=saved
       if(saved!=null&&problems.isEmpty()&&!cancelled&&assistantReply==null&&contentHandoff==null)reportGeneration(shellId,4,w("m.savedPreview"),saved,openedPage?:activePage)
       val changed=snapshotKnown&&before?.toString()!=saved?.toString()
      val out=JSONObject().put("engine",if(usedPreset)"local" else lastEngine).put("changed",changed)
       .put("can_undo",result.optBoolean("can_undo")).put("can_redo",result.optBoolean("can_redo"))
      if(saved!=null)out.put("plan",saved)
      if(changed&&openedPage!=null)out.put("pageSlug",openedPage)
      out.put("bytes",File(root,"site/index.html").takeIf{it.isFile}?.length()?:0L)
      val notices=(listOfNotNull(warning)+problems+omissions).joinToString("\n").take(2400)
      when{
       cancelled->{
        out.put("cancelled",true)
        out.put("warning",if(changed)w("m.cancelledChangesWereSaved") else w("m.cancelled"))
       }
       !changed&&problems.isEmpty()&&assistantReply!=null->out.put("ok",true).put("assistantReply",assistantReply)
       !changed&&problems.isEmpty()&&contentHandoff!=null->out.put("ok",true).put("contentHandoff",contentHandoff)
       (changed||alreadyApplied)&&saved!=null->{
        out.put("ok",true)
        if(alreadyApplied)out.put("message",w("m.alreadyApplied"))
        if(notices.isNotBlank())out.put("warning",notices)
       }
       else->{out.put("error",notices.ifBlank{w("m.nothingChangedTryA")});if(noModel)out.put("no_model",true)}
      }
      updateHistoryControls(result)
      resolveJs(shellId,out)
     }
    }catch(e:Exception){
     android.util.Log.e("PocketWeb","Could not reload the saved result",e)
     resolveJs(shellId,JSONObject().put("error",e.message?:w("m.couldNotReloadThe")))
    }finally{
     activeGenerationId=null
     generation=null
     setBusy(false)
    }
   }
  }
 }
 private fun rememberStarter(draft:JSONObject){
  getPreferences(MODE_PRIVATE).edit()
   .putString("last_starter_layout",draft.optJSONObject("design")?.optString("layout").orEmpty())
   .putString("last_starter_theme",draft.optString("theme")).apply()
 }
 private fun starterPlan(prompt:String,preset:JSONObject?=null,previous:JSONObject?=null,name:String=""):JSONObject{
  val prefs=getPreferences(MODE_PRIVATE)
  val lastLayout=previous?.optJSONObject("design")?.optString("layout").orEmpty().ifBlank{prefs.getString("last_starter_layout","").orEmpty()}
  val lastTheme=previous?.optString("theme").orEmpty().ifBlank{prefs.getString("last_starter_theme","").orEmpty()}
  val options=JSONObject(preset?.toString()?:"{}")
   .put("prompt",prompt).put("title",name.ifEmpty{SiteCreationWriter.titleFrom(prompt,w("m.myPocketweb"))}).put("seed",kotlin.random.Random.nextInt(0,1000000000))
   .put("previous_layout",lastLayout).put("previous_theme",lastTheme)
  val starter=nativeJson("starter",options.toString())
  if(!starter.optBoolean("ok"))throw IllegalStateException(starter.optString("error",w("m.couldNotPrepareSite")))
  return starter
 }
 private fun offlinePlan(prompt:String,preset:JSONObject?=null,previous:JSONObject?=null,name:String=""):JSONObject=starterPlan(prompt,preset,previous,name).getJSONObject("plan")
 // A short conversational question is optional; the checklist remains usable offline.
 private fun interviewQuestion(id:String,params:JSONObject){
  val fallback=params.optString("next").take(220)
  val brief=params.optJSONArray("brief")?:JSONArray()
  if(editBusy||fallback.isBlank()||brief.toString().length>12_000){
   resolveJs(id,JSONObject().put("question",fallback));return
  }
  interviewQuestionJob?.cancel()
  val selectedProvider=provider
  val remote=cloudModel(selectedProvider)
  interviewQuestionJob=scope.launch{
   var question=fallback
   try{
    question=withTimeoutOrNull(22_000L){
     withContext(Dispatchers.IO){
      val instruction=ContentWriter.questionPrompt(params.optString("type").take(40),fallback,brief)
      val openReady=LocalModelHost.ready(this@MainActivity)
      val model=if(runningOnEmulator()||selectedProvider in CloudModels.names||(selectedProvider=="open"&&openReady))null else try{Generation.getClient()}catch(cancel:CancellationException){throw cancel}catch(_:Exception){null}
      try{
       val nano=model!=null&&model.checkStatus()==FeatureStatus.AVAILABLE
       val raw=when(LocalModel.choose(selectedProvider,nano,openReady,remote.ready)){
        "nano"->model!!.generateContent(PocketWebContext.nano(instruction)).candidates.firstOrNull()?.text.orEmpty()
        "open"->LocalModelHost.generate(this@MainActivity,PocketWebContext.nano(instruction))
        "cloud"->cloud(remote,instruction,true)
        else->""
       }
       ContentWriter.question(raw,fallback)
      }finally{try{model?.close()}catch(_:Exception){}}
     }
    }?:fallback
   }catch(cancel:CancellationException){throw cancel}
   catch(e:Exception){android.util.Log.d("PocketWeb","Using local interview question",e)}
   finally{resolveJs(id,JSONObject().put("question",question))}
  }
 }
 /** Asks a connected model. Cancelled, it ends at once and hangs up: a request that waits for its answer does not notice a cancel by itself. */
 private suspend fun cloud(m:CloudModel,text:String,prose:Boolean=false,timeoutMs:Long=85_000L):String=kotlinx.coroutines.suspendCancellableCoroutine{turn->
  val call=java.util.concurrent.atomic.AtomicReference<HttpURLConnection?>()
  fun hangUp(){kotlin.concurrent.thread{try{call.getAndSet(null)?.disconnect()}catch(_:Exception){}}}
  turn.invokeOnCancellation{hangUp()}
  kotlin.concurrent.thread(name="cloud-model"){
   val answer=runCatching{cloudCall(m,text,prose,timeoutMs){c->call.set(c);if(!turn.isActive)hangUp()}}
   if(turn.isActive)turn.resumeWith(answer)
  }
 }
 private fun cloudCall(m:CloudModel,text:String,prose:Boolean,timeoutMs:Long,opened:(HttpURLConnection)->Unit):String{
  val request=CloudModels.request(m,text,prose)
  return try{
   val c=URL(request.url).openConnection() as HttpURLConnection
   opened(c)
   try{
    c.requestMethod="POST";c.doOutput=true
    c.connectTimeout=minOf(12_000L,timeoutMs/3).toInt()
    c.readTimeout=minOf(60_000L,timeoutMs-c.connectTimeout).toInt()
    c.setRequestProperty("Content-Type","application/json")
    for((name,value) in request.headers)c.setRequestProperty(name,value)
    c.outputStream.use{it.write(request.body.toString().toByteArray())}
    val statusCode=c.responseCode
    val raw=(if(statusCode in 200..299)c.inputStream else c.errorStream)?.bufferedReader()?.use{it.readText()}.orEmpty()
    CloudModels.text(m,statusCode,raw)
   }finally{c.disconnect()}
  }catch(_:SocketTimeoutException){
   throw IllegalStateException(I18n.now("c.tooSlow","name" to m.name))
  }catch(_:java.io.IOException){
   throw IllegalStateException(if(m.provider=="ollama")w("m.gen.unreachableOllama","name" to m.name) else w("m.gen.unreachable","name" to m.name))
  }
 }
 private fun edit(field:String){
  val p=plan?:return
  val current=lookup(p,field)?:return
  val input=EditText(this).apply{
   setText(current);minLines=3;maxLines=8
   inputType=InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE
  }
  AlertDialog.Builder(this).setTitle(w("m.editText")).setView(input).setNegativeButton(w("m.cancel"),null)
   .setPositiveButton(w("m.save")){_,_->
    invoke("inline",JSONObject().put("field",field).put("value",input.text.toString()).toString()){r->
     if(r.optBoolean("ok"))reloadPlan()else alert(r.optString("error"))
    }
   }.show()
 }
 private fun lookup(p:JSONObject,field:String):String?{
  if(field=="site:title")return p.optString("title")
  if(field=="site:tagline")return p.optString("tagline")
  val parts=field.split(':');val pages=p.optJSONArray("pages")?:return null
  for(i in 0 until pages.length()){
   val page=pages.optJSONObject(i)?:continue
   if(page.optString("slug")!=parts[0])continue
   if(parts.size==2)return page.optString(parts[1])
   if(parts.size==4&&parts[1]=="section"){
    val sec=page.optJSONArray("sections")?.optJSONObject(parts[2].toIntOrNull()?:return null)
    return sec?.optString(parts[3])
   }
  }
  return null
 }
 private fun dictate(){
  val intent=Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply{
   putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL,RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
   putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE,true)
  }
  try{@Suppress("DEPRECATION") startActivityForResult(intent,100)}catch(e:Exception){
   val waiter=dictateWaiter
   dictateWaiter=null
   if(waiter!=null)resolveJs(waiter,JSONObject().put("error",w("m.dictationUnavailable")))
   else status.text=w("m.dictationUnavailable")
  }
 }
 @Deprecated("Legacy recognition API")
 override fun onActivityResult(requestCode:Int,resultCode:Int,data:Intent?){
  super.onActivityResult(requestCode,resultCode,data)
  if(requestCode==231){if(resultCode==RESULT_OK)data?.data?.let{saveBackup(it)};return}
  if(requestCode==232){
   val file=if(resultCode==RESULT_OK)data?.data else null
   if(file!=null)AlertDialog.Builder(this).setTitle(w("m.restoreFromABackup"))
    .setMessage(w("m.theSiteInThe"))
    .setNegativeButton(w("m.cancel"),null).setPositiveButton(w("m.restore")){_,_->restoreBackup(file)}.show()
   return
  }
  if(requestCode==100){
   val text=if(resultCode==RESULT_OK)data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull().orEmpty() else ""
   entry.setText(text)
   val waiter=dictateWaiter
   dictateWaiter=null
   if(waiter!=null){
    if(text.isBlank())resolveJs(waiter,JSONObject().put("error",w("m.noSpeechRecognized")))
    else resolveJs(waiter,JSONObject().put("ok",true).put("text",text))
   }
  }
  if(requestCode==221||requestCode==222)visualEditor.onActivityResult(requestCode,resultCode,data)
 }
 override fun onRequestPermissionsResult(requestCode:Int,permissions:Array<out String>,grantResults:IntArray){
  super.onRequestPermissionsResult(requestCode,permissions,grantResults)
  // The notification of a site already being served was held back until now; starting the service again shows it.
  if(requestCode==77&&keepAwake&&servable())startHosting()
 }
 @Volatile private var shellPort=ShellPort.PORT
 private fun serve(){
  // Opened again right after it was left, the app finds the port still held by the screen that is closing: it waits for it.
  // Another app may hold it for good; any free port then serves the screens.
  val s=ShellPort.open()?:return
  synchronized(this){if(isDestroyed){s.close();return};server=s}
  shellPort=s.localPort
  runOnUiThread{if(!isFinishing)web.loadUrl("http://127.0.0.1:$shellPort/app/index.html")}
  while(!s.isClosed)try{val client=s.accept();jobs.execute{send(client)}}catch(_:Exception){if(jobs.isShutdown)break}
 }
 private fun send(s:Socket){
  s.use{
   try{
    it.soTimeout=5000
    val reader=it.getInputStream().bufferedReader()
    val request=reader.readLine()?.split(' ') ?: return
    if(request.size<2||request[0]!="GET")return
    val url=request[1].substringBefore('?')
    var range:String?=null
    for(i in 0 until 50){
     val header=reader.readLine()?:break
     if(header.isBlank())break
     if(header.startsWith("Range:",ignoreCase=true))range=header.substringAfter(':').trim()
    }
    if(url.startsWith("/app/")){
     serveShell(it,url.removePrefix("/app/"))
     return
    }
    val rel=if(url=="/")"index.html"else if(url.endsWith('/'))url.removePrefix("/")+"index.html"else url.removePrefix("/")
    if(!rel.matches(Regex("[a-zA-Z0-9_./-]{1,120}"))||rel.split('/').any{x->x==".."||x.startsWith(".")})return
    val base=File(root,"site").canonicalFile;val file=File(base,rel).canonicalFile
    if(!file.path.startsWith(base.path+File.separator))return
    if(!file.isFile||file.length()>100_000_000L){
     val out="Not found".toByteArray()
     it.getOutputStream().write(("HTTP/1.1 404 Not Found\r\nContent-Length: "+out.size+"\r\nConnection: close\r\n\r\n").toByteArray()+out)
     return
    }
    val mime=when{
     rel.endsWith(".html")->"text/html; charset=utf-8"
     rel.endsWith(".css")->"text/css; charset=utf-8"
     rel.endsWith(".js")->"text/javascript; charset=utf-8"
     rel.endsWith(".mp4")->"video/mp4"
     rel.endsWith(".jpg")->"image/jpeg"
     rel.endsWith(".xml")->"application/rss+xml; charset=utf-8"
     rel.endsWith(".json")->"application/json; charset=utf-8"
     else->"application/octet-stream"
    }
    if(rel.endsWith(".html")){
     val html=file.readText()
     val bytes=html.toByteArray(Charsets.UTF_8)
     val header="HTTP/1.1 200 OK\r\nContent-Type: "+mime+
      "\r\nContent-Length: "+bytes.size+
      "\r\nCache-Control: no-store\r\nConnection: close\r\nX-Content-Type-Options: nosniff"+
      "\r\nContent-Security-Policy: default-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; script-src 'self'; media-src 'self'; img-src 'self'; frame-src https://www.youtube-nocookie.com https://player.vimeo.com https://w.soundcloud.com https://open.spotify.com\r\n\r\n"
     it.getOutputStream().write(header.toByteArray()+bytes)
     return
    }
    val length=file.length()
    var begin=0L
    var end=length-1
    var partial=false
    if(range!=null&&range.startsWith("bytes=")&&length>0){
     val spec=range.substringAfter("bytes=").substringBefore(',')
     val pieces=spec.split('-',limit=2)
     if(pieces.size==2&&pieces[0].isNotEmpty()){
      val from=pieces[0].toLongOrNull()
      val to=if(pieces[1].isBlank())length-1 else pieces[1].toLongOrNull()
      if(from!=null&&to!=null&&from>=0&&from<length&&to>=from){
       begin=from;end=to.coerceAtMost(length-1);partial=true
      }
     }
    }
    val count=(end-begin+1).coerceAtLeast(0)
    val header="HTTP/1.1 "+(if(partial)"206 Partial Content"else"200 OK")+
     "\r\nContent-Type: "+mime+"\r\nContent-Length: "+count+
     "\r\nAccept-Ranges: bytes"+
     (if(partial)"\r\nContent-Range: bytes "+begin+"-"+end+"/"+length else "")+
     "\r\nConnection: close\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff"+
     "\r\nContent-Security-Policy: default-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; script-src 'self'; media-src 'self'; img-src 'self'; frame-src https://www.youtube-nocookie.com https://player.vimeo.com https://w.soundcloud.com https://open.spotify.com\r\n\r\n"
    val output=it.getOutputStream()
    output.write(header.toByteArray())
    if(count>0)RandomAccessFile(file,"r").use{source->
     source.seek(begin)
     var remaining=count
     val buffer=ByteArray(65536)
     while(remaining>0){
      val n=source.read(buffer,0,minOf(remaining,buffer.size.toLong()).toInt())
      if(n<0)break
      output.write(buffer,0,n)
      remaining-=n
     }
    }
   }catch(_:Exception){}
  }
 }
 override fun onDestroy(){try{unregisterReceiver(news)}catch(_:Exception){};generation?.cancel();if(LocalModelHost.listener===openListener)LocalModelHost.listener=null;LocalModelHost.release();localPublisher.close();scope.cancel();synchronized(this){server?.close()};visualEditor.close();web.destroy();jobs.shutdownNow();super.onDestroy()}
 // The open model holds well over a gigabyte. Give it back when Android runs short or the app is in the background.
 @Suppress("DEPRECATION")
 override fun onTrimMemory(level:Int){
  super.onTrimMemory(level)
  if(level==TRIM_MEMORY_RUNNING_LOW||level==TRIM_MEMORY_RUNNING_CRITICAL||level>=TRIM_MEMORY_BACKGROUND)LocalModelHost.release()
 }
 // Visitors get live/: the last published copy, signed (the engine's earlier.rs). Edits change only the working copy in site/, so
 // nothing here ever publishes or signs edits: only the owner's Publish does, and a post, a guestbook change or a friend put on
 // the site publish their own change only. "taken-down" is written by Take my site off the internet (live/ is kept) and
 // removed by the next Publish or by Put my site back online. A site started new keeps the earlier one served from live/ until it is published.
 // Something visitors can be given, and a site that knocks, notes and thanks can be signed by.
 private fun servable()=File(root,"live/manifest.json").isFile&&!File(root,"taken-down").isFile
 private fun signedNow():Boolean=servable()
 // A site's name as others see it: up to 40 characters, cut at a word with an ellipsis, never mid-word.
 private fun signedName():String=FeedParser.cut(plan?.optString("title").orEmpty(),40)
 private fun nativeJson(action:String,input:String):JSONObject{
  return try{synchronized(nativeLock){JSONObject(nativeCall(root,action,input))}}
  catch(e:Exception){JSONObject().put("error",e.message?:"Native call failed")}
 }
 private fun resolveJs(id:String,payload:JSONObject){
  val script="window.PocketNative&&PocketNative.__resolve("+JSONObject.quote(id)+","+JSONObject.quote(payload.toString())+")"
  runOnUiThread{if(!isDestroyed&&this::web.isInitialized)web.evaluateJavascript(script,null)}
 }
 private fun resumeFile()=File(root,"host-resume.json")
 private fun rememberHosting(token:String?,record:String?){
  val saved=JSONObject().put("root",root)
  if(!token.isNullOrBlank())saved.put("token",token)
  if(!record.isNullOrBlank())saved.put("record",record)
  try{resumeFile().writeText(saved.toString())}catch(_:Exception){}
 }
 private fun forgetHosting(){try{resumeFile().delete()}catch(_:Exception){}}
 private fun readResume():JSONObject?{
  val file=resumeFile()
  if(!file.isFile)return null
  return try{JSONObject(file.readText())}catch(_:Exception){null}
 }
 private fun startHost(rootPath:String,token:String?,record:String?){
  rememberHosting(token,record)
  val intent=Intent(this,HostService::class.java).putExtra("root",rootPath)
  if(!token.isNullOrBlank())intent.putExtra("token",token)
  if(!record.isNullOrBlank())intent.putExtra("record",record)
  try{
   if(Build.VERSION.SDK_INT>=Build.VERSION_CODES.O)startForegroundService(intent) else startService(intent)
  }catch(_:Exception){}
 }
 private fun resumeHostingIfNeeded(){
  val saved=readResume()
  if(saved!=null){
   jobs.execute{
    signedNow()
    runOnUiThread{if(!isDestroyed)startHost(saved.optString("root").ifBlank{root},saved.optString("token").ifBlank{null},saved.optString("record").ifBlank{null})}
   }
   return
  }
  if(resumeStarted||!keepAwake||!servable())return
  if(getPreferences(MODE_PRIVATE).getString("visibility","public")=="link")return
  resumeStarted=true
  jobs.execute{
   signedNow()
   val record=publicRecord()
   runOnUiThread{if(!isDestroyed)startHost(root,null,record)}
  }
 }
 private fun startHosting(){
  val saved=readResume()
  if(saved!=null)startHost(saved.optString("root").ifBlank{root},saved.optString("token").ifBlank{null},saved.optString("record").ifBlank{null})
  else startHost(root,null,null)
 }
 private fun stopHosting(){
  forgetHosting()
  try{stopService(Intent(this,HostService::class.java))}catch(_:Exception){}
 }
 private fun ensureHosting(){
  if(!keepAwake){stopHosting();return}
  if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=android.content.pm.PackageManager.PERMISSION_GRANTED){
   requestPermissions(arrayOf(android.Manifest.permission.POST_NOTIFICATIONS),77)
  }
  startHosting()
 }
 private fun readHostStatus():JSONObject{
  val file=File(root,"host-status.json")
  if(file.isFile) return try{JSONObject(file.readText())}catch(_:Exception){JSONObject()}
  return localPublisher.snapshot()
 }
 private fun sha256Hex(data:ByteArray)=java.security.MessageDigest.getInstance("SHA-256").digest(data).joinToString(""){"%02x".format(it)}
 private fun hexToBytes(s:String)=ByteArray(s.length/2){i->s.substring(i*2,i*2+2).toInt(16).toByte()}
 private fun publicAddress():String?{
  val key=nativeJson("identity","{}").optString("public_key")
  if(key.length!=64)return null
  return Hosts.base(Hosts.here(File(root)),sha256Hex(hexToBytes(key)))
 }
 private fun ownId()=publicAddress()?.substringAfter("/s/")?.trimEnd('/').orEmpty()
 private fun nameUrl():String?=getPreferences(MODE_PRIVATE).getString("site_name","").orEmpty().takeIf{it.isNotEmpty()}?.let{Hosts.named(Hosts.here(File(root)),it)}
 private fun rememberName(name:String){getPreferences(MODE_PRIVATE).edit().putString("site_name",name).apply();Hosts.change(File(root)){it.put("name",name)}}
 // What the owner shows people: their own domain once it leads here, else the short name.
 private fun shownUrl():String?=Hosts.mine(File(root)).let{m->m.optString("domain").takeIf{it.isNotEmpty()&&m.optBoolean("domain_live")}?.let{"https://$it/"}}?:nameUrl()
 private fun engine(action:String,spec:JSONObject)=nativeJson(action,spec.toString())
 // Notes, knocks and thanks are handed over by the host both sites are at. For a site elsewhere: why not, in the owner's words.
 private fun elsewhere(site:String):JSONObject?=Hosts.of(File(root),site).takeIf{it!=Hosts.here(File(root))}?.let{JSONObject().put("error",w("m.host.elsewhere","host" to it))}
 // Where this site is hosted, for the screen.
 private fun hostView():JSONObject{
  val m=Hosts.mine(File(root));val id=ownId()
  return JSONObject().put("host",Hosts.here(File(root))).put("names",m.optBoolean("names",true)).put("name",getPreferences(MODE_PRIVATE).getString("site_name","")).put("id",id)
   .put("domain",m.optString("domain")).put("domain_taken",m.optBoolean("domain_taken")).put("domain_live",m.optBoolean("domain_live")).put("waiting",org.json.JSONArray(Hosts.list(m,"pending")))
 }
 // What a host says about itself; pocketweb.party is known without asking.
 private fun hostAsk(raw:String):JSONObject{
  val host=Hosts.typed(raw)
  val said=if(host.isEmpty())null else Hosts.ask(host,ownId(),Following::get)?.takeIf{it.optString("host")==host}
  if(said==null)return if(host==Hosts.PARTY)JSONObject().put("ok",true).put("host",host).put("names",true) else JSONObject().put("error",w("m.host.none"))
  if(host==Hosts.here(File(root)))Hosts.change(File(root)){it.put("names",said.optBoolean("names",true)).put("push",said.optBoolean("push"))}
  return said.put("ok",true)
 }
 private fun hostMove(raw:String):JSONObject{
  val to=Hosts.typed(raw);val id=ownId();val dir=File(root)
  if(id.isEmpty()||to.isEmpty()||to==Hosts.here(dir))return JSONObject().put("error",w("m.host.none"))
  val saved=readResume();val public=!saved?.optString("record").isNullOrBlank()
  val serving=servable()&&public&&readHostStatus().optBoolean("hosting")
  // It has visitors but is not online now: nobody could check that it arrived.
  if(!serving&&getPreferences(MODE_PRIVATE).getString("visibility","public")!="link"&&File(root,"sequence").isFile)return JSONObject().put("error",w("m.host.onlineFirst"))
  fun step(what:String,record:String?=null)=try{startService(Intent(this,HostService::class.java).putExtra("move",what).putExtra("record",record))}catch(_:Exception){null}
  val done=HostMove(dir,id,Following::get,HostMove::post,::engine,arrive@{direct->
   val record=nativeJson("advertise",JSONObject().put("direct",direct).put("onion","").toString()).takeIf{it.optBoolean("ok")&&!it.has("error")}?:return@arrive false
   val state=File(dir,DirectoryLink.ARRIVING);state.delete()
   if(step("arrive",record.toString())==null)return@arrive false
   val until=System.currentTimeMillis()+25_000
   while(System.currentTimeMillis()<until){
    if(try{JSONObject(state.readText()).optString("registry")}catch(_:Exception){""}=="connected")return@arrive true
    Thread.sleep(300)
   }
   false
  },{step("leave")}).go(to,getPreferences(MODE_PRIVATE).getString("site_name","").orEmpty(),serving)
  if(done.why.isNotEmpty())return JSONObject().put("error",w(done.why,"host" to to))
  val had=getPreferences(MODE_PRIVATE).getString("site_name","").orEmpty()
  rememberName(done.name)
  val listed=File(dir,"listing.json").delete()
  if(serving)goOn(saved)
  return JSONObject().put("ok",true).put("view",hostView()).put("public_address",shownUrl()?:publicAddress()).put("told",done.told).put("name_lost",if(serving&&had!=done.name)had else "").put("listed",listed)
 }
 // Hosting goes on at the host this site is at now.
 private fun goOn(saved:JSONObject?){
  if(saved?.optString("record").isNullOrBlank())return
  startHost(root,saved!!.optString("token").ifBlank{null},publicRecord()?:return)
 }
 // The owner's own domain: they say in its DNS which site it is for, the host checks that, and it is shown once it leads here.
 private fun domainSet(raw:String):JSONObject{
  val dir=File(root);val here=Hosts.here(dir);val domain=Hosts.typed(raw);val m=Hosts.mine(dir)
  if(domain.isEmpty()&&raw.isNotBlank())return JSONObject().put("error",w("m.domain.none"))
  val note=engine("domain-sign",JSONObject().put("host",here).put("domain",domain))
  if(note.has("error"))return JSONObject().put("error",w("m.domain.none"))
  if(domain.isEmpty()){
   if(m.optBoolean("domain_taken")&&HostMove.post("https://$here/v1/domain",note).first !in setOf(200,404))return JSONObject().put("error",w("m.domain.later"))
   Hosts.change(dir){it.remove("domain");it.put("domain_taken",false).put("domain_live",false)}
   return JSONObject().put("ok",true).put("view",hostView()).put("public_address",shownUrl()?:publicAddress())
  }
  // Kept as typed, so the screen can say what to set in its DNS.
  if(m.optString("domain")!=domain)Hosts.change(dir){it.put("domain",domain).put("domain_taken",false).put("domain_live",false)}
  val code=HostMove.post("https://$here/v1/domain",note).first
  Hosts.change(dir){it.put("domain_taken",code==200)}
  val live=code==200&&Hosts.domainLive(dir,ownId(),Following::get)
  val why=when{live->"";code==200->"m.domain.notPointing";code==409->"m.domain.noRecord";code==404->"m.domain.notHere";code==403->"m.domain.publishFirst";code==429->"m.domain.tooMany";else->"m.domain.later"}
  return JSONObject().put("ok",true).put("view",hostView()).put("public_address",shownUrl()?:publicAddress()).put("why",if(why.isEmpty())"" else w(why,"host" to here))
 }
 // Asks the host for <name>.<host>, signed by this site. An empty name gives the name back.
 private fun claimName(wanted:String):JSONObject{
  val prefs=getPreferences(MODE_PRIVATE)
  val name=wanted.trim().lowercase()
  if(name==prefs.getString("site_name",""))return JSONObject().put("ok",true).put("name",name)
  val claim=nativeJson("claim-name",JSONObject().put("name",name).put("host",Hosts.here(File(root))).toString())
  if(claim.has("error"))return claim
  return try{
   val c=URL("https://${Hosts.here(File(root))}/v1/name").openConnection() as HttpURLConnection
   try{
    c.requestMethod="POST";c.doOutput=true;c.connectTimeout=12000;c.readTimeout=12000
    c.setRequestProperty("Content-Type","application/json")
    c.outputStream.use{it.write(claim.toString().toByteArray())}
    val code=c.responseCode
    if(code==200){rememberName(name);return JSONObject().put("ok",true).put("name",name)}
    val said=try{JSONObject((c.errorStream?:c.inputStream).bufferedReader().use{it.readText()}).optString("error")}catch(_:Exception){""}
    JSONObject().put("error",nameRefusal(name,code,said))
   }finally{c.disconnect()}
  }catch(_:Exception){JSONObject().put("error",w("m.theShortNameCould"))}
 }
 // Why the directory refused a short name, in the owner's words. The relay's own reason tells the cases apart.
 private fun nameRefusal(name:String,code:Int,said:String):String{
  val keep=" "+w("m.name.keep");val host=Hosts.here(File(root))
  return when{
   code==409->w("m.name.taken","name" to name,"host" to host)+keep
   code==429&&said.contains("names")->w("m.name.daily")+keep
   code==429->w("m.name.tooMany")+keep
   code==422&&said.contains("not available")->w("m.name.keptBack","name" to name,"host" to host)+keep
   code==422->w("m.name.notShort","name" to name)+keep
   code==403&&said.contains("removed")->w("m.thisSiteWasRemoved")
   code==403->w("m.name.notOnline")+keep
   else->w("m.name.later")+keep
  }
 }
 // Signs a note for another site's guestbook with this site's key and title, and hands it to the directory.
 private fun guestSign(site:String,text:String):JSONObject{
  if(!signedNow())return JSONObject().put("error",w("m.publishYourOwnSite"))
  val title=signedName()
  if(title.isEmpty())return JSONObject().put("error",w("m.giveYourSiteA"))
  elsewhere(site)?.let{return it}
  val note=nativeJson("guest-sign",JSONObject().put("host",Hosts.here(File(root))).put("site",site).put("name",title).put("text",text).toString())
  if(note.has("error"))return note
  val sent=postSigned("https://${Hosts.here(File(root))}/v1/guest",note,w("m.theNoteCouldNot"))
  // The directory knows when that site's guestbook is off: nothing was sent, and the writer is told so in plain words.
  return if(sent.optString("error").contains("guestbook is turned off"))JSONObject().put("error",GUESTBOOK_OFF).put("guestbook_off",true) else sent
 }
 // Knocks on another site's door as this site, with its title as the name the owner sees.
 private fun knockSign(site:String,kind:String="",post:String=""):JSONObject{
  if(!signedNow())return JSONObject().put("error",w("m.publishYourOwnSite2"))
  val title=signedName()
  if(title.isEmpty())return JSONObject().put("error",w("m.giveYourSiteA2"))
  elsewhere(site)?.let{return it}
  val knock=nativeJson("knock-sign",JSONObject().put("host",Hosts.here(File(root))).put("site",site).put("name",title).toString())
  if(knock.has("error"))return knock
  // The kind is not signed. "follow": this site follows theirs now (the owner chose to be named); "unfollow": it stopped (sent only
  // when it had said so); "friend": their site is in this one's Friends block now; "like": a heart on their post at `post`.
  if(kind in setOf("follow","unfollow","friend"))knock.put("kind",kind)
  if(kind=="like"){if(!KnockInbox.post.matches(post))return JSONObject().put("error",w("m.thatIsNotA"));knock.put("kind","like").put("post",post)}
  return postSigned("https://${Hosts.here(File(root))}/v1/knock",knock,w("m.theKnockCouldNot"))
 }
 // A report goes to the people who run the host that site is at. `site` is empty for what no other site is behind (words the AI wrote, a visitor's
 // request): that is filed under this site, and the note says what it is about.
 private fun reportSite(site:String,reason:String,note:String):JSONObject{
  val about=site.ifEmpty{publicAddress()?.let{Regex("[0-9a-f]{64}").find(it)?.value}.orEmpty()}
  return postSigned("https://${if(site.isEmpty())Hosts.here(File(root)) else Hosts.of(File(root),site)}/v1/report",JSONObject().put("site",about).put("reason",reason).put("note",FeedParser.cut(note,500)),w("m.theReportCouldNot"))
 }
 private fun blockLists()=File(root).let{r->JSONObject().put("ok",true).put("blocked",Blocked.list(r)).put("guests",GuestInbox.list(r)).put("knocks",KnockInbox.list(r)).put("followers",Followers.list(r)).put("following",Following.view(r))}
 // Says which site showed this one. The directory credits that site once, and only while this one is new.
 private fun broughtSign(by:String):JSONObject{
  if(!signedNow())return JSONObject().put("error",w("m.publishYourOwnSite3"))
  // A short name is looked up in the directory first.
  val site=if(Regex("[0-9a-f]{64}").matches(by))by else try{
   val c=URL("https://${Hosts.here(File(root))}/v1/name/"+java.net.URLEncoder.encode(by,"UTF-8")).openConnection() as HttpURLConnection
   try{c.connectTimeout=8000;c.readTimeout=8000;if(c.responseCode==200)JSONObject(c.inputStream.bufferedReader().use{it.readText()}).optString("id") else ""}finally{c.disconnect()}
  }catch(_:Exception){""}
  if(!Regex("[0-9a-f]{64}").matches(site))return JSONObject().put("error",w("m.thereIsNoSite"))
  elsewhere(site)?.let{return it}
  val record=nativeJson("brought-sign",JSONObject().put("host",Hosts.here(File(root))).put("by",site).toString())
  if(record.has("error"))return record
  val res=postSigned("https://${Hosts.here(File(root))}/v1/brought",record,w("m.itCouldNotBe"))
  if(res.optBoolean("ok"))getPreferences(MODE_PRIVATE).edit().putString("brought_to",res.optString("link")).putString("brought_to_id",site).remove("brought_by").apply()
  return res
 }
 // Adds a friend's site to the "Friends" links section at the end of the home page (made when there is none). Its name is the
 // label; the link is a PocketWeb address, nothing else. The owner removes or edits the section like any other.
 private fun friendsAdd(title:String,link:String,friendId:String=""):JSONObject{
  // At which host that address is: the one it names itself, else where that site is known to be.
  val at=(listOf(Hosts.of(link),Hosts.of(File(root),friendId),Hosts.here(File(root)),Hosts.PARTY)).firstOrNull{Hosts.linkAt(it,link)}?:return JSONObject().put("error",w("m.thatIsNotThe"))
  val current=nativeJson("plan","{}").optJSONObject("plan")?:return JSONObject().put("error",w("m.yourSiteCouldNot"))
  // The link carries this site's address, so the directory can count who goes from here to there (for both sites).
  val mine=publicAddress()?.let{Regex("[0-9a-f]{64}").find(it)?.value}.orEmpty()
  val name=FeedParser.cut(title.trim(),40).ifEmpty{link.removePrefix("https://").trimEnd('/')}
  val next=Friends.add(current,name,link,mine)?:return JSONObject().put("ok",true).put("unchanged",true)
  val saved=nativeJson("save",next.toString())
  if(saved.has("error"))return saved
  // A friend put on the site is a publish by nature: the served copy gets the Friends block too, and nothing else being edited.
  val served=nativeJson("served","{}").optJSONObject("plan")
  val online=served!=null&&Friends.add(served,name,link,mine)?.let{nativeJson("serve",it.toString()).optBoolean("online")}==true
  saved.put("online",online)
  // They are told: a knock of kind "friend" (signed by this site), only when the Friends block really is online.
  val site=friendId.takeIf{Regex("[0-9a-f]{64}").matches(it)}?:link.substringAfter("/s/","").trimEnd('/').takeIf{Hosts.hex64.matches(it)}
   ?:Following.get("https://$at/v1/name/"+link.removePrefix("https://").substringBefore('.'),4000)?.takeIf{it.first==200}?.let{try{JSONObject(String(it.second)).optString("id")}catch(_:Exception){""}}.orEmpty()
  if(online&&Regex("[0-9a-f]{64}").matches(site)&&signedNow())saved.put("told",knockSign(site,"friend").optBoolean("ok"))
  return saved
 }
 // Follows a site from a short name, a link or an address. A short name is looked up at the directory first; that is not a request to the site.
 private fun followAdd(address:String):JSONObject{
  val (host,found,name)=Hosts.find(File(root),address,Following::get)?:return JSONObject().put("error",w("m.typeAShortName"))
  var id=found
  if(id.isEmpty()){
   if(name.isEmpty())return JSONObject().put("error",w("m.typeAShortName"))
   val body=Following.get("https://$host/v1/name/$name",4000)?.takeIf{it.first==200}?.second?:return JSONObject().put("error",w("m.theDirectoryCouldNot"))
   id=try{JSONObject(String(body)).optString("id")}catch(_:Exception){""}
   if(!Regex("[0-9a-f]{64}").matches(id))return JSONObject().put("error",w("m.follow.noName","name" to name))
  }
  if(!Following.follows(File(root),id))Hosts.learn(File(root),id,host,Hosts.Word.SITE)
  Blocked.remove(File(root),id)
  return Following.follow(File(root),id,System.currentTimeMillis()/1000,Following::get,KnockService::thumb,name)
 }
 // A photo from a followed site, small enough to keep and to hand to the screen as a data address.
 private fun postSigned(url:String,body:JSONObject,failed:String):JSONObject{
  return try{
   val c=URL(url).openConnection() as HttpURLConnection
   try{
    c.requestMethod="POST";c.doOutput=true;c.connectTimeout=12000;c.readTimeout=12000
    c.setRequestProperty("Content-Type","application/json")
    c.outputStream.use{it.write(body.toString().toByteArray())}
    if(c.responseCode in 200..201)try{JSONObject(c.inputStream.bufferedReader().use{it.readText()}).put("ok",true)}catch(_:Exception){JSONObject().put("ok",true)}
    else JSONObject().put("error",try{JSONObject((c.errorStream?:c.inputStream).bufferedReader().use{it.readText()}).optString("error")}catch(_:Exception){""}.ifEmpty{failed})
   }finally{c.disconnect()}
  }catch(_:Exception){JSONObject().put("error",failed)}
 }
 // The directory listing this phone made: category, country, town and one line. The directory has the same words, signed.
 private fun listingNow():JSONObject=try{JSONObject(File(root,"listing.json").readText())}catch(_:Exception){JSONObject()}
 private fun listingSet(params:JSONObject):JSONObject{
  val spec=JSONObject()
  for(k in listOf("category","country","town","line"))spec.put(k,params.optString(k))
  val signed=nativeJson("listing-sign",JSONObject(spec.toString()).put("host",Hosts.here(File(root))).toString())
  if(signed.has("error"))return signed
  val sent=postSigned("https://${Hosts.here(File(root))}/v1/listing",signed,w("m.theListingCouldNot"))
  if(sent.has("error"))return sent
  val file=File(root,"listing.json")
  if(spec.optString("category").isEmpty())file.delete() else file.writeText(spec.toString())
  return JSONObject().put("ok",true).put("listing",listingNow())
 }
 // What the owner shows visitors while the phone is away. The host process reads this file and tells the directory.
 private fun awayStatus():JSONObject=try{JSONObject(File(root,"away.json").readText())}catch(_:Exception){JSONObject()}
 private fun awaySet(params:JSONObject):JSONObject{
  fun clean(t:String,n:Int):String{
   val s=t.replace(Regex("[\\p{Cc}\\u200e\\u200f\\u2028-\\u202e\\u2066-\\u2069]")," ").replace(Regex(" +")," ").trim()
   return if(s.codePointCount(0,s.length)>n)s.substring(0,s.offsetByCodePoints(0,n)).trim() else s
  }
  val line=clean(params.optString("line"),160)
  val hours=clean(params.optString("hours"),40)
  val open=params.optBoolean("open")
  val file=File(root,"away.json")
  if(line.isEmpty()&&!open)file.delete() else file.writeText(JSONObject().put("line",line).put("open",open).put("hours",hours).toString())
  try{startService(Intent(this,HostService::class.java).putExtra("away",true))}catch(_:Exception){}
  return JSONObject().put("ok",true).put("away",awayStatus())
 }
 // The site changed (a post, a guestbook change): the hosting service tells the directory its new version, so
 // visitors get the new page at once instead of the edge's copy of the old one.
 private fun siteChanged(){try{startService(Intent(this,HostService::class.java).putExtra("away",true))}catch(_:Exception){}}
 // The directory knows which name this site holds: after a restore, or when the operator moved one.
 private fun syncName(){
  val id=ownId().ifEmpty{return};val here=Hosts.here(File(root))
  try{
   val c=URL("https://$here/v1/name?id="+id).openConnection() as HttpURLConnection
   try{
    c.connectTimeout=8000;c.readTimeout=8000
    if(c.responseCode!=200)return
    val row=JSONObject(c.inputStream.bufferedReader().use{it.readText()})
    // This phone has an older copy of the site (a backup, or only the words): since then its owner moved it to another host.
    val note=row.optJSONObject("moved")
    if(note!=null&&note.optString("host")==here&&nativeJson("move-verify",JSONObject().put("id",id).put("note",note).toString()).optBoolean("ok")){
     val there=Hosts.ask(note.optString("to"),id,Following::get)?.takeIf{it.optString("host")==note.optString("to")&&it.optJSONObject("site")?.isNull("moved")==true}?:return
     Hosts.settle(File(root),note.optString("to"),there,true)
     rememberName(there.optJSONObject("site")?.optString("name").orEmpty())
     goOn(readResume())
     return
    }
    rememberName(if(row.isNull("name"))"" else row.optString("name"))
   }finally{c.disconnect()}
  }catch(_:Exception){}
 }
 private fun nameFree(name:String):JSONObject{
  return try{
   val c=URL("https://${Hosts.here(File(root))}/v1/name/"+java.net.URLEncoder.encode(name,"UTF-8")).openConnection() as HttpURLConnection
   try{
    c.connectTimeout=8000;c.readTimeout=8000
    if(c.responseCode!=200)return JSONObject().put("free",false)
    val row=JSONObject(c.inputStream.bufferedReader().use{it.readText()})
    val holder=row.optString("id")
    JSONObject().put("free",row.optBoolean("free")||(holder.length==64&&publicAddress().orEmpty().contains(holder))).put("kept",row.optBoolean("kept")).put("limited",row.optBoolean("limited"))
   }finally{c.disconnect()}
  }catch(_:Exception){JSONObject().put("offline",true)}
 }
 private fun publicRecord():String?{
  val direct=publicAddress()?:return null
  val ad=nativeJson("advertise",JSONObject().put("direct",direct).put("onion","").toString())
  return if(ad.optBoolean("ok")&&!ad.has("error")) ad.toString() else null
 }
 private fun beginHosting(token:String?,record:String?):String{
  rememberHosting(token,record)
  try{localPublisher.stop()}catch(_:Exception){}
  File(root,"host-status.json").delete()
  val intent=Intent(this,HostService::class.java).putExtra("root",root)
  if(token!=null)intent.putExtra("token",token)
  if(!record.isNullOrBlank())intent.putExtra("record",record)
  if(Build.VERSION.SDK_INT>=Build.VERSION_CODES.O)startForegroundService(intent) else startService(intent)
  val file=File(root,"host-status.json")
  val deadline=System.currentTimeMillis()+12000
  var last=""
  while(System.currentTimeMillis()<deadline){
   if(file.isFile){
    val json=try{JSONObject(file.readText())}catch(_:Exception){null}
    if(json!=null&&json.optBoolean("hosting")&&json.optString("url").isNotBlank()) return json.getString("url")
    if(json!=null&&json.has("error")) last=json.getString("error")
   }
   Thread.sleep(200)
  }
  throw IllegalStateException(if(last.isBlank())"Hosting did not start" else last)
 }
 // Without this the system cuts the network of an idle phone and the site goes offline.
 private fun askToStayOnline(){
  val pm=getSystemService(POWER_SERVICE) as android.os.PowerManager
  if(!keepAwake||pm.isIgnoringBatteryOptimizations(packageName))return
  try{startActivity(Intent(android.provider.Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,Uri.parse("package:$packageName")))}catch(_:Exception){}
 }
 private fun publishForShell(id:String,params:JSONObject,restore:Boolean=false){
  if(plan==null){resolveJs(id,JSONObject().put("error",w("m.buildAWebsiteBefore")));return}
  val address=params.optString("address").lowercase().filter{it.isLetterOrDigit()||it=='-'}.take(32)
  val visibility=if(params.optString("visibility")=="link")"link" else "public"
  keepAwake=params.optBoolean("keep_awake",keepAwake)
  getPreferences(MODE_PRIVATE).edit().putString("address",address).putString("visibility",visibility).putBoolean("keep_awake",keepAwake).apply()
  askToStayOnline()
  // For the hosting notice and for knocks.
  if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=android.content.pm.PackageManager.PERMISSION_GRANTED)requestPermissions(arrayOf(android.Manifest.permission.POST_NOTIFICATIONS),77)
  val serve:(String,String,(JSONObject)->Unit)->Unit=if(restore){_,_,done->done(JSONObject().put("ok",true).put("sequence",try{File(root,"sequence").readText().trim().toLong()}catch(_:Exception){0L}))}else{a,b,done->invoke(a,b,done)}
  serve("publish","{}"){result->
   if(result.has("error")||!result.optBoolean("ok")){
    resolveJs(id,JSONObject().put("error",result.optString("error",w("m.couldNotSignThe"))))
    return@serve
   }
   try{
    val token=if(visibility=="link"){
     val bytes=ByteArray(9)
     java.security.SecureRandom().nextBytes(bytes)
     bytes.joinToString(""){"%02x".format(it)}
    }else null
    val record=if(visibility=="public") publicRecord() else null
    val url=beginHosting(token, record)
    val snap=readHostStatus()
    snap.put("ok",true).put("url",url).put("sequence",result.optLong("sequence")).put("keep_awake",keepAwake).put("hosting",true)
    if(!record.isNullOrBlank())snap.put("public_url",JSONObject(record).getString("direct"))
    resolveJs(id,snap)
   }catch(e:Exception){resolveJs(id,JSONObject().put("error",e.message?:w("m.couldNotStartHosting")))}
  }
 }
 private fun serveShell(socket:Socket,rel:String){
  if(rel.isEmpty()||rel.contains("..")||rel.startsWith("/")||rel.contains('\\'))return
  val bytes=try{assets.open("ui/$rel").use{it.readBytes()}}catch(_:Exception){
   val missing="Not found".toByteArray()
   socket.getOutputStream().write(("HTTP/1.1 404 Not Found\r\nContent-Length: ${missing.size}\r\nConnection: close\r\n\r\n").toByteArray()+missing)
   return
  }
  val mime=when{
   rel.endsWith(".html")->"text/html; charset=utf-8"
   rel.endsWith(".css")->"text/css; charset=utf-8"
   rel.endsWith(".js")->"text/javascript; charset=utf-8"
   rel.endsWith(".svg")->"image/svg+xml"
   rel.endsWith(".woff2")->"font/woff2"
   else->"application/octet-stream"
  }
  val header="HTTP/1.1 200 OK\r\nContent-Type: $mime\r\nContent-Length: ${bytes.size}\r\nCache-Control: no-store\r\nConnection: close\r\nX-Content-Type-Options: nosniff\r\nContent-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:\r\n\r\n"
  socket.getOutputStream().write(header.toByteArray()+bytes)
 }
 // After a guestbook change (the engine put only that change online): hand the editor the new plan and the notes still waiting.
 private fun finishGuestbook(id:String,result:JSONObject){
  if(result.optBoolean("online"))siteChanged()
  val fresh=if(result.has("error"))result else nativeJson("plan","{}")
  runOnUiThread{
   if(fresh.has("error")&&fresh.optJSONObject("plan")==null)resolveJs(id,fresh)
   else{
    plan=fresh.optJSONObject("plan")?:plan
    updateHistoryControls(fresh)
    resolveJs(id,JSONObject().put("ok",true).put("plan",plan?:JSONObject()).put("guests",GuestInbox.list(File(root)))
     .put("can_undo",fresh.optBoolean("can_undo")).put("can_redo",fresh.optBoolean("can_redo")).apply{if(result.optBoolean("online"))put("online",true);if(result.optBoolean("told"))put("told",true)})
   }
  }
 }
 private inner class ShellBridge{
  @JavascriptInterface
  fun post(raw:String){
   val msg=try{JSONObject(raw)}catch(_:Exception){return}
   val id=msg.optString("id")
   val method=msg.optString("method")
   val params=msg.optJSONObject("params")?:JSONObject()
   if(id.isEmpty())return
   if(editBusy&&method in setOf("save","theme","undo","redo","clear","bringBack","structure","publish","addMedia","createContent","post","guestbookSet","guestbookApprove")){
    resolveJs(id,JSONObject().put("error",w("m.aWebsiteChangeIs")))
    return
   }
   when(method){
    "build","update"->runOnUiThread{
     generate(id,params.optString("prompt"),method=="build",params.optBoolean("replaceExisting"),params.optString("pageSlug"),params.optString("rewriteField"),params.optInt("selectedSection",-1),preset=params.optJSONObject("preset"),editorContext=params.optJSONObject("editorContext")?:JSONObject(),template=params.optJSONObject("template"),fill=params.optBoolean("fill"),siteName=params.optString("siteName").trim().take(60))
    }
    "cancel"->runOnUiThread{
     val target=params.optString("requestId")
     val active=target.isNotBlank()&&target==activeGenerationId
     if(active)generation?.cancel()
     resolveJs(id,JSONObject().put("ok",true).put("active",active))
    }
    "interviewQuestion"->runOnUiThread{interviewQuestion(id,params)}
     "createContent"->runOnUiThread{
      val draft=params.optJSONObject("draft")
      if(draft==null){resolveJs(id,JSONObject().put("error","Missing content draft."));return@runOnUiThread}
      generate(id,"Create "+draft.optString("title"),false,false,params.optString("pageSlug"),"",-1,draft,params.optBoolean("polish",true),params.optJSONArray("brief"),sourcePage=params.optString("sourcePage"),sourcePhotos=params.optJSONArray("sourcePhotos"))
     }
     "save"->jobs.execute{
     val body=params.optJSONObject("plan")
     if(body==null){resolveJs(id,JSONObject().put("error","Missing site"));return@execute}
     val saved=nativeJson("save",body.toString())
     val fresh=if(saved.has("error"))null else nativeJson("plan","{}")
     runOnUiThread{
      if(saved.has("error"))resolveJs(id,saved)
      else{
       if(fresh!=null)updateHistoryControls(fresh)
       plan=fresh?.optJSONObject("plan")?:body
       resolveJs(id,JSONObject().put("ok",true).put("plan",plan)
        .put("can_undo",fresh?.optBoolean("can_undo")?:false).put("can_redo",fresh?.optBoolean("can_redo")?:false)
        .put("bytes",File(root,"site/index.html").takeIf{it.isFile}?.length()?:0))
      }
     }
    }
    "status"->jobs.execute{
     val fresh=nativeJson("plan","{}")
     if(!fresh.optBoolean("ok")){resolveJs(id,JSONObject().put("error",fresh.optString("error",w("m.couldNotReadSaved"))));return@execute}
     val prefs=getPreferences(MODE_PRIVATE)
     val host=readHostStatus()
     val out=JSONObject().put("can_undo",fresh.optBoolean("can_undo")).put("can_redo",fresh.optBoolean("can_redo"))
     val savedPlan=fresh.optJSONObject("plan")
     if(savedPlan!=null){
      out.put("draft",savedPlan)
      out.put("bytes",File(root,"site/index.html").takeIf{it.isFile}?.length()?:0)
     }
     out.put("published",host.optBoolean("hosting"))
     out.put("url",host.optString("url"))
     // With a short name, that is the address the owner sees and shares.
     val named=shownUrl()
     out.put("host",hostView())
     out.put("names",Hosts.mine(File(root)).optBoolean("names",true))
     out.put("public_url",host.optString("public_url").let{if(named!=null&&it.contains("/s/"))named else it})
     out.put("public_address",named?:publicAddress().orEmpty())
     out.put("visitors",host.optInt("visitors"))
     out.put("bytes_served",host.optLong("bytes_served"))
     out.put("uptime_secs",host.optLong("uptime_secs"))
     out.put("hosting",host.optBoolean("hosting"))
     out.put("sequence",File(root,"sequence").takeIf{it.isFile}?.readText()?.trim()?.toLongOrNull()?:0)
     // Published once, but taken off the internet (or started new) since: nothing is served until it is published again.
     out.put("down",File(root,"taken-down").isFile)
     // changed: visitors get this site and the working copy differs from what they get (Publish changes puts it online).
     out.put("changed",fresh.optBoolean("changed"))
     // Sites kept by Start new; new_site: the site being edited is not yet the one visitors see.
     nativeJson("earlier","{}").let{out.put("earlier",it.optJSONArray("earlier")?:org.json.JSONArray()).put("earlier_online",it.optBoolean("kept_online"))}
     out.put("new_site",File(root,"new-site").isFile)
     // When the site was last changed (seconds), so a backup file older than that is said to be.
     out.put("changed_at",File(root,"last-plan.json").takeIf{it.isFile}?.lastModified()?.div(1000)?:0)
     // The recovery words were shown or a backup file was saved on this phone.
     out.put("backedUp",prefs.getLong("backup_words",0)>0||prefs.getLong("backup_file",0)>0)
     out.put("prefs",JSONObject().put("address",prefs.getString("address","")).put("visibility",prefs.getString("visibility","public")).put("keep_awake",keepAwake))
     out.put("nano",nanoReady==true)
     // What Publish is going to ask Android for, so the screen can say why first.
     out.put("ask_battery",keepAwake&&!(getSystemService(POWER_SERVICE) as android.os.PowerManager).isIgnoringBatteryOptimizations(packageName))
     out.put("ask_notify",Build.VERSION.SDK_INT>=33&&checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=android.content.pm.PackageManager.PERMISSION_GRANTED)
     File(root,"stats.json").takeIf{it.isFile}?.let{try{out.put("stats",JSONObject(it.readText()))}catch(_:Exception){}}
     out.put("guests",GuestInbox.list(File(root)))
     out.put("knocks",KnockInbox.list(File(root)))
     out.put("blocked",Blocked.list(File(root)))
     out.put("views",ViewLog.recent(File(root)))
     out.put("callbacks",CallbackInbox.list(File(root)))
     out.put("listing",listingNow())
     out.put("away",awayStatus())
     out.put("brought_to",prefs.getString("brought_to","")).put("brought_by",prefs.getString("brought_by","")).put("brought_to_id",prefs.getString("brought_to_id",""))
     // Sites that said they follow this one; the week's own counts; items announced by push still on their way; when the phone last reached the directory.
     out.put("followers",Followers.list(File(root))).put("week",Weekly.view(File(root))).put("announced",KnockService.announced(this@MainActivity))
     // Hearts per post (how many sites gave each one).
     out.put("likes",Likes.counts(File(root))).put("likers",Likes.names(File(root)))
     out.put("registry",host.optString("registry")).put("connected_at",host.optLong("connected_at"))
     // Whether the directory can reach this phone by push while the site is offline (a Firebase token was given to it).
     out.put("push",File(root,"push-token").let{it.isFile&&it.length()>0})
     out.put("backup",JSONObject().put("words",prefs.getLong("backup_words",0)).put("file",prefs.getLong("backup_file",0)))
     resolveJs(id,out)
    }
    // `restore`: "Put my site back online" serves the copy kept when it was taken off (what visitors last saw); edits since stay unpublished.
    "publish"->runOnUiThread{
     val restore=params.optBoolean("restore")&&File(root,"taken-down").isFile&&File(root,"live/manifest.json").isFile&&!File(root,"live/.from").isFile
     File(root,"taken-down").delete();publishForShell(id,params,restore)
    }
    // Whether visitors get this site and whether the working copy differs from it, after an edit.
    "served"->jobs.execute{val r=nativeJson("served","{}");r.remove("plan");resolveJs(id,r)}
    "hostAsk"->jobs.execute{resolveJs(id,hostAsk(params.optString("host").ifEmpty{Hosts.here(File(root))}).put("view",hostView()))}
    "hostMove"->jobs.execute{resolveJs(id,hostMove(params.optString("host")))}
    "domainSet"->jobs.execute{resolveJs(id,domainSet(params.optString("domain")))}
    "claimName"->jobs.execute{resolveJs(id,claimName(params.optString("name")))}
    "guestSign"->jobs.execute{resolveJs(id,guestSign(params.optString("site"),params.optString("text")))}
    "broughtSign"->jobs.execute{resolveJs(id,broughtSign(params.optString("by")))}
    "knockSign"->jobs.execute{resolveJs(id,knockSign(params.optString("site"),params.optString("kind"),params.optString("post")))}
    // A friend's site in the Friends block on the home page (a links section), published again if the site is.
    "friendsAdd"->jobs.execute{finishGuestbook(id,friendsAdd(params.optString("title"),params.optString("link"),params.optString("id")))}
    "report"->jobs.execute{resolveJs(id,reportSite(params.optString("site"),params.optString("reason"),params.optString("note")))}
    "block"->jobs.execute{Blocked.add(File(root),params.optString("site"),params.optString("name"));resolveJs(id,blockLists())}
    "unblock"->jobs.execute{Blocked.remove(File(root),params.optString("site"));resolveJs(id,blockLists())}
    "following"->jobs.execute{resolveJs(id,Following.view(File(root)))}
    // What other sites call themselves (brought, knocked, followed), from their feeds, kept a week: never a raw address on screen.
    "siteTitles"->jobs.execute{
     val ids=params.optJSONArray("ids");val now=System.currentTimeMillis()/1000;val titles=JSONObject()
     (0 until minOf(ids?.length()?:0,10)).map{ids!!.optString(it)}.filter{Regex("[0-9a-f]{64}").matches(it)}.forEach{titles.put(it,Following.title(File(root),it,now,Following::get))}
     resolveJs(id,JSONObject().put("titles",titles))
    }
    // `asked`: the owner tapped Refresh, so a site read five minutes ago is read again.
    "followingRefresh"->jobs.execute{resolveJs(id,Following.check(File(root),System.currentTimeMillis()/1000,Following::get,KnockService::thumb,if(params.optBoolean("asked"))Following.ASKED else Following.EVERY))}
    // The dashboard showed these kinds of news: their notifications are cleared.
    "noticesSeen"->{
     val kinds=params.optJSONArray("kinds")
     KnockService.seen(this@MainActivity,(0 until (kinds?.length()?:0)).map{kinds!!.optString(it)})
     resolveJs(id,JSONObject().put("ok",true))
    }
    "followingAdd"->jobs.execute{resolveJs(id,followAdd(params.optString("address")))}
    "followingRemove"->jobs.execute{resolveJs(id,Following.unfollow(File(root),params.optString("id")))}
    "callbackDelete"->jobs.execute{
     CallbackInbox.remove(File(root),params.optString("id"))
     resolveJs(id,JSONObject().put("ok",true).put("callbacks",CallbackInbox.list(File(root))))
    }
    // A request put under Done by mistake goes back to the waiting ones (a new id; the screen moves its marks over).
    "callbackRestore"->jobs.execute{
     val ok=CallbackInbox.add(File(root),params)
     val all=CallbackInbox.list(File(root))
     resolveJs(id,JSONObject().put("ok",ok).put("callbacks",all).apply{if(ok&&all.length()>0)put("id",all.getJSONObject(all.length()-1).optString("id"))})
    }
    "knockDismiss"->jobs.execute{
     KnockInbox.remove(File(root),params.optString("id"))
     resolveJs(id,JSONObject().put("ok",true).put("knocks",KnockInbox.list(File(root))))
    }
    "awaySet"->jobs.execute{resolveJs(id,awaySet(params))}
    "listingSet"->jobs.execute{resolveJs(id,listingSet(params))}
    "nameFree"->jobs.execute{resolveJs(id,nameFree(params.optString("name")))}
    "identity"->jobs.execute{resolveJs(id,nativeJson("identity","{}"))}
    "dictate"->runOnUiThread{dictateWaiter=id;dictate()}
    // The app's language from its menu ('' = the phone's), kept for notifications and messages while the app is closed.
    "language"->{I18n.choose(this@MainActivity,params.optString("lang"));resolveJs(id,JSONObject().put("ok",true).put("lang",I18n.lang(this@MainActivity)))}
    "copy"->runOnUiThread{
     val text=params.optString("text")
     (getSystemService(CLIPBOARD_SERVICE) as android.content.ClipboardManager).setPrimaryClip(android.content.ClipData.newPlainText("PocketWeb",text))
     resolveJs(id,JSONObject().put("ok",true))
    }
    "share"->runOnUiThread{
     val text=params.optString("text")
     try{startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).apply{type="text/plain";putExtra(Intent.EXTRA_TEXT,text)},w("m.shareYourSite")))}catch(_:Exception){}
     resolveJs(id,JSONObject().put("ok",true))
    }
    "shareImage"->runOnUiThread{
     // The poster PNG (base64 from the web view canvas) goes to the cache folder; PosterProvider hands it to the chosen app.
     try{
      File(cacheDir,"poster.png").writeBytes(android.util.Base64.decode(params.optString("png"),android.util.Base64.DEFAULT))
      val uri=Uri.parse("content://$packageName.poster/poster.png")
      startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).apply{type="image/png";putExtra(Intent.EXTRA_STREAM,uri);putExtra(Intent.EXTRA_TEXT,params.optString("text"));clipData=android.content.ClipData.newRawUri("",uri);addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)},w("m.shareYourPoster")))
     }catch(_:Exception){}
     resolveJs(id,JSONObject().put("ok",true))
    }
    "open"->runOnUiThread{
     try{startActivity(Intent(Intent.ACTION_VIEW,Uri.parse(params.optString("url"))))}catch(e:Exception){
      resolveJs(id,JSONObject().put("error",e.message?:w("m.noBrowser")));return@runOnUiThread
     }
     resolveJs(id,JSONObject().put("ok",true))
    }
    "setKeepAwake"->runOnUiThread{
     keepAwake=params.optBoolean("on",true)
     getPreferences(MODE_PRIVATE).edit().putBoolean("keep_awake",keepAwake).apply()
     resolveJs(id,JSONObject().put("ok",true).put("keep_awake",keepAwake).put("background",keepAwake).put("message",if(keepAwake)w("m.thisPhoneStaysAwake") else w("m.hostingPausesWhenThe")))
    }
    "theme"->jobs.execute{
     val patched=nativeJson("patch",JSONObject().put("schema","pocketweb.patch.v1").put("theme",params.optString("theme","warm")).toString())
     val fresh=if(patched.has("error"))patched else nativeJson("plan","{}")
     runOnUiThread{
      if(fresh.has("error")&&fresh.optJSONObject("plan")==null)resolveJs(id,fresh)
      else{
       plan=fresh.optJSONObject("plan")?:plan
       resolveJs(id,JSONObject().put("ok",true).put("plan",plan?:JSONObject()))
      }
     }
    }
    "undo","redo"->jobs.execute{
     val step=nativeJson(method,"{}")
     val fresh=nativeJson("plan","{}")
     runOnUiThread{
      plan=fresh.optJSONObject("plan")
      val out=if(step.has("error"))step else JSONObject().put("ok",true)
      if(plan!=null)out.put("plan",plan)
      out.put("can_undo",fresh.optBoolean("can_undo")).put("can_redo",fresh.optBoolean("can_redo"))
      updateHistoryControls(fresh)
      resolveJs(id,out)
     }
    }
    "clear"->jobs.execute{
     val cleared=nativeJson("clear","{}")
     runOnUiThread{
      // Start new keeps the old site: online ones stay served (from the frozen copy) until the new one is published.
      if(!cleared.has("error")){plan=null;historyCanUndo=false;historyCanRedo=false;File(root,"views.json").delete()}
      resolveJs(id,if(cleared.has("error"))cleared else cleared.put("ok",true))
     }
    }
    // An earlier site (kept by Start new) becomes the one being edited again; the current one takes its place.
    "bringBack"->jobs.execute{
     val back=nativeJson("bring_back",JSONObject().put("id",params.optString("id")).toString())
     val fresh=if(back.has("error"))back else nativeJson("plan","{}")
     runOnUiThread{
      if(back.has("error"))resolveJs(id,back)
      else{plan=fresh.optJSONObject("plan");updateHistoryControls(fresh)
       resolveJs(id,back.put("ok",true).put("plan",plan?:JSONObject()).put("can_undo",fresh.optBoolean("can_undo")).put("can_redo",fresh.optBoolean("can_redo")))}
     }
    }
    "settings"->runOnUiThread{settings();resolveJs(id,JSONObject().put("ok",true))}
    // "If you lose your phone" in the page menu: the same recovery steps as in Settings.
    "recovery"->runOnUiThread{
     when(params.optString("action")){
      "words"->showRecoveryPhrase()
      "save"->try{@Suppress("DEPRECATION") startActivityForResult(Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/zip").putExtra(Intent.EXTRA_TITLE,"pocketweb-backup.zip"),231)}catch(_:Exception){alert(w("m.noPlaceToSave"))}
      "restore-words"->askRecoveryPhrase()
      "restore-file"->try{@Suppress("DEPRECATION") startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"),232)}catch(_:Exception){alert(w("m.noFilePickerWas"))}
     }
     resolveJs(id,JSONObject().put("ok",true))
    }
    // Take the site off the internet: hosting stops and does not come back by itself, nothing serves or signs as this site until it
    // is put back online ("taken-down", see servable), and a directory listing is removed. The short name stays. The site's own
    // served copy (live/) is kept, so "Put my site back online" brings back exactly what visitors last saw.
    "unpublish"->jobs.execute{
     // The marker first: hosting tells the directory on its way out, so visitors see "offline for now" and no knock.
     File(root,"taken-down").writeText("")
     runOnUiThread{try{localPublisher.stop()}catch(_:Exception){};stopHosting()}
     if(listingNow().optString("category").isNotEmpty())listingSet(JSONObject().put("category","").put("country","").put("town","").put("line",""))
     File(root,"host-status.json").delete()
     File(root,"site/manifest.json").delete()
     // An earlier site still served while a new one is made goes offline too (it stays on the phone as an earlier site).
     if(File(root,"live/.from").isFile)File(root,"live").deleteRecursively()
     resolveJs(id,JSONObject().put("ok",true))
    }
    "addMedia"->runOnUiThread{
     val kind=params.optString("kind")
     val gallery=kind=="gallery"||params.optBoolean("multiple")
     visualEditor.requestMedia(kind=="video", gallery, params.optString("slug"), kind,
       params.optInt("insertAt",-1).takeIf{it>=0}, params.optString("field"))
     resolveJs(id,JSONObject().put("ok",true).put("message",when{
      kind=="video"->w("m.chooseAVideoOn")
      gallery->w("m.chooseOneOrMore")
      else->w("m.chooseAPhotoOn")
     }))
    }
    "pickPost"->runOnUiThread{visualEditor.requestPost();resolveJs(id,JSONObject().put("ok",true))}
    "takePost"->runOnUiThread{
     resolveJs(id,JSONObject().put("images",JSONArray(postPhotos.filter{it.endsWith(".jpg")})).put("video",postPhotos.firstOrNull{it.endsWith(".mp4")}?:"").put("sign",signSite).put("knock",knockSite).put("follow",followSite).put("open",openItem))
     postPhotos=emptyList();signSite="";knockSite="";followSite="";openItem=""
    }
    "dropPost"->jobs.execute{
     val images=params.optJSONArray("images")
     for(i in 0 until (images?.length()?:0)){
      val name=images!!.optString(i)
      if(name.matches(Regex("media/[0-9a-f]{32}\\.jpg")))File(root,"site/$name").delete()
     }
     val clip=params.optString("video")
     if(clip.matches(Regex("media/[0-9a-f]{32}\\.mp4")))File(root,"site/$clip").delete()
     resolveJs(id,JSONObject().put("ok",true))
    }
    "post"->jobs.execute{
     val result=nativeJson("post",params.toString())
     // The engine put the post (and only the post) online when visitors get this site.
     if(result.optBoolean("online"))siteChanged()
     val fresh=if(result.has("error"))result else nativeJson("plan","{}")
     runOnUiThread{
      if(fresh.has("error")&&fresh.optJSONObject("plan")==null)resolveJs(id,fresh)
      else{
       plan=fresh.optJSONObject("plan")?:plan
       updateHistoryControls(fresh)
       resolveJs(id,JSONObject().put("ok",true).put("plan",plan?:JSONObject()).put("slug",result.optString("slug")).put("online",result.optBoolean("online")).put("new_page",result.optString("new_page"))
        .put("can_undo",fresh.optBoolean("can_undo")).put("can_redo",fresh.optBoolean("can_redo")))
      }
     }
    }
    "guestbookSet"->jobs.execute{finishGuestbook(id,nativeJson("guestbook",JSONObject().put("on",params.optBoolean("on")).toString()))}
    "guestbookApprove"->jobs.execute{
     val note=GuestInbox.find(File(root),params.optString("id"))
     if(note==null){resolveJs(id,JSONObject().put("error",w("m.thatNoteIsGone")));return@execute}
     val own=publicAddress()?.substringAfter("/s/")?.trimEnd('/').orEmpty()
     val result=nativeJson("guestbook-add",JSONObject().put("public_key",note.optString("public_key")).put("host",note.optString("host",Hosts.PARTY)).put("site",own).put("issued",note.optLong("issued")).put("name",note.optString("name")).put("text",note.optString("text")).put("signature",note.optString("signature")).put("link",note.optString("link")).put("at",note.optLong("at")).toString())
     if(!result.has("error"))GuestInbox.remove(File(root),note.optString("id"))
     finishGuestbook(id,result)
    }
    "guestbookDelete"->jobs.execute{
     GuestInbox.remove(File(root),params.optString("id"))
     resolveJs(id,JSONObject().put("ok",true).put("guests",GuestInbox.list(File(root))))
    }
    "structure"->jobs.execute{
     val result=nativeJson("structure",params.toString())
     val fresh=if(result.has("error"))result else nativeJson("plan","{}")
     runOnUiThread{
      if(fresh.has("error")&&fresh.optJSONObject("plan")==null)resolveJs(id,fresh)
      else{
       plan=fresh.optJSONObject("plan")?:plan
       val out=JSONObject().put("ok",true).put("plan",plan?:JSONObject())
         .put("can_undo",fresh.optBoolean("can_undo")).put("can_redo",fresh.optBoolean("can_redo"))
        updateHistoryControls(fresh)
       resolveJs(id,out)
       pushPlanToShell()
      }
     }
    }
    "engine"->resolveJs(id,JSONObject().put("nano",nanoReady==true).put("engine",lastEngine))
    // Whether a build would be written by a model, and whether this phone could download one.
    "models"->scope.launch{
     val chosen=provider
     val remote=cloudModel(chosen)
     var nano="none"
     if(chosen !in CloudModels.names&&!runningOnEmulator()){
      nano=try{
       withTimeoutOrNull(6_000L){withContext(Dispatchers.IO){
        val model=Generation.getClient()
        try{when(model.checkStatus()){
         FeatureStatus.AVAILABLE->"ready"
         FeatureStatus.DOWNLOADABLE,FeatureStatus.DOWNLOADING->"download"
         else->"none"
        }}finally{model.close()}
       }}?:"none"
      }catch(cancel:CancellationException){throw cancel}
       catch(_:Exception){"none"}
     }
     val open=LocalModelHost.state(this@MainActivity)
     val writer=LocalModel.choose(chosen,nano=="ready",open=="ready",remote.ready)
     val ready=writer !in setOf("none","template")
     // open: none (this phone cannot run it), download, downloading (with openPercent) or ready.
     resolveJs(id,JSONObject().put("ready",ready).put("engine",if(writer=="cloud")remote.provider else if(ready)writer else "basic").put("nano",nano).put("open",open).put("openPercent",LocalModelHost.percent(this@MainActivity)))
    }
    else->resolveJs(id,JSONObject().put("error","Unknown action"))
   }
  }
 }
 companion object{
  init{System.loadLibrary("pocketweb_mobile_core")}
 }
}
