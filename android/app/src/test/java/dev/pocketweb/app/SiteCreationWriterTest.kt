package dev.pocketweb.app

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class SiteCreationWriterTest {
 private val plan=JSONObject("""{"title":"Portfolio","theme":"mint","pages":[{"slug":"home","title":"Home","sections":[{"title":"Welcome"}]},{"slug":"blog","title":"Blog","sections":[{"title":"Posts","kind":"collection"}]}]}""")

 @Test fun promptsAskForOnePageOfFlatCopyNotAFullPlan(){
  val home=plan.getJSONArray("pages").getJSONObject(0)
  val prompt=SiteCreationWriter.prompt("Build a portfolio",plan,home)
  assertTrue(prompt.contains("ONE website page"))
  assertTrue(prompt.contains("\"site_title\""))
  assertTrue(prompt.contains("\"s1_text\""))
  assertFalse(prompt.contains("\"pages\""))
  assertTrue(prompt.contains("Do not change theme or layout"))
 }
 @Test fun retryRequestsOnlyMissingCopy(){
  val blog=plan.getJSONArray("pages").getJSONObject(1)
  val prompt=SiteCreationWriter.prompt("Build a blog",plan,blog,listOf("s1_text"))
  assertTrue(prompt.contains("Posts (collection)"))
  assertTrue(prompt.contains("\"s1_text\""))
  assertFalse(prompt.contains("\"s1_title\""))
  assertFalse(prompt.contains("\"site_title\""))
  assertFalse(prompt.contains("\"intro\""))
 }
}
