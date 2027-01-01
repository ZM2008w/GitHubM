package com.github.manager

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat

/**
 * 构建结果系统通知。
 *
 * - 不创建常驻通知，只在构建完成/失败时发一条普通系统通知。
 * - 成功和失败共用同一个通知渠道和同一个提示音。
 * - 没选提示音时使用系统默认通知音；用户在 App 里选了系统铃声后重建渠道生效。
 */
object BuildNotification {
    private const val PREFS = "gm_build_notify"
    private const val KEY_SOUND_URI = "sound_uri"
    private const val KEY_SOUND_LABEL = "sound_label"
    private const val KEY_CHANNEL_VERSION = "channel_version"
    private const val KEY_LAST_NOTIFIED = "last_notified"
    private const val CHANNEL_BASE = "githubm_build_result"
    private const val CHANNEL_NAME = "构建结果提示"
    private const val WATCH_CHANNEL_ID = "githubm_build_watch"
    private const val WATCH_CHANNEL_NAME = "构建监听"
    const val WATCH_NOTIFICATION_ID = 3999
    const val DEFAULT_SOUND_LABEL = "系统默认通知音"

    private fun prefs(context: Context) =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    @Synchronized
    fun ensureChannel(context: Context): String {
        val p = prefs(context)
        var version = p.getInt(KEY_CHANNEL_VERSION, 1)
        if (version < 1) version = 1
        val channelId = "$CHANNEL_BASE-v$version"
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (nm.getNotificationChannel(channelId) == null) {
            val customUri = p.getString(KEY_SOUND_URI, null)?.takeIf { it.isNotBlank() }
            val soundUri = customUri?.let { Uri.parse(it) } ?: Settings.System.DEFAULT_NOTIFICATION_URI
            val attrs = AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build()
            val channel = NotificationChannel(channelId, CHANNEL_NAME, NotificationManager.IMPORTANCE_HIGH).apply {
                setDescription("构建完成或失败时提醒，使用系统通知提示音")
                setSound(soundUri, attrs)
                enableVibration(true)
                setLockscreenVisibility(Notification.VISIBILITY_PUBLIC)
                setShowBadge(true)
            }
            nm.createNotificationChannel(channel)
        }
        return channelId
    }

    /** 构建进行中前台服务的低打扰监听通知渠道（无声、不振动、锁屏不显示内容）。 */
    @Synchronized
    fun ensureWatchChannel(context: Context): String {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (nm.getNotificationChannel(WATCH_CHANNEL_ID) == null) {
            val channel = NotificationChannel(
                WATCH_CHANNEL_ID,
                WATCH_CHANNEL_NAME,
                NotificationManager.IMPORTANCE_LOW,
            ).apply {
                setDescription("仅构建进行中显示，构建结束后自动消失")
                setSound(null, null)
                enableVibration(false)
                setShowBadge(false)
                setLockscreenVisibility(Notification.VISIBILITY_SECRET)
            }
            nm.createNotificationChannel(channel)
        }
        return WATCH_CHANNEL_ID
    }

    /** 构建进行中挂在通知栏的“正在监听构建结果”通知，完成后会被结果通知替换。 */
    fun buildWatchNotification(
        context: Context,
        owner: String,
        repo: String,
        runId: Long,
    ): Notification {
        val channelId = ensureWatchChannel(context)
        val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)
            ?: Intent(context, MainActivity::class.java)
        launchIntent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        val pendingIntent = PendingIntent.getActivity(
            context,
            4101,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val text = "$owner/$repo · 运行 #$runId"
        return NotificationCompat.Builder(context, channelId)
            .setSmallIcon(android.R.drawable.stat_sys_download)
            .setContentTitle("正在监听构建结果")
            .setContentText(text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(text))
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setSilent(true)
            .setVisibility(Notification.VISIBILITY_SECRET)
            .setContentIntent(pendingIntent)
            .build()
    }

    /** 重建通知渠道：安卓 8+ 渠道创建后不能直接改声音，必须换新渠道 ID。 */
    @Synchronized
    private fun recreateChannel(context: Context) {
        val p = prefs(context)
        val oldVersion = p.getInt(KEY_CHANNEL_VERSION, 1)
        val oldId = "$CHANNEL_BASE-v$oldVersion"
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        runCatching { nm.deleteNotificationChannel(oldId) }
        p.edit().putInt(KEY_CHANNEL_VERSION, oldVersion + 1).apply()
        ensureChannel(context)
    }

    @Synchronized
    fun setSound(context: Context, uri: Uri, label: String) {
        prefs(context).edit()
            .putString(KEY_SOUND_URI, uri.toString())
            .putString(KEY_SOUND_LABEL, label.ifBlank { "自定义通知音" })
            .apply()
        recreateChannel(context)
    }

    @Synchronized
    fun resetSound(context: Context) {
        prefs(context).edit()
            .remove(KEY_SOUND_URI)
            .remove(KEY_SOUND_LABEL)
            .apply()
        recreateChannel(context)
    }

    fun getSoundUri(context: Context): String =
        prefs(context).getString(KEY_SOUND_URI, null).orEmpty()

    fun getSoundLabel(context: Context): String =
        prefs(context).getString(KEY_SOUND_LABEL, null)?.takeIf { it.isNotBlank() } ?: DEFAULT_SOUND_LABEL

    /** 构建完成/失败时发系统通知；同一个 run + 结果只提醒一次。 */
    @Synchronized
    fun postResult(
        context: Context,
        runId: Long,
        owner: String,
        repo: String,
        success: Boolean,
        conclusion: String,
    ) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            return
        }

        val p = prefs(context)
        val dedupeKey = "$runId:${conclusion.ifBlank { "unknown" }}"
        if (p.getString(KEY_LAST_NOTIFIED, null) == dedupeKey) return
        p.edit().putString(KEY_LAST_NOTIFIED, dedupeKey).apply()

        val channelId = ensureChannel(context)
        val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)
            ?: Intent(context, MainActivity::class.java)
        launchIntent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        val pendingIntent = PendingIntent.getActivity(
            context,
            4100,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val title = if (success) "构建完成" else "构建失败"
        val text = "$owner/$repo · 运行 #$runId"
        val notification = NotificationCompat.Builder(context, channelId)
            .setSmallIcon(
                if (success) android.R.drawable.stat_sys_download_done
                else android.R.drawable.stat_sys_warning
            )
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(text))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_STATUS)
            .setAutoCancel(true)
            .setContentIntent(pendingIntent)
            .build()

        NotificationManagerCompat.from(context)
            .notify(4000 + (runId % 1000).toInt(), notification)
    }
}
