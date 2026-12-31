package dev.pocketweb.app

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.io.File
import java.nio.file.Files

class HostsTest {
    private val id = "ab".repeat(32)
    private fun dir() = Files.createTempDirectory("hosts").toFile()

    @Test fun aHostIsAPublicDomainName() {
        for (good in listOf("pocketweb.party", "a.b-c.example", "x1.workers.dev")) assertTrue(good, Hosts.ok(good))
        for (bad in listOf("localhost", "router.local", "10.0.0.1", "a..b", "A.example", "a.example:80", "a.example/", "", "-a.example", "a.lan")) assertFalse(bad, Hosts.ok(bad))
        assertEquals("other.example", Hosts.typed(" https://Other.example/near?x "))
        assertEquals("", Hosts.typed("192.168.1.4:8787"))
        assertTrue(Hosts.linkAt("other.example", "https://other.example/s/$id/") && Hosts.linkAt("other.example", "https://maya.other.example/"))
        for (bad in listOf("https://evil.example/s/$id/", "https://a.b.other.example/", "https://other.example/", "http://maya.other.example/", "https://maya.other.example/x/", "https://other.example/s/$id/x/")) assertFalse(bad, Hosts.linkAt("other.example", bad))
    }

    @Test fun whatIsTypedLeadsToASiteAndTheHostItIsAt() {
        val root = dir(); val asked = ArrayList<String>()
        val get = { url: String, _: Int ->
            asked.add(url)
            when (url) {
                "https://maya.other.example/.well-known/pocketweb", "https://maya.example/.well-known/pocketweb" -> 200 to """{"pocketweb":1,"host":"other.example","site":{"id":"$id","name":"maya"}}""".toByteArray()
                else -> 404 to ByteArray(0)
            }
        }
        fun find(raw: String) = Hosts.find(root, raw, get)
        assertEquals(Hosts.Found("pocketweb.party", "", "maya"), find(" Maya "))
        assertEquals(Hosts.Found("pocketweb.party", "", "maya-b"), find("https://maya-b.pocketweb.party/pages/x.html"))
        assertEquals(Hosts.Found("pocketweb.party", id, ""), find("https://pocketweb.party/s/$id/"))
        assertEquals(Hosts.Found("pocketweb.party", id, ""), find(id))
        assertEquals(Hosts.Found("other.example", id, ""), find("https://other.example/s/$id/pages/a.html?b"))
        assertNull(find("ab")); assertNull(find("www.pocketweb.party")); assertNull(find("http://10.0.0.1/s/$id/"))
        assertTrue(asked.isEmpty())
        // A short name elsewhere and a domain of somebody's own say themselves which site they are.
        assertEquals(Hosts.Found("other.example", id, "maya"), find("maya.other.example"))
        assertEquals(Hosts.Found("other.example", id, "maya"), find("https://maya.example/"))
        assertEquals("", find("https://example.com/")!!.let { it.id + it.name })
        // Once this site is somewhere else, a bare name means one at that host.
        Hosts.change(root) { it.put("host", "other.example") }
        assertEquals("other.example", find("maya")!!.host)
    }

    @Test fun anOwnDomainIsShownWhileItLeadsHereAndAPhoneWithoutAConnectionLearnsNothing() {
        val root = dir(); var online = true; var leads = id
        Hosts.change(root) { it.put("host", "other.example").put("domain", "maya.example") }
        val get = { url: String, _: Int ->
            if (!online || url.startsWith("https://maya.example/") && leads.isEmpty()) null
            else 200 to """{"pocketweb":1,"host":"other.example","site":{"id":"$leads"}}""".toByteArray()
        }
        assertTrue(Hosts.domainLive(root, id, get))
        online = false
        assertTrue(Hosts.domainLive(root, id, get))
        online = true; leads = ""
        assertFalse(Hosts.domainLive(root, id, get))
        leads = "cd".repeat(32)
        assertFalse(Hosts.domainLive(root, id, get))
        assertFalse(Hosts.mine(root).getBoolean("domain_live"))
    }

