package expo.modules.bepresentblocker

import android.app.AppOpsManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Process
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Android side of the BepresentBlocker Expo module.
 * Blocking itself is enforced by [FocusAccessibilityService] reading
 * [SessionStore]; this module manages permissions, session state, and usage
 * reports (UsageStatsManager).
 */
class BepresentBlockerModule : Module() {
    override fun definition() = ModuleDefinition {
        Name("BepresentBlocker")

        AsyncFunction("getStatus") {
            statusMap()
        }

        AsyncFunction("requestAuthorization") {
            // Android has no single "authorize" API: the user grants Usage
            // Access and enables the Accessibility Service in system Settings.
            // Open the first missing one and report current status honestly.
            val context = appContext.applicationContext
            val status = computeStatus(context)
            try {
                val intent = if (!status.usageAccess) {
                    Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS)
                } else if (!status.accessibilityEnabled) {
                    Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)
                } else {
                    null
                }
                intent?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                if (intent != null) context.startActivity(intent)
            } catch (_: Exception) {
                // Status below still reports what is missing.
            }
            statusMap()
        }

        AsyncFunction("presentAppPicker") {
            // No system picker on Android: packages come from JS (see DISTRACTOR_APPS).
            mapOf("selectedCount" to 0)
        }

        AsyncFunction("startBlocking") { session: Map<String, Any?> ->
            val context = appContext.applicationContext
            val id = session["id"] as? String ?: ""
            val mode = session["mode"] as? String ?: "focus"
            val endsAtMs = parseIsoMs(session["endsAt"] as? String)
            val blockedPackages = extractBlockedPackages(session)
            if (id.isEmpty() || endsAtMs <= 0L || blockedPackages.isEmpty()) {
                return@AsyncFunction mapOf(
                    "started" to false,
                    "detail" to "Could not start native blocking: missing session data."
                )
            }
            SessionStore.save(context, id, mode, endsAtMs, blockedPackages)
            val status = computeStatus(context)
            val detail = when {
                !status.accessibilityEnabled ->
                    "Session saved, but BeHere Accessibility Service is OFF — blocking will not trigger until you enable it in Android Settings."
                !status.usageAccess ->
                    "Session saved and Accessibility is on, but Usage Access is off — screen-time reports will be empty until you grant it."
                else -> "Native blocking active via Accessibility Service."
            }
            mapOf("started" to true, "detail" to detail)
        }

        AsyncFunction("stopBlocking") { sessionId: String, force: Boolean ->
            val context = appContext.applicationContext
            val active = SessionStore.load(context)
            if (active != null && active.isBeast && !force && System.currentTimeMillis() < active.endsAtMs) {
                return@AsyncFunction mapOf(
                    "stopped" to false,
                    "detail" to "Beast Mode is locked until the timer ends. The operating system is enforcing this, not just the app screen."
                )
            }
            if (sessionId.isEmpty() || active?.id == sessionId || active == null) {
                SessionStore.clear(context)
            }
            mapOf("stopped" to true, "detail" to "Native blocking stopped.")
        }

        AsyncFunction("getUsageReport") { days: Int ->
            usageReport(days.coerceIn(1, 90))
        }

        AsyncFunction("openUsageAccessSettings") {
            openSettings(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS))
        }

        AsyncFunction("openAccessibilitySettings") {
            openSettings(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
        }
    }

    private data class Status(
        val usageAccess: Boolean,
        val accessibilityEnabled: Boolean,
    ) {
        val authorized: Boolean get() = usageAccess && accessibilityEnabled
    }

    private fun computeStatus(context: Context): Status {
        val usageAccess = hasUsageAccess(context)
        val accessibilityEnabled = isAccessibilityEnabled(context)
        return Status(usageAccess, accessibilityEnabled)
    }

    private fun statusMap(): Map<String, Any?> {
        val context = appContext.applicationContext
        val status = computeStatus(context)
        val detail = when {
            status.authorized -> "Usage Access and Accessibility are both granted. Real blocking and reports are available."
            !status.usageAccess && !status.accessibilityEnabled ->
                "Not authorized: grant Usage Access and enable the BeHere Accessibility Service in Settings."
            !status.usageAccess -> "Accessibility is on. Grant Usage Access to populate screen-time reports."
            else -> "Usage Access granted. Enable the BeHere Accessibility Service so blocked apps trigger the blocking screen."
        }
        return mapOf(
            "available" to true,
            "platform" to "android",
            "authorized" to status.authorized,
            "usageAccess" to status.usageAccess,
            "accessibilityEnabled" to status.accessibilityEnabled,
            "detail" to detail
        )
    }

    private fun hasUsageAccess(context: Context): Boolean {
        return try {
            val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
            val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                appOps.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName)
            } else {
                @Suppress("DEPRECATION")
                appOps.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName)
            }
            mode == AppOpsManager.MODE_ALLOWED
        } catch (_: Exception) {
            false
        }
    }

    private fun isAccessibilityEnabled(context: Context): Boolean {
        val enabled = Settings.Secure.getString(
            context.contentResolver,
            Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
        ) ?: return false
        val expected = ComponentName(context.packageName, FocusAccessibilityService::class.java.name).flattenToString()
        return enabled.split(":").any { it.equals(expected, ignoreCase = true) || it.endsWith("/${FocusAccessibilityService::class.java.name}") }
    }

    private fun openSettings(intent: Intent): Boolean {
        val context = appContext.applicationContext
        return try {
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(intent)
            true
        } catch (_: Exception) {
            false
        }
    }

    private fun extractBlockedPackages(session: Map<String, Any?>): List<String> {
        val raw = session["blockedApps"] as? List<*> ?: return emptyList()
        return raw.mapNotNull { item ->
            (item as? Map<*, *>)?.get("appId") as? String
        }.filter { it.isNotBlank() }
    }

    private fun parseIsoMs(iso: String?): Long {
        if (iso.isNullOrEmpty()) return 0L
        return try {
            java.time.Instant.parse(iso).toEpochMilli()
        } catch (_: Exception) {
            try {
                val out = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSSXXX", Locale.US)
                out.parse(iso)?.time ?: 0L
            } catch (_: Exception) {
                0L
            }
        }
    }

    private fun usageReport(days: Int): List<Map<String, Any?>> {
        val context = appContext.applicationContext
        val usageStatsManager = context.getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager
            ?: return emptyList()
        if (!hasUsageAccess(context)) return emptyList()

        val now = System.currentTimeMillis()
        val start = now - days.toLong() * 24L * 3600L * 1000L
        val dayFormat = SimpleDateFormat("yyyy-MM-dd", Locale.US)
        val packageManager = context.packageManager

        // Foreground time per (package, day) from daily buckets.
        data class Acc(var minutes: Long = 0L, var opens: Long = 0L)

        val byKey = HashMap<Pair<String, String>, Acc>()
        val stats = usageStatsManager.queryUsageStats(UsageStatsManager.INTERVAL_DAILY, start, now) ?: emptyList()
        for (entry in stats) {
            val foregroundMs = entry.totalTimeInForeground
            if (foregroundMs <= 0L) continue
            val day = dayFormat.format(Date(entry.firstTimeStamp))
            val key = entry.packageName to day
            val acc = byKey.getOrPut(key) { Acc() }
            acc.minutes += foregroundMs / 60000L
        }

        // Opens per (package, day) from events.
        val events = usageStatsManager.queryEvents(start, now)
        val event = UsageEvents.Event()
        while (events.hasNextEvent()) {
            events.getNextEvent(event)
            if (event.eventType != UsageEvents.Event.ACTIVITY_RESUMED) continue
            val day = dayFormat.format(Date(event.timeStamp))
            val key = event.packageName to day
            val acc = byKey.getOrPut(key) { Acc() }
            acc.opens += 1L
        }

        return byKey.entries.map { (key, acc) ->
            val (pkg, day) = key
            val label = try {
                val info = packageManager.getApplicationInfo(pkg, 0)
                packageManager.getApplicationLabel(info).toString()
            } catch (_: Exception) {
                pkg
            }
            mapOf<String, Any?>(
                "appId" to pkg,
                "label" to label,
                "date" to day,
                "minutes" to acc.minutes.toDouble(),
                "opens" to acc.opens.toDouble()
            )
        }.sortedWith(compareBy({ it["date"] as String }, { -(it["minutes"] as Double) }))
    }
}
