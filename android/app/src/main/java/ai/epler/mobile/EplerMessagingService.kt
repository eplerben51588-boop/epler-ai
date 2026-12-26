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
        getSharedPreferences("epler-push", Context.MODE_PRIVATE)
            .edit()
            .putString("fcm_token", token)
            .apply()
        // If EPLER is open, immediately refresh the owner-scoped server registration.
        // If it is closed, MainActivity will publish the stored token on the next launch.
        sendBroadcast(Intent(MainActivity.ACTION_PUSH_TOKEN_UPDATED)
            .setPackage(packageName)
            .putExtra("token", token))
    }

    override fun onMessageReceived(message: RemoteMessage) {
        val title = message.data["title"]?.take(120) ?: "EPLER AI market alert"
        val body = message.data["body"]?.take(240) ?: "A new market opportunity alert is available."
        val channelId = "epler-market-opportunities"
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            manager.createNotificationChannel(
                NotificationChannel(channelId, "Market opportunity alerts", NotificationManager.IMPORTANCE_HIGH)
            )
        }
        val launch = packageManager.getLaunchIntentForPackage(packageName)?.apply {
            addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            putExtra("epler_alert_id", message.data["alertId"])
        }
        val pending = launch?.let {
            PendingIntent.getActivity(this, (message.data["alertId"] ?: title).hashCode(),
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
        manager.notify((message.data["alertId"] ?: title).hashCode(), notification)
    }
}
