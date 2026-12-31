package dev.pocketweb.app

import org.json.JSONArray
import org.json.JSONObject

/** One cloud model connected in Settings. The key is only ever sent to this provider's own address. */
internal data class CloudModel(val provider:String,val key:String="",val model:String="",val baseUrl:String=""){
 val name:String get()=CloudModels.names.getValue(provider)
 val modelId:String get()=model.ifBlank{CloudModels.defaults.getValue(provider)}
 val ready:Boolean get()=if(provider=="ollama")baseUrl.isNotBlank() else key.isNotBlank()
 val missing:String get()=if(provider=="ollama")I18n.now("c.ollamaMissing") else I18n.now("c.keyMissing","name" to name)
}
internal data class CloudRequest(val url:String,val headers:Map<String,String>,val body:JSONObject)
/** Builds the request and reads the answer for every cloud provider; the caller only does the HTTP call. */
internal object CloudModels{
 val names=linkedMapOf("cloud" to "Gemini","claude" to "Claude","openai" to "OpenAI","openrouter" to "OpenRouter","ollama" to "Ollama")
 val defaults=mapOf("cloud" to "gemini-2.5-flash","claude" to "claude-opus-5-5","openai" to "gpt-6.2-sol","openrouter" to "openai/gpt-6.2-sol","ollama" to "gpt-oss:20b")
 /** Where a person gets a key for each provider. */
 val keyPages=mapOf("cloud" to "aistudio.google.com/apikey","claude" to "console.anthropic.com/settings/keys","openai" to "platform.openai.com/api-keys","openrouter" to "openrouter.ai/keys")
 private fun system(prose:Boolean)=PocketWebContext.SYSTEM+if(prose)"" else "\nReply with one JSON object and nothing else."
 private fun ollamaBase(m:CloudModel)=m.baseUrl.trim().trimEnd('/').let{if(it.contains("://"))it else "http://"+it}
 fun request(m:CloudModel,text:String,prose:Boolean):CloudRequest=when(m.provider){
  "cloud"->CloudRequest("https://generativelanguage.googleapis.com/v1beta/models/"+m.modelId+":generateContent",mapOf("x-goog-api-key" to m.key),
   JSONObject().put("contents",JSONArray().put(JSONObject().put("parts",JSONArray().put(JSONObject().put("text",text)))))
    .put("systemInstruction",JSONObject().put("parts",JSONArray().put(JSONObject().put("text",PocketWebContext.SYSTEM))))
    .put("generationConfig",JSONObject().put("responseMimeType",if(prose)"text/plain" else "application/json")))
  "claude"->CloudRequest("https://api.anthropic.com/v1/messages",mapOf("x-api-key" to m.key,"anthropic-version" to "2026-10-21"),
   JSONObject().put("model",m.modelId).put("max_tokens",16000).put("system",system(prose))
    .put("messages",JSONArray().put(JSONObject().put("role","user").put("content",text))))
  else->{
   val body=JSONObject().put("model",m.modelId).put("messages",JSONArray()
    .put(JSONObject().put("role","system").put("content",system(prose)))
    .put(JSONObject().put("role","user").put("content",text)))
   if(!prose)body.put("response_format",JSONObject().put("type","json_object"))
   when(m.provider){
    "openai"->CloudRequest("https://api.openai.com/v1/chat/completions",mapOf("Authorization" to "Bearer "+m.key),body)
    "openrouter"->CloudRequest("https://openrouter.ai/api/v1/chat/completions",mapOf("Authorization" to "Bearer "+m.key),body)
    else->CloudRequest(ollamaBase(m)+"/v1/chat/completions",emptyMap(),body)
   }
  }
 }
 fun text(m:CloudModel,status:Int,raw:String):String{
  if(status !in 200..299)throw failure(m,status,raw)
  val response=JSONObject(raw)
  val text=when(m.provider){
   "cloud"->{
    val candidate=response.optJSONArray("candidates")?.optJSONObject(0)
    val reason=candidate?.optString("finishReason").orEmpty()
    if(reason.isNotBlank()&&reason!="STOP")throw IllegalStateException(I18n.now("c.geminiEnded","reason" to reason))
    candidate?.optJSONObject("content")?.optJSONArray("parts")?.optJSONObject(0)?.optString("text")?.takeIf{it.isNotBlank()}
     ?:throw IllegalStateException(response.optJSONObject("promptFeedback")?.optString("blockReason")?.takeIf{it.isNotBlank()}?.let{I18n.now("c.declined","name" to m.name,"why" to it)}?:I18n.now("c.noText","name" to m.name))
   }
   "claude"->{
    when(response.optString("stop_reason")){
     "refusal"->throw IllegalStateException(I18n.now("cm.claudeDeclinedThisRequest"))
     "max_tokens"->throw IllegalStateException(I18n.now("cm.claudeEndedTheResponse"))
    }
    val content=response.optJSONArray("content")?:JSONArray()
    (0 until content.length()).map{content.getJSONObject(it)}.filter{it.optString("type")=="text"}.joinToString(""){it.optString("text")}
   }
   else->{
    // OpenRouter can report a failure inside a 200 answer.
    if(response.has("error"))throw failure(m,status,raw)
    val choice=response.optJSONArray("choices")?.optJSONObject(0)
    val reason=choice?.optString("finish_reason").orEmpty()
    if(reason=="length"||reason=="content_filter")throw IllegalStateException(I18n.now("c.ended","name" to m.name,"reason" to reason))
    val message=choice?.optJSONObject("message")
    val refusal=message?.opt("refusal") as? String
    if(!refusal.isNullOrBlank())throw IllegalStateException(I18n.now("c.declined","name" to m.name,"why" to refusal.take(200)))
    (message?.opt("content") as? String).orEmpty()
   }
  }
  return text.takeIf{it.isNotBlank()}?:throw IllegalStateException(I18n.now("c.noText","name" to m.name))
 }
 private fun failure(m:CloudModel,status:Int,raw:String):IllegalStateException{
  val error=try{JSONObject(raw).opt("error")}catch(_:Exception){null}
  val detail=((error as? JSONObject)?.opt("message") as? String ?: error as? String).orEmpty().take(200)
  return IllegalStateException(when(status){
   401->I18n.now("c.badKey","name" to m.name)
   404->I18n.now("c.unknownModel","name" to m.name,"model" to m.modelId)
   402,429->I18n.now("c.limited","name" to m.name)
   else->if(status>=500)I18n.now("c.trouble","name" to m.name,"status" to "HTTP "+status,"why" to if(detail.isBlank())"" else ": "+detail) else I18n.now("c.refused","name" to m.name,"why" to detail.ifBlank{"HTTP "+status})
  })
 }
}
