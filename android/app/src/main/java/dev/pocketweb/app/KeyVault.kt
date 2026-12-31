package dev.pocketweb.app

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Keeps the API keys for cloud models. Each is encrypted with a key that lives in the
 * Android Keystore and cannot leave this phone; only the encrypted text is written to disk.
 */
object KeyVault {
    private const val ALIAS = "pocketweb-api-keys"

    private fun secret(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey(ALIAS, null) as? SecretKey)?.let { return it }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply {
            init(
                KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .build()
            )
        }.generateKey()
    }

    private fun prefs(context: Context) = context.getSharedPreferences("key-vault", Context.MODE_PRIVATE)

    /** The saved key for a provider, or empty when there is none or it can no longer be read. */
    fun get(context: Context, id: String): String {
        val saved = prefs(context).getString(id, null) ?: return ""
        return try {
            val raw = Base64.decode(saved, Base64.NO_WRAP)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, secret(), GCMParameterSpec(128, raw, 0, 12))
            String(cipher.doFinal(raw, 12, raw.size - 12))
        } catch (_: Exception) { "" }
    }

    /** Saves a key, or forgets it when the value is empty. False when it could not be saved. */
    fun set(context: Context, id: String, value: String): Boolean {
        if (value.isEmpty()) { prefs(context).edit().remove(id).apply(); return true }
        return try {
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.ENCRYPT_MODE, secret())
            val raw = cipher.iv + cipher.doFinal(value.toByteArray())
            prefs(context).edit().putString(id, Base64.encodeToString(raw, Base64.NO_WRAP)).apply()
            true
        } catch (_: Exception) { false }
    }
}
