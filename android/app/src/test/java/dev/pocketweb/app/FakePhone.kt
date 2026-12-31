package dev.pocketweb.app

import org.json.JSONObject

/** A phone whose model gives the prepared answers, one after the other. */
internal class FakePhone(vararg answers:String,private val engineDoes:(String,JSONObject)->JSONObject={_,_->JSONObject()}):AgentPhone{
 private val left=ArrayDeque(answers.toList())
 override val engine="fake"
 override val language="en"
 override val vision=false
 override val small=true
 override suspend fun native(action:String,payload:String)=engineDoes(action,JSONObject(payload))
 override suspend fun ask(instruction:String,prose:Boolean,timeoutMs:Long)=left.removeFirst()
 override suspend fun observePhoto(path:String)=error("No image model")
 override fun report(phase:Int,message:String,preview:JSONObject?,page:String?){}
 override fun w(key:String,vararg vars:Pair<String,Any>)=key
 override fun log(message:String,e:Throwable){}
 val asked get()=left.isEmpty()
}