    /** Two hosts and what a phone sends them, in order. */
    private inner class World(val root: File = dir()) {
        val sent = ArrayList<String>()
        var oldUp = true; var connects = true; var visible = true; var nameTaken = false; var movedAway = false
        val get = { url: String, _: Int ->
            when {
                url == "https://new.example/.well-known/pocketweb?site=$id" -> 200 to JSONObject().put("pocketweb", 1).put("host", "new.example").put("names", true).put("domains", true)
                    .put("site", JSONObject().put("id", id).put("name", "").put("moved", if (movedAway) JSONObject().put("to", "pocketweb.party") else JSONObject.NULL)).toString().toByteArray()
                url == "https://new.example/s/$id/" -> (if (visible) 200 else 503) to ByteArray(0)
                else -> null
            }
        }
        val post = { url: String, body: JSONObject ->
            sent.add(url.removePrefix("https://") + " " + listOf("host", "to", "name", "domain").filter { body.has(it) }.joinToString(",") { it + "=" + body.getString(it) })
            when {
                url.startsWith("https://pocketweb.party/") -> if (oldUp) 200 to JSONObject() else 0 to JSONObject()
                url.endsWith("/v1/name") && nameTaken -> 409 to JSONObject()
                else -> 200 to JSONObject()
            }
        }
        val sign = { _: String, spec: JSONObject -> JSONObject(spec.toString()) }
        fun go(name: String = "maya", online: Boolean = true) = HostMove(root, id, get, post, sign, { sent.add("connect $it"); connects }, { sent.add("leave") }).go("new.example", name, online)
    }

    @Test fun aMoveTellsTheOldHostOnlyOnceTheSiteIsSeenAtTheNewOne() {
        val w = World()
        Hosts.change(w.root) { it.put("domain", "maya.example") }
        assertEquals(HostMove.Done("", "maya", true), w.go())
        assertEquals(listOf("connect https://new.example/s/$id/", "new.example/v1/name host=new.example,name=maya", "new.example/v1/domain host=new.example,domain=maya.example",
            "pocketweb.party/v1/move host=pocketweb.party,to=new.example,name=maya"), w.sent)
        assertEquals("new.example", Hosts.here(w.root))
        assertTrue(Hosts.mine(w.root).getBoolean("domain_taken"))
        assertEquals(emptyList<String>(), Hosts.list(Hosts.mine(w.root), "pending"))
    }

    @Test fun aMoveThatFailsChangesNothing() {
        for (break_ in listOf<(World) -> Unit>({ it.connects = false }, { it.visible = false })) {
            val w = World(); break_(w)
            assertTrue(w.go().why.isNotEmpty())
            assertEquals("leave", w.sent.last())
            assertTrue(w.sent.none { it.contains("/v1/move") })
            assertEquals("pocketweb.party", Hosts.here(w.root))
        }
        assertEquals("m.host.none", HostMove(dir(), id, { _, _ -> null }, { _, _ -> fail(); 0 to JSONObject() }, { _, s -> s }, { fail(); false }, {}).go("nobody.example", "", true).why)
    }

    @Test fun aHostThatIsDownIsLeftAnywayAndToldLater() {
        val w = World(); w.oldUp = false; w.nameTaken = true
        assertEquals(HostMove.Done("", "", false), w.go())
        assertEquals("new.example", Hosts.here(w.root))
        assertEquals(listOf("pocketweb.party"), Hosts.list(Hosts.mine(w.root), "pending"))
        assertFalse(HostMove.retry(w.root, 10_000, w.post, w.sign))
        w.oldUp = true; w.sent.clear()
        // Not again within half an hour.
        assertFalse(HostMove.retry(w.root, 10_060, w.post, w.sign)); assertTrue(w.sent.isEmpty())
        assertTrue(HostMove.retry(w.root, 12_000, w.post, w.sign))
        assertEquals(listOf("pocketweb.party/v1/move host=pocketweb.party,to=new.example,name="), w.sent)
        assertTrue(HostMove.retry(w.root, 20_000, w.post, w.sign)); assertEquals(1, w.sent.size)
    }

    @Test fun comingBackToAHostTakesBackThatItMovedAway() {
        val w = World(); w.movedAway = true
        w.go()
        assertEquals("new.example/v1/move host=new.example,to=,name=", w.sent[1])
        // A site nobody was ever told about only notes where it will be.
        val fresh = World()
        assertEquals(HostMove.Done(), fresh.go(online = false))
        assertTrue(fresh.sent.isEmpty()); assertEquals("new.example", Hosts.here(fresh.root))
    }
}
