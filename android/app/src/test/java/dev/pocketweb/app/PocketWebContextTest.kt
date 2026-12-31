package dev.pocketweb.app

import org.junit.Assert.*
import org.junit.Test

class PocketWebContextTest {
    @Test fun nanoKeepsProductContextSeparateFromTask(){
        val task = "Return only JSON."
        val prompt = PocketWebContext.nano(task)
        assertTrue(prompt.contains("ordinary HTML/CSS"))
        assertTrue(prompt.contains("stay on the user's device"))
        assertTrue(prompt.contains("Do not invent product features"))
        assertTrue(prompt.endsWith("\n\nTask:\n"+task))
    }
}
