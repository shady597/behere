package expo.modules.bepresentblocker

import android.accessibilityservice.AccessibilityService
import android.content.Intent
import android.os.SystemClock
import android.view.accessibility.AccessibilityEvent

/**
 * Watches window-state changes only (no window content is retrieved — see
 * res/xml/bepresent_accessibility_service.xml, canRetrieveWindowContent=false).
 * When a blocked package comes to the foreground during an active session it
 * launches [BlockActivity]. A short throttle prevents an event storm when the
 * blocker activity itself gains focus.
 */
class FocusAccessibilityService : AccessibilityService() {
    private var lastBlockLaunchMs = 0L

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        if (event?.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return
        val packageName = event.packageName?.toString() ?: return
        if (packageName == this.packageName) return

        val session = SessionStore.load(applicationContext) ?: return
        val now = System.currentTimeMillis()
        if (!session.isRunningAt(now)) return
        if (packageName !in session.blockedPackages) return

        val elapsed = SystemClock.elapsedRealtime()
        if (elapsed - lastBlockLaunchMs < 800) return
        lastBlockLaunchMs = elapsed

        val intent = Intent(applicationContext, BlockActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            putExtra(BlockActivity.EXTRA_PACKAGE, packageName)
            putExtra(BlockActivity.EXTRA_MODE, session.mode)
            putExtra(BlockActivity.EXTRA_ENDS_AT_MS, session.endsAtMs)
        }
        try {
            startActivity(intent)
        } catch (_: Exception) {
            // Some OEMs restrict background activity starts; the session-prefs
            // check still runs on the next foreground change.
        }
    }

    override fun onInterrupt() {
        // Required override; nothing to interrupt.
    }
}
