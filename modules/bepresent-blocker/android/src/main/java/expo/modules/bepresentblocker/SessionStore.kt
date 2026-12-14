package expo.modules.bepresentblocker

import android.content.Context

/**
 * Persists the active Present Session for the AccessibilityService, which runs
 * outside the React Native/JS runtime. This is the single source of truth the
 * native blocker reads on every foreground-app change.
 */
object SessionStore {
    private const val PREFS = "bepresent_session"

    private const val KEY_ACTIVE = "active"
    private const val KEY_ID = "session_id"
    private const val KEY_MODE = "mode" // "focus" | "beast"
    private const val KEY_ENDS_AT_MS = "ends_at_ms"
    private const val KEY_BLOCKED = "blocked_packages_csv"

    data class ActiveSession(
        val id: String,
        val mode: String,
        val endsAtMs: Long,
        val blockedPackages: Set<String>,
    ) {
        val isBeast: Boolean get() = mode == "beast"
        fun isRunningAt(nowMs: Long): Boolean = nowMs < endsAtMs
    }

    fun save(context: Context, id: String, mode: String, endsAtMs: Long, blockedPackages: Collection<String>) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putBoolean(KEY_ACTIVE, true)
            .putString(KEY_ID, id)
            .putString(KEY_MODE, mode)
            .putLong(KEY_ENDS_AT_MS, endsAtMs)
            .putString(KEY_BLOCKED, blockedPackages.joinToString(","))
            .apply()
    }

    fun load(context: Context): ActiveSession? {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        if (!prefs.getBoolean(KEY_ACTIVE, false)) return null
        val csv = prefs.getString(KEY_BLOCKED, "").orEmpty()
        return ActiveSession(
            id = prefs.getString(KEY_ID, "").orEmpty(),
            mode = prefs.getString(KEY_MODE, "focus").orEmpty().ifEmpty { "focus" },
            endsAtMs = prefs.getLong(KEY_ENDS_AT_MS, 0L),
            blockedPackages = csv.split(",").map { it.trim() }.filter { it.isNotEmpty() }.toSet(),
        )
    }

    fun clear(context: Context) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().clear().apply()
    }

    /** Beast Mode lock: native side refuses to end the session before endsAt. */
    fun isBeastLocked(context: Context, nowMs: Long = System.currentTimeMillis()): Boolean {
        val session = load(context) ?: return false
        return session.isBeast && session.isRunningAt(nowMs)
    }
}
