package dev.pocketweb.app

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.io.File
import java.nio.file.Files

class BlockedTest {
    private val bad = "b".repeat(64)
    private val good = "a".repeat(64)
    private fun knock(from: String, name: String) = JSONObject().put("name", name).put("from", from).put("link", "https://pocketweb.party/s/$from/")

    @Test fun blockingASiteTakesAwayWhatItSentAndLeavesTheOthers() {
        val root = Files.createTempDirectory("blocked").toFile()
        for ((id, name) in listOf(bad to "Bad", good to "Good")) {
            assertTrue(KnockInbox.add(root, knock(id, name)))
            assertTrue(GuestInbox.add(root, knock(id, name).put("text", "Hi").put("public_key", id).put("signature", id + id)))
            Followers.add(root, knock(id, name))
        }
        File(root, "following.json").writeText("""[{"id":"$bad"},{"id":"$good"}]""")
        assertTrue(Blocked.add(root, bad, "Bad"))
        assertEquals(listOf(good), listOf(KnockInbox.list(root), GuestInbox.list(root)).map { it.getJSONObject(0).getString("from").also { _ -> assertEquals(1, it.length()) } }.distinct())
        assertEquals(1, Followers.list(root).length())
        assertFalse(File(root, "following.json").readText().contains(bad))
        assertTrue(Blocked.has(root, bad)); assertTrue(Blocked.named(root, "Bad")); assertFalse(Blocked.has(root, good)); assertFalse(Blocked.has(root, ""))
        // Twice is once, and it can be taken back.
        Blocked.add(root, bad, "Bad"); assertEquals(1, Blocked.list(root).length())
        Blocked.remove(root, bad); assertFalse(Blocked.has(root, bad))
        assertFalse(Blocked.add(root, "nonsense", "x"))
    }

    @Test fun theLanguageToWriteInComesFromTheRequestThenTheSite() {
        assertEquals("German", Tongue.of("Befülle mit Inhalten bitte", "en"))
        assertEquals("English", Tongue.of("Website for a dentist in Graz", "de"))
        assertEquals("German", Tongue.of("Zahnarzt Graz", "de"))
        assertNull(Tongue.of("Un site pour notre petite boulangerie", "de"))
    }
}
