package expo.modules.bepresentblocker

import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

/**
 * Native blocking screen shown over a blocked app during a session.
 * Beast Mode: back is swallowed and there is no exit button — the session can
 * only end when its timer expires (enforced by [SessionStore] + the service).
 * Focus mode: offers a button back into BeHere to end the session early.
 */
class BlockActivity : Activity() {
    companion object {
        const val EXTRA_PACKAGE = "blocked_package"
        const val EXTRA_MODE = "session_mode"
        const val EXTRA_ENDS_AT_MS = "ends_at_ms"
    }

    private val handler = Handler(Looper.getMainLooper())
    private lateinit var countdownText: TextView
    private var endsAtMs: Long = 0L
    private var mode: String = "focus"

    private val ticker = object : Runnable {
        override fun run() {
            val remainingMs = endsAtMs - System.currentTimeMillis()
            if (remainingMs <= 0) {
                finish()
                return
            }
            countdownText.text = formatRemaining(remainingMs)
            handler.postDelayed(this, 1000)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        mode = intent.getStringExtra(EXTRA_MODE) ?: "focus"
        endsAtMs = intent.getLongExtra(EXTRA_ENDS_AT_MS, 0L)
        val blockedPackage = intent.getStringExtra(EXTRA_PACKAGE).orEmpty()
        val isBeast = mode == "beast"

        val layout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(64, 64, 64, 64)
            setBackgroundColor(if (isBeast) Color.rgb(253, 236, 234) else Color.rgb(232, 243, 239))
        }

        val title = TextView(this).apply {
            text = if (isBeast) "🔒 Beast Mode" else "You're in a Present Session"
            textSize = 24f
            setTextColor(Color.rgb(20, 32, 28))
            gravity = Gravity.CENTER
        }
        val body = TextView(this).apply {
            text = "This app is blocked${if (blockedPackage.isNotEmpty()) " ($blockedPackage)" else ""} while your session runs.\nPut the phone down — future you says thanks."
            textSize = 16f
            setTextColor(Color.rgb(95, 114, 107))
            gravity = Gravity.CENTER
        }
        countdownText = TextView(this).apply {
            textSize = 32f
            setTextColor(Color.rgb(20, 32, 28))
            gravity = Gravity.CENTER
        }
        layout.addView(title)
        layout.addView(body)
        layout.addView(countdownText)

        if (!isBeast) {
            val backToBeHere = Button(this).apply {
                text = "Back to BeHere"
                setOnClickListener {
                    val launch = packageManager.getLaunchIntentForPackage(packageName)
                    if (launch != null) {
                        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
                        startActivity(launch)
                    }
                    finish()
                }
            }
            layout.addView(backToBeHere)
        } else {
            val locked = TextView(this).apply {
                text = "Beast Mode is locked until the timer ends."
                textSize = 14f
                setTextColor(Color.rgb(179, 38, 30))
                gravity = Gravity.CENTER
            }
            layout.addView(locked)
        }

        setContentView(layout)
        handler.post(ticker)
    }

    override fun onDestroy() {
        handler.removeCallbacks(ticker)
        super.onDestroy()
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (mode == "beast") return // Swallowed: Beast Mode has no early exit.
        super.onBackPressed()
    }

    private fun formatRemaining(ms: Long): String {
        val totalSeconds = (ms / 1000).coerceAtLeast(0)
        val minutes = totalSeconds / 60
        val seconds = totalSeconds % 60
        return "%d:%02d left".format(minutes, seconds)
    }
}
