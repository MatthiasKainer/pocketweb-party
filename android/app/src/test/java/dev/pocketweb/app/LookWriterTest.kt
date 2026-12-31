package dev.pocketweb.app

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class LookWriterTest{
 private val look=JSONObject("""{"worlds":[{"id":"homepage","about":"1990s personal homepage: starry night, loud","voice":"loud"},{"id":"hacker","about":"green terminal, falling code","voice":"dry"}],
  "effect":["snow","stars","fire"],"heading":["blink","rainbow"],"divider":["rainbow","waves"],"trail":["hearts"],"stickers":["web","creatures"],"pattern":["dots"],"tune":["happy"],"sticker":["duck","sign","cat"],"themes":[{"id":"sage","about":"Sage"}],"layouts":[{"id":"editorial","about":"Quiet"}]}""")
 private fun add(json:String)=LookWriter.additions(JSONObject(json),look,1)

 @Test fun anOrdinarySiteStaysModern(){
  for(said in listOf("none","Modern","none: modern, clean","modern, clean, professional"))assertEquals("none",LookWriter.world(JSONObject().put("style",said),look,true))
 }
 @Test fun aWorldIsReadByNameOrByItsDescription(){
  for(said in listOf("homepage","Homepage: 1990s personal homepage","1990s personal homepage"))assertEquals("homepage",LookWriter.world(JSONObject().put("style",said),look,false))
  assertEquals("keep",LookWriter.world(JSONObject().put("style","keep"),look,false))
  for(said in listOf("","castle"))assertThrows(IllegalArgumentException::class.java){LookWriter.world(JSONObject().put("style",said),look,false)}
  // A new site has nothing to keep.
  assertThrows(IllegalArgumentException::class.java){LookWriter.world(JSONObject().put("style","keep"),look,true)}
 }
 private fun chosen(vararg answers:String)=kotlinx.coroutines.runBlocking{
  val dressed=JSONObject("""{"title":"Shop","design":{"styles":{"page.world":"hacker","page.effect":"snow"}}}""")
  LookWriter.choose(FakePhone(*answers),"set the page on fire",look,dressed,false,1).getJSONObject(0)
 }
 @Test fun aStyleThatIsThereGoesOnlyWhenThatIsTheWish(){
  val fire="""{"add":[{"what":"effect","name":"fire"}]}"""
  val kept=chosen("""{"wish":"fire on page","style":"keep"}""",fire)
  assertEquals("fire",kept.getString("effect"));assertFalse(kept.has("world"))
  assertEquals("none",chosen("""{"style":"plain"}""").getString("world"))
  assertEquals("homepage",chosen("""{"style":"replace"}""","""{"style":"homepage"}""","""{"effect":"stars"}""").getString("world"))
  // A plain site is a style too.
  val plain=kotlinx.coroutines.runBlocking{LookWriter.choose(FakePhone("""{"style":"keep"}""",fire),"flames please",look,JSONObject("""{"title":"Shop"}"""),false,1).getJSONObject(0)}
  assertFalse(plain.has("world"))
  // An unusable answer is asked for again; it never costs the style.
  assertFalse(chosen("""{"style":"scene"}""","""{"style":"keep"}""",fire).has("world"))
 }
 @Test fun additionsAreReadWhereverTheNameStands(){
  for(json in listOf("""{"add":[{"what":"effect","name":"snow"}]}""","""{"add":[{"what":"snow","name":"effect"}]}""","""{"add":[{"what":"snow","name":"snow"}]}""","""{"add":{"what":"effects","name":"falling snow"}}"""))
   assertEquals(json,"snow",add(json).optString("effect"))
  assertTrue(add("""{"add":[{"what":"sticker","name":"dancing"}]}""").getString("stickers") in listOf("web","creatures"))
  assertEquals("duck",add("""{"add":[{"what":"stickers","name":"duck"}]}""").getString("stickers"))
  assertEquals("sign",LookWriter.additions(JSONObject("""{"add":[{"what":"sticker","name":"dancing"}]}"""),look,1,"add a sign that dances").getString("stickers"))
  assertEquals("none",add("""{"add":[{"what":"effect","name":"none"}]}""").getString("effect"))
  assertEquals("Open all night",add("""{"add":[{"what":"ticker","name":"Open all night"}]}""").getString("ticker"))
  assertThrows(IllegalArgumentException::class.java){add("""{"add":[{"what":"...","name":"..."}]}""")}
 }
 @Test fun aColourCountsOnlyWhenTheRequestNamesIt(){
  val answer={word:String->JSONObject().put("world","homepage").put("color_word",word).put("color","#ff0000")}
  assertFalse(LookWriter.call(answer("white"),1,"90s style please").has("color"))
  assertEquals("#ff0000",LookWriter.call(answer("red"),1,"90s style in red please").getString("color"))
 }
 @Test fun aModernSiteCanBecomeAnotherModernSite(){
  val calls=LookWriter.plain(JSONObject("""{"colours":"sage (Sage)","layout":"editorial"}"""),look)
  assertEquals(listOf("set_theme","set_appearance"),(0 until calls.length()).map{calls.getJSONObject(it).getString("tool")})
  assertThrows(IllegalArgumentException::class.java){LookWriter.plain(JSONObject("""{"colours":"homepage"}"""),look)}
 }
 @Test fun aRequestIsRoutedToOneOrTwoKinds(){
  assertEquals(setOf("decoration"),EditRouter.decode(JSONObject("""{"different":"snow","kinds":["decoration"]}""")))
  assertEquals(setOf("words","pages"),EditRouter.decode(JSONObject("""{"kinds":"words, pages"}""")))
  assertThrows(IllegalArgumentException::class.java){EditRouter.decode(JSONObject("""{"kinds":["content"]}"""))}
  // Whatever the kind, the model can still say that it cannot be done.
  assertEquals("a selected list is what is meant",setOf("lists"),EditRouter.onList(setOf("no_change")))
  assertEquals(setOf("look"),EditRouter.onList(setOf("look")))
  for(kind in EditRouter.ids)assertTrue("respond" in EditRouter.tools(setOf(kind)))
 }
}
