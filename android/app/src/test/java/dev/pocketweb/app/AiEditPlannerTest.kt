package dev.pocketweb.app

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class AiEditPlannerTest {
    private val plan = JSONObject("""{"title":"Portfolio","pages":[{"slug":"home","title":"Home"},{"slug":"projects","title":"Projects"}]}""")

    @Test fun warmerColorsDoNotNeedAnAiPlanner() {
        for (request in listOf("Make the colors warmer", "Give it warmer colors", "Warmer colours!", "wärmere Farben")) {
            val result = AiEditPlanner.preset(request)!!
            assertEquals("warm", result.getString("theme"))
            assertEquals("#faf2e8", result.getJSONObject("design").getString("background"))
            assertFalse(result.has("pages"))
        }
        assertNull(AiEditPlanner.preset("Make the colors warmer and rewrite the home page"))
        assertNull(AiEditPlanner.preset("Give the projects section warmer colors"))
    }

    @Test fun exactReportedColorCorrectionsAreLocal() {
        val minimal = JSONObject(plan.toString()).put("theme","minimal")
        val black = AiEditPlanner.localDesign("Black, not blue",minimal)!!.getJSONObject("design")
        assertEquals("#000000",black.getString("accent"))
        assertFalse(black.has("background"))
        val gray = AiEditPlanner.localDesign("The cards are still blue, should be gray",minimal)!!.getJSONObject("design")
        assertEquals("#d9d9d9",gray.getString("card"))
        assertFalse(gray.has("foreground"))
        val dark = AiEditPlanner.localDesign("Set the background to black",minimal)!!.getJSONObject("design")
        assertEquals("#000000",dark.getString("background"))
        assertEquals("#ffffff",dark.getString("foreground"))
        assertNull(AiEditPlanner.localDesign("Change the colors to blue and rewrite the intro",minimal))
    }

    @Test fun exactReportedBlogRequestDoesNotNeedNano() {
        val patch=AiEditPlanner.localPage("Add a blog page",plan)!!
        val page=patch.getJSONArray("add_pages").getJSONObject(0)
        assertEquals("blog",page.getString("slug"))
        assertEquals("Blog",page.getString("title"))
        assertEquals("First post",page.getJSONArray("sections").getJSONObject(0).getString("title"))
        assertFalse(patch.has("pages"))
        val named=AiEditPlanner.localPage("Create a page called My Work",plan)!!
        assertEquals("my-work",named.getJSONArray("add_pages").getJSONObject(0).getString("slug"))
        assertNull(AiEditPlanner.localPage("Add a page about my latest project",plan))
        val small=AiEditPlanner.usablePageResponse(JSONObject("""{"title":"Project","intro":"Latest work"}"""),plan)
        assertEquals("project",small.getJSONObject("page").getString("slug"))
        assertEquals("Project",small.getJSONObject("page").getString("heading"))
    }

    @Test fun pageCreationUsesSeparateToolCalls() {
        assertEquals("Blog",AiEditPlanner.simplePageName("Add a blog page"))
        assertEquals("add_page",ToolEditPlanner.addPage("Blog").getString("tool"))
        val page=JSONObject("""{"slug":"blog","title":"Blog"}""")
        val tools=ToolEditPlanner.defaultPageContent(page)
        assertEquals("set_text",tools.getJSONObject(0).getString("tool"))
        assertEquals("blog:intro",tools.getJSONObject(0).getString("target"))
        assertEquals("add_section",tools.getJSONObject(1).getString("tool"))
        assertEquals("Posts",tools.getJSONObject(1).getString("title"))
        assertEquals("collection",tools.getJSONObject(1).getString("kind"))
        val reply=ToolEditPlanner.fillReply(JSONObject("""{"tools":[{"tool":"set_text","target":"blog:intro","value":"Updates"},{"tool":"add_section","page":"blog","title":"Post","text":"Start"}]}"""),"blog")
        assertEquals(2,reply.length())
        assertThrows(IllegalArgumentException::class.java){
            ToolEditPlanner.fillReply(JSONObject("""{"tool":"set_text","target":"home:intro","value":"Wrong page"}"""),"blog")
        }
        assertThrows(IllegalArgumentException::class.java){
            ToolEditPlanner.reply(JSONObject("""{"tools":[{"tool":"add_page","name":"Blog"},{"tool":"set_text","target":"blog:intro","value":"Too soon"}]}"""))
        }
    }

    @Test fun agentSelectsNavigationIdInsteadOfInventingAPath() {
        val existing=JSONObject("""{"title":"Alex's Portfolio","tagline":"Web development","pages":[{"slug":"home","title":"Portfolio","heading":"Portfolio","intro":"Projects"},{"slug":"alex-s-portfolio","title":"Alex's Portfolio","heading":"About Me","intro":"Welcome"},{"slug":"post","parent":"home","title":"Post","heading":"Post"}]}""")
        val request="The last page should be called about me, not Alex portfolio"
        val catalog=EditAgent.Catalog(existing,"alex-s-portfolio",-1)
        val nav=catalog.state.getJSONArray("pages").getJSONObject(1).getJSONObject("navigation_title").getString("id")
        val brand=catalog.state.getJSONObject("site_brand").getString("id")
        assertNotEquals(brand,nav)
        val raw=JSONObject().put("tool","set_text").put("target",nav).put("value","About Me").put("done",true)
        val step=EditAgent.decode(raw,catalog)
        assertTrue(step.done)
        assertEquals("alex-s-portfolio:title",step.call!!.getString("target"))
        val nested=JSONObject().put("tool","set_text").put("parameters",JSONObject().put("target",nav).put("value","About Me")).put("done",true)
        assertEquals(step.call.toString(),EditAgent.decode(nested,catalog).call.toString())
        val bad=JSONObject(raw.toString()).put("target","page:alex-s-portfolio:title")
        val error=assertThrows(IllegalArgumentException::class.java){EditAgent.decode(bad,catalog)}
        assertTrue(error.message!!.contains("UNKNOWN_TARGET"))
        val prompt=EditAgent.prompt(request,catalog,org.json.JSONArray(),org.json.JSONArray())
        val repair=EditAgent.repairPrompt(prompt,bad.toString(),error.message!!)
        assertTrue(repair.contains(nav))
        assertTrue(repair.contains("page:alex-s-portfolio:title"))
        assertTrue(repair.contains("rejected_response"))
        assertEquals("alex-s-portfolio",EditAgent.previewPage(step.call,existing,existing,"home"))
    }

    @Test fun agentAcceptsOneCallAndRefreshesCatalogAfterStructuralChanges() {
        val catalog=EditAgent.Catalog(plan,"home",-1)
        assertThrows(IllegalArgumentException::class.java){
            EditAgent.decode(JSONObject("""{"tools":[{"tool":"add_page","name":"Blog"},{"tool":"set_theme","theme":"warm"}],"done":true}"""),catalog)
        }
        val added=JSONObject(plan.toString())
        added.getJSONArray("pages").put(JSONObject("""{"slug":"blog","title":"Blog","heading":"Blog","intro":"Write an introduction here.","sections":[]}"""))
        val next=EditAgent.Catalog(added,"blog",-1,"blog")
        val page=next.state.getJSONArray("pages").getJSONObject(0)
        val intro=page.getJSONObject("intro").getString("id")
        val response=JSONObject().put("tool","set_text").put("target",intro).put("value","Updates").put("done",false)
        assertEquals("blog:intro",EditAgent.decode(response,next).call!!.getString("target"))
        response.put("target",page.getJSONObject("navigation_title").getString("id"))
        assertThrows(IllegalArgumentException::class.java){EditAgent.decode(response,next)}
        assertEquals("blog",EditAgent.previewPage(ToolEditPlanner.addPage("Blog"),plan,added,"home"))
    }

    @Test fun menuAgentAddressesDuplicateLabelsAndKeepsIdentityAfterReordering() {
        val existing=JSONObject("""{"title":"My Portfolio","tagline":"Creative projects","pages":[{"slug":"home","title":"Projects","heading":"Projects"},{"slug":"portfolio","title":"Portfolio","heading":"Work"},{"slug":"portfolio-2","title":"Portfolio","heading":"About Me"},{"slug":"blog","title":"Blog","heading":"Blog"}]}""")
        val ids=EditAgent.Identities()
        val catalog=EditAgent.Catalog(existing,"portfolio-2",-1,identities=ids)
        val menu=catalog.state.getJSONArray("navigation_menu")
        val duplicate=menu.getJSONObject(2)
        assertEquals(2,duplicate.getInt("label_occurrence"))
        val item=duplicate.getString("id")
        val request="Rename the second portfolio menu item to about and move it to the end"
        val prompt=EditAgent.prompt(request,catalog,org.json.JSONArray(),org.json.JSONArray())
        assertTrue(prompt.contains("edit_menu_item"))
        assertTrue(prompt.contains("label_occurrence"))
        val response=JSONObject().put("tool","edit_menu_item").put("item",item).put("label","About").put("position","last").put("done",true)
        val step=EditAgent.decode(response,catalog)
        assertEquals("portfolio-2",step.call!!.getString("item"))
        assertEquals("last",step.call!!.getString("position"))
        val after=JSONObject(existing.toString())
        val reordered=after.getJSONArray("pages")
        val moved=reordered.remove(2) as JSONObject
        moved.put("title","About")
        reordered.put(moved)
        val next=EditAgent.Catalog(after,"portfolio-2",-1,identities=ids)
        val last=next.state.getJSONArray("navigation_menu").getJSONObject(3)
        assertEquals(item,last.getString("id"))
        assertEquals("Portfolio",last.getString("original_label"))
        assertEquals(2,last.getInt("original_occurrence"))
        assertEquals("portfolio-2",EditAgent.previewPage(step.call,existing,after,"home"))
    }

    @Test fun agentResolvesSectionAnchorsMediaAndReadOnlyInspection() {
        val existing=JSONObject("""{"title":"Site","pages":[{"slug":"home","title":"Home","sections":[{"title":"Photo","text":"A photo","image":"media/photo.jpg"}]},{"slug":"about","title":"About","sections":[{"title":"Contact","text":"Contact me"}]}]}""")
        val catalog=EditAgent.Catalog(existing,"home",0)
        val list=catalog.state.getJSONArray("pages")
        val first=list.getJSONObject(0)
        val second=list.getJSONObject(1)
        val source=first.getJSONArray("sections").getJSONObject(0)
        val destination=second.getJSONArray("sections").getJSONObject(0)
        val move=JSONObject().put("tool","relocate_section").put("section",source.getString("id"))
            .put("page",second.getString("id")).put("position","after").put("anchor",destination.getString("id")).put("done",true)
        val call=EditAgent.decode(move,catalog).call!!
        assertEquals("home",call.getString("page"))
        assertEquals("about",call.getString("to_page"))
        assertEquals(0,call.getInt("anchor"))
        val photo=source.getJSONArray("images").getString(0)
        val media=JSONObject().put("tool","set_media").put("section",destination.getString("id"))
            .put("images",org.json.JSONArray().put(photo)).put("done",true)
        assertEquals("media/photo.jpg",EditAgent.decode(media,catalog).call!!.getJSONArray("images").getString(0))
        media.put("images",org.json.JSONArray().put("media/guessed.jpg"))
        assertThrows(IllegalArgumentException::class.java){EditAgent.decode(media,catalog)}
        val inspect=JSONObject().put("tool","inspect_page").put("page",second.getString("id")).put("done",false)
        assertEquals("about",EditAgent.decode(inspect,catalog).call!!.getString("page"))
        inspect.put("done",true)
        assertThrows(IllegalArgumentException::class.java){EditAgent.decode(inspect,catalog)}
        val registry=JSONObject().put("tools",org.json.JSONArray(EditAgent.nativeToolNames.toList()))
        EditAgent.checkRegistry(registry)
        registry.getJSONArray("tools").put("future_tool")
        assertThrows(IllegalStateException::class.java){EditAgent.checkRegistry(registry)}
    }

    @Test fun agentCanComposeStylesInspectPhotosAndHandoffAnArticle() {
        val existing=JSONObject("""{"title":"Site","pages":[{"slug":"home","title":"Home","heading":"Work","sections":[{"title":"Photo","text":"Painting","image":"media/painting.jpg"}]},{"slug":"about","title":"About","sections":[]}]}""")
        val history=JSONObject("""{"history":[{"page":"home","request":"Make it brighter","outcome":"saved","reply":"Website updated."}],"recent_media":{"page":"home","photos":["media/painting.jpg","media/removed.jpg"]}}""")
        val catalog=EditAgent.Catalog(existing,"home",0,context=history,visionAvailable=true)
        val state=catalog.state
        val page=state.getJSONArray("pages").getJSONObject(0)
        val photo=state.getJSONObject("recent_media").getJSONArray("photos").getString(0)
        assertEquals(1,state.getJSONObject("recent_media").getJSONArray("photos").length())
        assertEquals("Make it brighter",state.getJSONArray("recent_conversation").getJSONObject(0).getString("request"))
        assertTrue(state.getJSONObject("capabilities").getBoolean("inspect_images_on_device"))
        assertFalse(state.getJSONObject("capabilities").getBoolean("generate_images"))
        val style=JSONObject().put("tool","set_styles").put("scope",page.getString("id"))
          .put("styles",JSONObject("""{"page.layout":"stack","page.pattern":"stars","card.border.style":"double"}""")).put("done",true)
        assertEquals("page:home",EditAgent.decode(style,catalog).call!!.getString("scope"))
        val inspect=JSONObject().put("tool","inspect_image").put("image",photo).put("done",false)
        assertEquals("media/painting.jpg",EditAgent.decode(inspect,catalog).call!!.getString("image"))
        val content=JSONObject().put("tool","start_content").put("type","blog-post").put("source_page",page.getString("id"))
          .put("photos",org.json.JSONArray().put(photo)).put("done",true)
        val handoff=EditAgent.decode(content,catalog).call!!
        assertEquals("home",handoff.getString("source_page"))
        assertEquals("media/painting.jpg",handoff.getJSONArray("photos").getString(0))
        val response=EditAgent.decode(JSONObject("""{"cannot_do":"I cannot generate images."}"""),catalog)
        assertEquals("respond",response.call!!.getString("tool"))
        assertTrue(response.done)
        assertFalse(EditAgent.nativeToolNames.contains("respond"))
        assertFalse(EditAgent.nativeToolNames.contains("inspect_image"))
        assertThrows(IllegalArgumentException::class.java){AgentContext.selectedPhotos(existing,org.json.JSONArray().put("media/removed.jpg"))}
    }

    @Test fun exactHeaderReplacementTargetsBrandRatherThanHeadingOrTagline() {
        val existing=JSONObject(plan.toString()).put("title","Portfolio - [Your Name]")
        val edit=DirectEdits.header("The your name on the header, replace it with vanilla",existing)!!.getJSONObject(0)
        assertEquals("replace_text",edit.getString("tool"))
        assertEquals("site:title",edit.getString("target"))
        assertEquals("your name",edit.getString("from"))
        assertEquals("vanilla",edit.getString("to"))
        assertNull(DirectEdits.header("Replace something on the header with vanilla",existing))
    }

    @Test fun colorWishesProduceExplicitPalettesNotThemePresets() {
        val existing=JSONObject(plan.toString()).put("theme","night")
        val black=DirectEdits.palette("Make the page black",existing,"home")!!.getJSONObject(0)
        assertEquals("set_palette",black.getString("tool"))
        assertEquals("page:home",black.getString("scope"))
        assertEquals("#000000",black.getString("background"))
        val yellow=DirectEdits.palette("Give me a sunny yellow page",existing,"projects")!!.getJSONObject(0)
        assertEquals("page:projects",yellow.getString("scope"))
        assertEquals("#ffe066",yellow.getString("background"))
        assertEquals("#000000",DirectEdits.palette("Black, not blue",existing,"home")!!.getJSONObject(0).getString("background"))
        assertEquals("site",DirectEdits.palette("Make the entire website lavender",existing,"home")!!.getJSONObject(0).getString("scope"))
        assertNull(DirectEdits.palette("Make the website yellow and rewrite the intro",existing,"home"))
        assertNull(DirectEdits.palette("Use the warm theme",existing,"home"))
    }

    @Test fun namedThemesDoNotSetColorOverrides() {
        val patch=AiEditPlanner.preset("Use the warm theme")!!
        assertEquals("warm",patch.getString("theme"))
        assertFalse(patch.has("design"))
        val calls=ToolEditPlanner.paletteTools(patch)
        assertEquals(1,calls.length())
        assertEquals("set_theme",calls.getJSONObject(0).getString("tool"))
    }

    @Test fun globalAppearanceUsesOneDirectTask() {
        assertEquals("design", AiEditPlanner.directSite("Change the background to blue")!!.kind)
        assertEquals("site", AiEditPlanner.directSite("Use a serif font on every page")!!.target)
        assertEquals("design", AiEditPlanner.directSite("Change colors and font")!!.kind)
        assertEquals("site", AiEditPlanner.directSite("Rename the website to Portfolio")!!.kind)
        assertNull(AiEditPlanner.directSite("Rewrite the projects intro"))
        assertNull(AiEditPlanner.directSite("Change colors and rewrite the intro"))
        assertNull(AiEditPlanner.directSite("Make the projects page warmer"))
    }

    @Test fun directDesignAcceptsCompactAndWrappedJson() {
        val compact = AiEditPlanner.usableSiteResponse(JSONObject("""{"accent":"#123456","font":"mono"}"""), "design")
        assertEquals("#123456", compact.getJSONObject("design").getString("accent"))
        assertEquals("mono", compact.getJSONObject("design").getString("font"))
        val wrapped = AiEditPlanner.usableSiteResponse(JSONObject("""{"patch":{"theme":"night","tokens":{"spacing":"airy"}}}"""), "design")
        assertEquals("night", wrapped.getString("theme"))
        assertEquals("airy", wrapped.getJSONObject("design").getString("spacing"))
        val unrelated = AiEditPlanner.usableSiteResponse(JSONObject("""{"theme":"warm","title":"Wrong","pages":[]}"""), "design")
        assertFalse(unrelated.has("title"))
        assertFalse(unrelated.has("pages"))
    }

    @Test fun invalidSemanticResponsesAreRejectedForRetry() {
        for (raw in listOf("""{"answer":"done"}""", """{"design":{"accent":"blue"}}""", """{"theme":"custom"}""")) {
            assertThrows(IllegalArgumentException::class.java) {
                AiEditPlanner.usableSiteResponse(JSONObject(raw), "design")
            }
        }
        assertThrows(IllegalArgumentException::class.java) {
            AiEditPlanner.decodePlan(JSONObject("""{"answer":"done"}"""), "Change site", plan, "projects")
        }
    }

    @Test fun plannerAcceptsSingleAndAlternateTaskEnvelopes() {
        val one = AiEditPlanner.decodePlan(JSONObject("""{"kind":"text","instruction":"Shorten intro"}"""), "Shorten intro", plan, "projects")
        assertEquals("projects", one.todos.single().target)
        val global = AiEditPlanner.decodePlan(JSONObject("""{"edits":[{"kind":"design","instruction":"Use a serif font"}]}"""), "Use a serif font", plan, "projects")
        assertEquals("site", global.todos.single().target)
        assertEquals("design", global.todos.single().kind)
    }
}


