package dev.pocketweb.app

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class ContentWriterTest {
    private val draft=JSONObject("""{"collection":"Blog","content_type":"blog-post","title":"The open web is ending","parent":"blog","intro":"","sections":[]}""")
    private val brief=JSONArray("""[{"question":"What should it be about?","answer":"How AI changes the open web and how PocketWeb helps."},{"question":"How should it start?","answer":"A story"},{"question":"What is the main idea?","answer":"People handed control of their data to corporations."},{"question":"How should it end?","answer":"Upbeat"}]""")
    private val prose="""
# The open web is ending

Imagine opening a familiar website one morning and discovering that the words you once shared now live behind someone else's login. That small moment captures a larger shift in the web.

## Taking back our corner of the internet

We traded ownership for convenience. As AI becomes another layer between readers and creators, that trade deserves a second look.

PocketWeb offers a different starting point: publishing a website from the device already in your pocket. A more independent web begins with one small site at a time.
""".trimIndent()
    @Test fun wholeBriefProducesAnArticleNotAnInterviewTranscript() {
        val prompt=ContentWriter.prompt(draft,brief,JSONObject().put("title","Portfolio"))
        assertTrue(prompt.contains("A story"))
        assertTrue(prompt.contains("Upbeat"))
        assertTrue(prompt.contains("ENTIRE conversation"))
        assertTrue(prompt.contains("NOT JSON"))
        val article=ContentWriter.article(prose,draft,brief)
        assertEquals("The open web is ending",article.getString("title"))
        assertEquals("blog",article.getString("parent"))
        assertTrue(article.getString("intro").startsWith("Imagine opening"))
        val sections=article.getJSONArray("sections")
        assertEquals(1,sections.length())
        assertEquals("Taking back our corner of the internet",sections.getJSONObject(0).getString("title"))
        assertEquals("prose",sections.getJSONObject(0).getString("kind"))
        assertTrue(sections.getJSONObject(0).getString("text").contains("PocketWeb"))
        assertFalse(article.toString().contains("Main story"))
    }
    @Test fun incompleteOrEchoedBriefCannotBecomeAnArticle(){
        for(raw in listOf("A story","Upbeat","{\"text\":\"A story\"}","# Title\n\n## Opening\nA story\n\n## Main story\nData\n\n## Takeaway\nUpbeat")){
            assertThrows(IllegalArgumentException::class.java){ContentWriter.article(raw,draft,brief)}
        }
        val copy=JSONObject(draft.toString()).put("title","")
        assertEquals("The open web is ending",ContentWriter.article(prose,copy,brief).getString("title"))
        assertEquals("How did you decide to publish independently?",ContentWriter.question("How did you decide to publish independently?","Fallback?"))
        assertEquals("Fallback?",ContentWriter.question("{}", "Fallback?"))
    }
    @Test fun reportedBlackGrayRequestAndLegacySoftFieldAreAccepted(){
        val plan=JSONObject("""{"title":"Site","pages":[{"slug":"home","title":"Home"},{"slug":"blog","title":"Blog"}]}""")
        val calls=DirectEdits.palette("I want this webpage to be black/gray, not light",plan,"blog")!!
        assertEquals("page:blog",calls.getJSONObject(0).getString("scope"))
        assertEquals("#000000",calls.getJSONObject(0).getString("background"))
        val reply=ToolEditPlanner.reply(JSONObject("""{"tools":[{"tool":"set_palette","scope":"site","background":"black","card":"#333","soft":"#444444"}],"done":true}"""))
        val call=reply.tools.getJSONObject(0)
        assertFalse(call.has("soft"))
        assertEquals("#444444",call.getString("secondary"))
        assertEquals("#333333",call.getString("card"))
        assertEquals("#000000",call.getString("background"))
    }
}
