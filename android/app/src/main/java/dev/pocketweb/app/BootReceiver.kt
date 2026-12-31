package dev.pocketweb.app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import java.io.File

/** A published site comes back after the phone restarts. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED) return
        if (!File(context.filesDir, "pocketweb/host-resume.json").isFile) return
        // MainActivity keeps the "Keep online when screen is off" switch here.
        if (!context.getSharedPreferences("MainActivity", Context.MODE_PRIVATE).getBoolean("keep_awake", true)) return
        val host = Intent(context, HostService::class.java)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(host) else context.startService(host)
    }
}
