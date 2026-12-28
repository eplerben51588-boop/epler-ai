package ai.epler.mobile

import android.app.Service
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.pm.ServiceInfo
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.IBinder
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView

class FloatingAssistantService : Service() {
    private lateinit var windowManager: WindowManager
    private var bubble: View? = null
    private lateinit var params: WindowManager.LayoutParams

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    private fun roundedBackground(
        colors: IntArray,
        radius: Float,
        strokeColor: Int? = null
    ): GradientDrawable = GradientDrawable(
        if (colors.size > 1) GradientDrawable.Orientation.TL_BR else null,
        colors
    ).apply {
        cornerRadius = dp(radius.toInt()).toFloat()
        if (strokeColor != null) setStroke(dp(1), strokeColor)
    }

    override fun onCreate() {
        super.onCreate()
        startVisibleForegroundNotification()
        windowManager = getSystemService(WINDOW_SERVICE) as WindowManager
        val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_PHONE
        }
        val savedPosition = getSharedPreferences("epler-assistant", MODE_PRIVATE)
        params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            type,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.END
            x = savedPosition.getInt("bubble_x", dp(14)).coerceAtLeast(0)
            y = savedPosition.getInt("bubble_y", dp(180)).coerceAtLeast(0)
        }

        val container = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(9), dp(8), dp(8), dp(8))
            background = roundedBackground(
                intArrayOf(0xf21a2b43.toInt(), 0xf20b1426.toInt()),
                28f,
                0x8069dce8.toInt()
            )
            elevation = dp(12).toFloat()
            contentDescription = "EPLER AI floating assistant"
        }

        val avatar = TextView(this).apply {
            text = "E"
            textSize = 19f
            gravity = Gravity.CENTER
            setTextColor(Color.WHITE)
            typeface = android.graphics.Typeface.DEFAULT_BOLD
            background = roundedBackground(
                intArrayOf(0xff20b8c8.toInt(), 0xff536fe8.toInt()),
                24f
            )
            layoutParams = LinearLayout.LayoutParams(dp(42), dp(42))
            contentDescription = "Open EPLER AI"
        }

        val labels = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(10), 0, dp(10), 0)
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
        }
        val title = TextView(this).apply {
            text = "EPLER AI"
            textSize = 13f
            setTextColor(0xfff4fbff.toInt())
            typeface = android.graphics.Typeface.DEFAULT_BOLD
        }
        val subtitle = TextView(this).apply {
            text = "Tap to open assistant"
            textSize = 10f
            setTextColor(0xffa9c3d8.toInt())
        }
        labels.addView(title)
        labels.addView(subtitle)

        val close = TextView(this).apply {
            text = "×"
            textSize = 22f
            gravity = Gravity.CENTER
            setTextColor(0xffc5d5e5.toInt())
            background = roundedBackground(intArrayOf(0x332d4965), 18f)
            layoutParams = LinearLayout.LayoutParams(dp(34), dp(34))
            contentDescription = "Close floating assistant"
            isFocusable = true
            setOnClickListener { stopSelf() }
        }

        container.addView(avatar)
        container.addView(labels)
        container.addView(close)

        val openAssistant = View.OnClickListener {
            val launch = packageManager.getLaunchIntentForPackage(packageName)
            if (launch != null) {
                launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                startActivity(launch)
            }
        }
        avatar.setOnClickListener(openAssistant)
        labels.setOnClickListener(openAssistant)
        attachDrag(container)
        bubble = container
        try {
            windowManager.addView(container, params)
            container.post { clampPosition(container, persist = false) }
        } catch (_: Exception) {
            stopSelf()
        }
    }

    /**
     * Window coordinates are offsets from the top-right because the bubble uses
     * TOP|END gravity. Clamp both axes after layout so the whole bubble remains
     * reachable, including after a screen-size or orientation change.
     */
    private fun clampPosition(view: View, persist: Boolean) {
        val width = view.width.takeIf { it > 0 } ?: view.measuredWidth
        val height = view.height.takeIf { it > 0 } ?: view.measuredHeight
        val screenWidth = resources.displayMetrics.widthPixels
        val screenHeight = resources.displayMetrics.heightPixels
        params.x = params.x.coerceIn(0, (screenWidth - width).coerceAtLeast(0))
        params.y = params.y.coerceIn(0, (screenHeight - height).coerceAtLeast(0))
        try {
            windowManager.updateViewLayout(view, params)
            if (persist) {
                getSharedPreferences("epler-assistant", MODE_PRIVATE).edit()
                    .putInt("bubble_x", params.x)
                    .putInt("bubble_y", params.y)
                    .apply()
            }
        } catch (_: Exception) {
            // The window may be detaching while Android is stopping the service.
        }
    }

    private fun startVisibleForegroundNotification() {
        val channelId = "epler-floating-assistant"
        val manager = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            manager.createNotificationChannel(
                NotificationChannel(channelId, "Floating assistant", NotificationManager.IMPORTANCE_LOW)
            )
        }
        val launch = packageManager.getLaunchIntentForPackage(packageName)?.apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        }
        val pending = launch?.let {
            PendingIntent.getActivity(this, 1002, it, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        }
        val notification = Notification.Builder(this, channelId)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle("EPLER AI is ready")
            .setContentText("Your floating assistant is active. Tap its bubble to open EPLER AI.")
            .setCategory(Notification.CATEGORY_SERVICE)
            .setOngoing(true)
            .setContentIntent(pending)
            .build()
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(1001, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else {
            startForeground(1001, notification)
        }
    }

    private fun attachDrag(handle: View) {
        var startX = 0
        var startY = 0
        var touchX = 0f
        var touchY = 0f
        var moved = false
        handle.setOnTouchListener { _, event ->
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    startX = params.x
                    startY = params.y
                    touchX = event.rawX
                    touchY = event.rawY
                    moved = false
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = (touchX - event.rawX).toInt()
                    val dy = (event.rawY - touchY).toInt()
                    if (kotlin.math.abs(dx) > dp(5) || kotlin.math.abs(dy) > dp(5)) moved = true
                    params.x = startX + dx
                    params.y = startY + dy
                    bubble?.let { view -> clampPosition(view, persist = false) }
                    true
                }
                MotionEvent.ACTION_UP -> {
                    bubble?.let { view -> clampPosition(view, persist = true) }
                    if (!moved) handle.performClick()
                    true
                }
                else -> false
            }
        }
    }

    override fun onDestroy() {
        bubble?.let { view ->
            try { windowManager.removeView(view) } catch (_: Exception) {}
        }
        bubble = null
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
