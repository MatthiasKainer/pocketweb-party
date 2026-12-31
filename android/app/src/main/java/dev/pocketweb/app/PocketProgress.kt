package dev.pocketweb.app

import android.app.Activity
import android.app.Dialog
import android.content.res.Configuration
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.WindowManager
import android.widget.*

/**
 * Show immediately, before invoking the model. Actual phase and per-task
 * statuses are distinct from decorative jokes, which do not claim real work.
 */
internal class PocketProgress(
 private val activity:Activity,
 private val prompt:String,
 private val cancel:()->Unit
){
 companion object {
  private val waitingMessages=listOf(
   "Inventing JavaScript",
   "Removing the IE6 compatibility notice",
   "Asking the div to stay centered",
   "Convincing CSS to behave",
   "Teaching pixels to queue politely",
   "Herding stray semicolons",
   "Bribing the border radius",
   "Locating the last missing bracket",
   "Untangling the cascade",
   "Making buttons feel appreciated",
   "Giving headings a pep talk",
   "Checking whether margins have feelings",
   "Organizing the whitespace union",
   "Reassuring nervous hyperlinks",
   "Sending the footer downstairs",
   "Untwisting the flexbox pretzel",
   "Asking the grid for directions",
   "Negotiating with overflow",
   "Sanding down sharp corners",
   "Measuring the distance between pixels",
   "Adjusting imaginary kerning",
   "Petting the responsive breakpoints",
   "Polishing the hover state",
   "Tucking the hero into bed",
   "Refactoring a very small universe",
   "Teaching a form good manners",
   "Searching for the perfect shade of green",
   "Finding an accent color with personality",
   "Matching socks for design tokens",
   "Calibrating the aesthetic compass",
   "Auditioning fonts for the headline",
   "Giving serif letters a tiny moustache",
   "Checking the sans-serif's references",
   "Assembling brave rectangles",
   "Choosing the least suspicious shadow",
   "Ironing the CSS variables",
   "Staging a friendly media query",
   "Chasing a rogue z-index",
   "Restoring peace to the stacking context",
   "Turning coffee into hex codes",
   "Dusting off the HTML5 handbook",
   "Removing a mysterious spacer",
   "Training a link to look clickable",
   "Untying the navigation knot",
   "Drawing a very tiny sitemap",
   "Reassuring the home page",
   "Making the About page less awkward",
   "Praising the Contact page for showing up",
   "Teaching the portfolio to pose",
   "Arranging sections by height",
   "Giving the page a sense of direction",
   "Distributing generous whitespace",
   "Counting exactly one extra pixel",
   "Offering the sidebar a seat",
   "Asking the hero image to smile",
   "Tidying up the invisible boxes",
   "Giving the mobile viewport priority",
   "Pretending to understand the box model",
   "Asking the stylesheet for a second opinion",
   "Forgiving the browser's quirks",
   "Putting semicolons in alphabetical order",
   "Clearing a path through the DOM",
   "Taking a tiny nap between tags",
   "Making content feel at home",
   "Encouraging the headline to be memorable",
   "Testing the patience of a loading spinner",
   "Ensuring the spinner is not lying",
   "Filing a missing-pixel report",
   "Drawing boundaries around enthusiasm",
   "Asking the AI to use fewer adjectives",
   "Promoting the best paragraph",
   "Retiring three unnecessary buzzwords",
   "Looking for the point of the story",
   "Inviting the words to a layout meeting",
   "Trimming an overexcited introduction",
   "Finding a job for the empty section",
   "Putting real words in placeholder boxes",
   "Restoring order to navigation",
   "Checking the links have destinations",
   "Checking the destination has a website",
   "Letting the images keep their pixels",
   "Warming up the local file server",
   "Teaching a video to stay in its lane",
   "Asking autoplay to take the day off",
   "Balancing the visual rhythm",
   "Tuning contrast without a telescope",
   "Measuring readability by the cup",
   "Giving the call to action a purpose",
   "Taking the underline for a walk",
   "Straightening a crooked alignment",
   "Reducing the number of surprises",
   "Making small changes on purpose",
   "Saving the good bits for later",
   "Putting undo on speed dial",
   "Checking redo knows the way back",
   "Keeping every previous draft nearby",
   "Double-checking the site is still yours",
   "Asking the build to be patient",
   "Removing accidental magic",
   "Putting the phone back in charge",
   "Keeping the cloud out of your files",
   "Verifying the manifest's signature",
   "Avoiding the forbidden spinning globe",
   "Publishing absolutely nothing by accident",
   "Sending the footer its final invoice",
   "Thanking the browser for its service",
   "Putting CSS in its happy place",
   "Making sure tomorrow can undo today",
   "Removing one unnecessary exclamation mark",
   "Sorting elements into friendly rows",
   "Offering the favicon a haircut",
   "Keeping the code politely offline",
   "Giving the tab bar a day off",
   "Straightening the page's little collar",
   "Checking the text isn't upside down",
   "Calculating the perfect amount of whimsy",
   "Finishing a strongly typed cup of tea",
   "Putting the finishing commas away",
   "Inviting the design to feel like yours",
   "Putting the final pixel in its place"
  )
 }
 private val night=activity.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK==Configuration.UI_MODE_NIGHT_YES
 private val paper=if(night)Color.rgb(16,28,23) else Color.rgb(247,242,232)
 private val surface=if(night)Color.rgb(29,49,38) else Color.rgb(255,254,250)
 private val ink=if(night)Color.rgb(247,242,232) else Color.rgb(22,61,46)
 private val muted=if(night)Color.rgb(166,187,171) else Color.rgb(105,128,113)
 private val accent=Color.rgb(226,135,90)
 private val handler=Handler(Looper.getMainLooper())
 private var ticker:Runnable?=null
 private var tickIndex=0
 private var dialog:Dialog?=null
 private lateinit var stageLabel:TextView
 private lateinit var stageDetail:TextView
 private lateinit var comedy:TextView
 private lateinit var taskList:LinearLayout
 private lateinit var report:TextView
 private val states=mutableListOf<String>()
 private val labels=mutableListOf<String>()
 private fun dp(n:Int)=(n*activity.resources.displayMetrics.density).toInt()
 private fun bg(color:Int,radius:Int)=GradientDrawable().apply{
  setColor(color);cornerRadius=dp(radius).toFloat()
 }
 private fun text(content:String,size:Float,bold:Boolean=false)=TextView(activity).apply{
  text=content;textSize=size;setTextColor(ink)
  if(bold)setTypeface(Typeface.DEFAULT,Typeface.BOLD)
 }
 fun show(){
  if(dialog?.isShowing==true)return
  val d=Dialog(activity)
  val layout=LinearLayout(activity).apply{
   orientation=LinearLayout.VERTICAL
   background=bg(paper,30)
   setPadding(dp(21),dp(21),dp(21),dp(21))
  }
  val row=LinearLayout(activity).apply{
   orientation=LinearLayout.HORIZONTAL;gravity=Gravity.CENTER_VERTICAL
  }
  row.addView(text("✳  Work started",24f,true),LinearLayout.LayoutParams(0,-2,1f))
  row.addView(Button(activity).apply{
   text="× Cancel";isAllCaps=false
   textSize=12f;setTextColor(ink);background=bg(surface,24)
   setOnClickListener{cancel()}
  },LinearLayout.LayoutParams(dp(98),dp(44)))
  layout.addView(row)
  layout.addView(text("Your site is saved locally. Changes are undoable.",13f).apply{
   setTextColor(muted);setPadding(0,dp(4),0,dp(16))
  })
  val request=LinearLayout(activity).apply{
   orientation=LinearLayout.VERTICAL;background=bg(surface,19)
   setPadding(dp(15),dp(14),dp(15),dp(15))
  }
  request.addView(text("YOUR REQUEST",11f,true).apply{setTextColor(muted)})
  request.addView(text("“"+prompt.take(150)+"”",17f).apply{
   setTypeface(Typeface.SERIF,Typeface.ITALIC);setPadding(0,dp(7),0,0)
  })
  layout.addView(request)
  val work=LinearLayout(activity).apply{
   orientation=LinearLayout.VERTICAL;background=bg(surface,20)
   setPadding(dp(16),dp(16),dp(16),dp(16))
  }
  layout.addView(work,LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(15)})
  stageLabel=text("Preparing your changes…",19f,true)
  work.addView(stageLabel)
  stageDetail=text("Checking which AI is available.",13f).apply{
   setTextColor(muted);setPadding(0,dp(7),0,dp(13))
  }
  work.addView(stageDetail)
  work.addView(ProgressBar(activity,null,android.R.attr.progressBarStyleHorizontal).apply{
   isIndeterminate=true
   indeterminateTintList=ColorStateList.valueOf(accent)
  },LinearLayout.LayoutParams(-1,dp(5)))
  taskList=LinearLayout(activity).apply{orientation=LinearLayout.VERTICAL}
  work.addView(taskList,LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(16)})
  report=text("",13f).apply{setTextColor(muted)}
  work.addView(report)
  val entertainment=LinearLayout(activity).apply{
   orientation=LinearLayout.VERTICAL
   setPadding(dp(8),dp(19),dp(8),dp(2))
  }
  entertainment.addView(text("WHILE WE WAIT …",11f,true).apply{setTextColor(muted)})
  comedy=text(waitingMessages.first(),14f).apply{
   setTextColor(accent);setPadding(0,dp(6),0,0)
   minHeight=dp(49)
  }
  entertainment.addView(comedy)
  layout.addView(entertainment)
  d.setContentView(ScrollView(activity).apply{addView(layout)})
  d.setCancelable(false)
  d.show()
  d.window?.setBackgroundDrawableResource(android.R.color.transparent)
  d.window?.setDimAmount(0.76f)
  d.window?.addFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND)
  d.window?.setLayout(WindowManager.LayoutParams.MATCH_PARENT,WindowManager.LayoutParams.WRAP_CONTENT)
  d.window?.setGravity(Gravity.CENTER)
  dialog=d
  startTicker()
 }
 private fun startTicker(){
  stopTicker()
  val runner=object:Runnable{
   override fun run(){
    if(dialog?.isShowing!=true)return
    tickIndex=(tickIndex+1)%waitingMessages.size
    comedy.text=waitingMessages[tickIndex]
    handler.postDelayed(this,3200L)
   }
  }
  ticker=runner
  handler.postDelayed(runner,3200L)
 }
 private fun stopTicker(){ticker?.let{handler.removeCallbacks(it)};ticker=null}
 fun update(title:String,message:String){
  if(dialog?.isShowing==true){stageLabel.text=title;stageDetail.text=message}
 }
 fun setTasks(names:List<String>){
  labels.clear();labels.addAll(names.take(5))
  states.clear();states.addAll(List(labels.size){"pending"})
  renderTasks()
 }
 fun taskStarted(index:Int){
  if(index in states.indices){states[index]="working";renderTasks()}
 }
 fun taskFinished(index:Int,ok:Boolean,reason:String=""){
  if(index in states.indices){
   states[index]=if(ok)"done" else "skipped"
   renderTasks()
   if(reason.isNotBlank())report.text=reason.take(250)
  }
 }
 private fun renderTasks(){
  if(dialog?.isShowing!=true)return
  taskList.removeAllViews()
  labels.forEachIndexed{index,title->
   val state=states[index]
   val marker=when(state){"done"->"✓";"working"->"◉";"skipped"->"–";else->"○"}
   val row=text(marker+"   "+(index+1)+". "+title,13f,state=="working")
   row.setTextColor(if(state=="done")Color.rgb(52,165,111) else if(state=="skipped")accent else ink)
   row.setPadding(0,dp(4),0,dp(5))
   taskList.addView(row)
  }
 }
 fun close(){
  stopTicker()
  dialog?.dismiss()
  dialog=null
 }
}
