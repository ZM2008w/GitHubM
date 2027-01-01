package com.github.manager

import android.app.Service
import android.content.Intent
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/**
 * 普通后台服务：构建进行中时轮询 GitHub Actions 状态。
 *
 * 刻意不使用前台服务，因此不会在通知栏挂常驻通知。
 * App 切到后台后，系统允许的情况下会继续跑一段时间；进程被系统杀掉或用户划掉 App 后不再提醒。
 */
class BuildWatchService : Service() {
    companion object {
        const val ACTION_START = "com.github.manager.action.START_BUILD_WATCH"
        const val ACTION_STOP = "com.github.manager.action.STOP_BUILD_WATCH"
        private const val POLL_INTERVAL_MS = 5000L
        private const val HTTP_TIMEOUT_MS = 8000
    }

    private data class PollResult(
        val status: String?,
        val conclusion: String?,
        val fatal: Boolean,
    )

    private val handler = Handler(Looper.getMainLooper())
    private val executor = Executors.newSingleThreadExecutor()
    private val busy = AtomicBoolean(false)
    private var watching = false
    private var owner = ""
    private var repo = ""
    private var runId = 0L
    private var token = ""

    private val pollRunnable: Runnable = object : Runnable {
        override fun run() {
            if (!watching) return
            if (!busy.compareAndSet(false, true)) {
                handler.postDelayed(this, 1000L)
                return
            }
            val o = owner
            val r = repo
            val id = runId
            val t = token
            val started = runCatching {
                executor.execute {
                    val result = fetchRun(o, r, id, t)
                    handler.post {
                        busy.set(false)
                        if (!watching || id != runId) return@post
                        if (result != null) {
                            if (result.fatal) {
                                stopWatching()
                                stopSelf()
                                return@post
                            }
                            if (result.status == "completed") {
                                val conclusion = result.conclusion ?: "unknown"
                                stopWatching()
                                BuildNotification.postResult(
                                    applicationContext,
                                    id,
                                    o,
                                    r,
                                    conclusion == "success",
                                    conclusion,
                                )
                                stopSelf()
                                return@post
                            }
                        }
                        if (watching) handler.postDelayed(pollRunnable, POLL_INTERVAL_MS)
                    }
                }
            }.isSuccess
            if (!started) busy.set(false)
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                stopWatching()
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_START -> {
                val o = intent.getStringExtra("owner")?.trim().orEmpty()
                val r = intent.getStringExtra("repo")?.trim().orEmpty()
                val id = intent.getStringExtra("runId")?.toLongOrNull() ?: 0L
                if (o.isBlank() || r.isBlank() || id <= 0L) {
                    stopWatching()
                    stopSelf()
                    return START_NOT_STICKY
                }
                val newToken = intent.getStringExtra("token").orEmpty()
                val same = watching && owner == o && repo == r && runId == id
                owner = o
                repo = r
                runId = id
                token = newToken
                if (!same) {
                    watching = true
                    handler.removeCallbacks(pollRunnable)
                    handler.post(pollRunnable)
                }
                return START_NOT_STICKY
            }
        }
        return START_NOT_STICKY
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        stopWatching()
        stopSelf()
        super.onTaskRemoved(rootIntent)
    }

    override fun onDestroy() {
        stopWatching()
        runCatching { executor.shutdownNow() }
        super.onDestroy()
    }

    private fun stopWatching() {
        watching = false
        handler.removeCallbacks(pollRunnable)
    }

    private fun fetchRun(owner: String, repo: String, runId: Long, token: String): PollResult? {
        var conn: HttpURLConnection? = null
        return try {
            val url = URL("https://api.github.com/repos/$owner/$repo/actions/runs/$runId")
            conn = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = HTTP_TIMEOUT_MS
                readTimeout = HTTP_TIMEOUT_MS
                setRequestProperty("Accept", "application/vnd.github+json")
                setRequestProperty("X-GitHub-Api-Version", "2022-11-28")
                setRequestProperty("User-Agent", "GitHubM-Android")
                if (token.isNotBlank()) {
                    setRequestProperty("Authorization", "Bearer $token")
                }
            }
            val code = conn.responseCode
            if (code == 401 || code == 403 || code == 404 || code == 422) {
                // 没权限、限流或运行记录已不存在：停止轮询，避免一直空转
                return PollResult(null, null, true)
            }
            if (code !in 200..299) return PollResult(null, null, false)
            val body = conn.inputStream.bufferedReader().use { it.readText() }
            val json = JSONObject(body)
            val status = json.optString("status", "")
            val conclusion = if (json.isNull("conclusion")) {
                null
            } else {
                json.optString("conclusion", "").takeIf { it.isNotBlank() }
            }
            PollResult(status, conclusion, false)
        } catch (_: Exception) {
            PollResult(null, null, false)
        } finally {
            conn?.disconnect()
        }
    }
}
