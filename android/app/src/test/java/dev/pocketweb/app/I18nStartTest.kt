package dev.pocketweb.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Test

/** Opened by a share, the app asked for words before it could read its files, and said keys ("v.preparingPhotos") from then on. */
class I18nStartTest {
    @Test fun wordsAskedForTooEarlyAreNotKeptAsKeys() {
        val open = I18n::class.java.getDeclaredField("open").apply { isAccessible = true }
        val cache = I18n::class.java.getDeclaredField("cache").apply { isAccessible = true }.get(I18n) as MutableMap<*, *>
        val real = open.get(I18n)
        cache.clear()
        try {
            open.set(I18n, { _: String -> null })
            assertEquals("v.picker", I18n.words("en")("v.picker"))
        } finally { open.set(I18n, real) }
        assertNotEquals("v.picker", I18n.words("en")("v.picker"))
        assertEquals("2 Fotos werden vorbereitet …", I18n.words("de")("v.preparingPhotos", "n" to 2))
    }
}
