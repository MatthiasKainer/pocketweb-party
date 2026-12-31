package dev.pocketweb.app

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class CloudModelsTest {
    private fun failure(m:CloudModel,status:Int,raw:String):String=
        try{CloudModels.text(m,status,raw);fail("expected a failure");""}catch(e:IllegalStateException){e.message.orEmpty()}

    @Test fun geminiKeepsItsRequestAndAnswer(){
        val m=CloudModel("cloud","g-key")
        val r=CloudModels.request(m,"Make it blue",false)
        assertEquals("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",r.url)
        assertEquals(mapOf("x-goog-api-key" to "g-key"),r.headers)
        assertEquals("Make it blue",r.body.getJSONArray("contents").getJSONObject(0).getJSONArray("parts").getJSONObject(0).getString("text"))
        assertEquals("application/json",r.body.getJSONObject("generationConfig").getString("responseMimeType"))
        assertEquals("text/plain",CloudModels.request(m,"Write",true).body.getJSONObject("generationConfig").getString("responseMimeType"))
        assertEquals("{\"a\":1}",CloudModels.text(m,200,"""{"candidates":[{"finishReason":"STOP","content":{"parts":[{"text":"{\"a\":1}"}]}}]}"""))
        assertTrue(failure(m,200,"""{"candidates":[{"finishReason":"MAX_TOKENS"}]}""").contains("MAX_TOKENS"))
    }
    @Test fun claudeUsesTheMessagesApi(){
        val m=CloudModel("claude","sk-ant-test")
        val r=CloudModels.request(m,"Make it blue",false)
        assertEquals("https://api.anthropic.com/v1/messages",r.url)
        assertEquals(mapOf("x-api-key" to "sk-ant-test","anthropic-version" to "2026-10-21"),r.headers)
        assertEquals("claude-opus-5-5",r.body.getString("model"))
        assertTrue(r.body.getInt("max_tokens")>0)
        assertTrue(r.body.getString("system").startsWith(PocketWebContext.SYSTEM))
        val message=r.body.getJSONArray("messages").getJSONObject(0)
        assertEquals("user",message.getString("role"))
        assertEquals("Make it blue",message.getString("content"))
        assertEquals("claude-haiku-5-5",CloudModels.request(m.copy(model="claude-haiku-5-5"),"x",true).body.getString("model"))
    }
    @Test fun claudeAnswerSkipsThinkingBlocks(){
        val m=CloudModel("claude","k")
        val raw="""{"type":"message","role":"assistant","content":[{"type":"thinking","thinking":"","signature":"s"},{"type":"text","text":"{\"value\":"},{"type":"text","text":"\"Hi\"}"}],"stop_reason":"end_turn"}"""
        assertEquals("{\"value\":\"Hi\"}",CloudModels.text(m,200,raw))
        assertTrue(failure(m,200,"""{"content":[],"stop_reason":"refusal","stop_details":{"type":"refusal","category":null}}""").contains("declined"))
        assertTrue(failure(m,200,"""{"content":[{"type":"text","text":"{"}],"stop_reason":"max_tokens"}""").contains("smaller"))
        assertEquals("Claude returned no text.",failure(m,200,"""{"content":[],"stop_reason":"end_turn"}"""))
    }
    @Test fun openAiOpenRouterAndOllamaShareOneRequestShape(){
        val openai=CloudModels.request(CloudModel("openai","sk-o"),"Make it blue",false)
        assertEquals("https://api.openai.com/v1/chat/completions",openai.url)
        assertEquals(mapOf("Authorization" to "Bearer sk-o"),openai.headers)
        assertEquals("gpt-6.2-sol",openai.body.getString("model"))
        assertEquals("json_object",openai.body.getJSONObject("response_format").getString("type"))
        val messages=openai.body.getJSONArray("messages")
        assertEquals("system",messages.getJSONObject(0).getString("role"))
        assertEquals("user",messages.getJSONObject(1).getString("role"))
        assertEquals("Make it blue",messages.getJSONObject(1).getString("content"))
        assertFalse(CloudModels.request(CloudModel("openai","sk-o"),"Write",true).body.has("response_format"))

        val router=CloudModels.request(CloudModel("openrouter","sk-or"),"x",false)
        assertEquals("https://openrouter.ai/api/v1/chat/completions",router.url)
        assertEquals(mapOf("Authorization" to "Bearer sk-or"),router.headers)
        assertEquals("openai/gpt-6.2-sol",router.body.getString("model"))

        val ollama=CloudModels.request(CloudModel("ollama",model="llama3.2",baseUrl="http://192.168.1.20:11434/"),"x",false)
        assertEquals("http://192.168.1.20:11434/v1/chat/completions",ollama.url)
        assertTrue(ollama.headers.isEmpty())
        assertEquals("llama3.2",ollama.body.getString("model"))
        assertEquals("http://192.168.1.20:11434/v1/chat/completions",CloudModels.request(CloudModel("ollama",baseUrl="192.168.1.20:11434"),"x",false).url)
    }
    @Test fun aKeyOnlyTravelsInItsOwnProvidersHeader(){
        for(provider in CloudModels.names.keys){
            val r=CloudModels.request(CloudModel(provider,"SECRET",baseUrl="http://host:11434"),"x",false)
            assertFalse(provider,r.url.contains("SECRET"))
            assertFalse(provider,r.body.toString().contains("SECRET"))
            assertEquals(provider,provider!="ollama",r.headers.values.any{it.contains("SECRET")})
        }
    }
    @Test fun chatCompletionAnswerIsRead(){
        val m=CloudModel("openai","k")
        assertEquals("{\"a\":1}",CloudModels.text(m,200,"""{"choices":[{"index":0,"message":{"role":"assistant","content":"{\"a\":1}","refusal":null},"finish_reason":"stop"}]}"""))
        assertTrue(failure(m,200,"""{"choices":[{"message":{"content":"{"},"finish_reason":"length"}]}""").contains("smaller"))
        assertTrue(failure(m,200,"""{"choices":[{"message":{"content":null,"refusal":"I can't help with that."},"finish_reason":"stop"}]}""").contains("I can't help with that."))
        assertEquals("OpenAI returned no text.",failure(m,200,"""{"choices":[{"message":{"content":null},"finish_reason":"stop"}]}"""))
        assertEquals("OpenRouter could not answer: Provider returned error",failure(CloudModel("openrouter","k"),200,"""{"error":{"code":502,"message":"Provider returned error"}}"""))
    }
    @Test fun providerErrorsBecomeSentences(){
        assertEquals("Claude did not accept the API key. Check it in Settings.",
            failure(CloudModel("claude","bad"),401,"""{"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}"""))
        assertEquals("OpenAI does not know the model \"gpt-nope\". Check the model name in Settings.",
            failure(CloudModel("openai","k","gpt-nope"),404,"""{"error":{"message":"The model `gpt-nope` does not exist","type":"invalid_request_error","code":"model_not_found"}}"""))
        assertEquals("Ollama does not know the model \"gpt-oss:20b\". Check the model name in Settings.",
            failure(CloudModel("ollama",baseUrl="http://h:11434"),404,"""{"error":{"message":"model \"gpt-oss:20b\" not found, try pulling it first","type":"api_error"}}"""))
        assertTrue(failure(CloudModel("openrouter","k"),402,"""{"error":{"code":402,"message":"Insufficient credits"}}""").contains("out of credit"))
        assertEquals("Claude has a problem right now (HTTP 529: Overloaded). Try again in a moment.",failure(CloudModel("claude","k"),529,"""{"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}"""))
        assertEquals("Ollama has a problem right now (HTTP 500: boom). Try again in a moment.",failure(CloudModel("ollama",baseUrl="http://h:11434"),500,"""{"error":"boom"}"""))
        assertEquals("OpenAI has a problem right now (HTTP 502). Try again in a moment.",failure(CloudModel("openai","k"),502,"<html>Bad gateway</html>"))
        val bad=failure(CloudModel("openai","SECRET"),401,"{}")
        assertFalse(bad.contains("SECRET"))
    }
    @Test fun readyNeedsAKeyOrAnOllamaAddress(){
        assertFalse(CloudModel("claude").ready)
        assertTrue(CloudModel("claude","k").ready)
        assertFalse(CloudModel("ollama").ready)
        assertTrue(CloudModel("ollama",baseUrl="http://192.168.1.20:11434").ready)
    }
}
