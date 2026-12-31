package ai.epler.mobile

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.app.Notification
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

class EplerMessagingService : FirebaseMessagingService() {
    override fun onNewToken(token: String) {
        val preferences = getSharedPreferences("epler-push", Context.MODE_PRIVATE)
        if (!preferences.getBoolean("push_enabled", false)) return
        preferences.edit().putString("fcm_token", token).apply()
        // If EPLER is open, immediately refresh the owner-scoped server registration.
        // If it is closed, MainActivity will publish the stored token on the next launch.
        sendBroadcast(Intent(MainActivity.ACTION_PUSH_TOKEN_UPDATED)
            .setPackage(packageName)
            .putExtra("token", token))
    }

    override fun onMessageReceived(message: RemoteMessage) {
        // Push is an informational alert channel only. Ignore arbitrary data
        // payloads and never interpret a notification as an instruction/action.
        if (message.data["type"] != "market_opportunity") return
        val alertId = message.data["alertId"] ?: return
        if (!alertId.matches(Regex("^[A-Za-z0-9_-]{1,96}$"))) return
        fun safeText(value: String?, fallback: String, maxLength: Int): String {
            val cleaned = value.orEmpty().filter { it.code == 10 || it.code == 9 || it.code >= 0x20 && it.code != 0x7f }
                .trim().take(maxLength)
            return cleaned.ifBlank { fallback }
        }
        val title = safeText(message.data["title"], "EPLER AI market alert", 120)
        val body = safeText(message.data["body"], "A new market opportunity alert is available.", 240)
        val channelId = "epler-market-opportunities"
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            manager.createNotificationChannel(
                NotificationChannel(channelId, "Market opportunity alerts", NotificationManager.IMPORTANCE_HIGH)
            )
        }
        val launch = packageManager.getLaunchIntentForPackage(packageName)?.apply {
            addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            putExtra("epler_alert_id", alertId)
        }
        val pending = launch?.let {
            PendingIntent.getActivity(this, alertId.hashCode(),
                it, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        }
        val notification = Notification.Builder(this, channelId)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(Notification.BigTextStyle().bigText(body))
            .setPriority(Notification.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(pending)
            .build()
        manager.notify(alertId.hashCode(), notification)
    }
}