class SitePresetEditingTest {
    @org.junit.Test fun squareCornersAndThemeSelectionAreDeterministic() {
        val calls = DirectEdits.corners("No rounded borders","home",-1)!!
        org.junit.Assert.assertEquals(3,calls.length())
        org.junit.Assert.assertEquals(setOf("card.radius","media.radius","button.radius"),(0 until calls.length()).map{calls.getJSONObject(it).getString("token")}.toSet())
        for(i in 0 until calls.length()){
            org.junit.Assert.assertEquals("site",calls.getJSONObject(i).getString("scope"))
            org.junit.Assert.assertEquals(0,calls.getJSONObject(i).getInt("value"))
        }
        val scoped=DirectEdits.corners("Make this card square corners","home",1)
        org.junit.Assert.assertNull(scoped)
        org.junit.Assert.assertEquals("section:home:1",DirectEdits.corners("Make this card corners square","home",1)!!.getJSONObject(0).getString("scope"))
        org.junit.Assert.assertNull(DirectEdits.corners("Remove rounded corners and rewrite the page","home",-1))
        // Every colour set the engine knows, the retro ones too (site-presets.json is the source).
        val known=JSONObject(java.io.File("../../mobile-core/src/site-presets.json").readText()).getJSONArray("themes").length()
        org.junit.Assert.assertEquals(known,SitePalettes.colors.size)
        val theme=AiEditPlanner.preset("Use the mint theme")!!
        org.junit.Assert.assertEquals("mint",theme.getString("theme"))
        org.junit.Assert.assertFalse(theme.has("design"))
    }
}
