package com.waymark

import android.Manifest
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.util.Base64
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebView
import androidx.activity.BackEventCompat
import androidx.activity.OnBackPressedCallback
import androidx.core.content.IntentCompat
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.WebViewListener
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import com.waymark.alerts.Alerts
import com.waymark.alerts.DepartureWatch
import com.waymark.alerts.Notifications
import com.waymark.alerts.Schedule
import com.waymark.files.Documents
import com.waymark.share.Barcodes
import com.waymark.share.Exports
import com.waymark.widget.NextUpWidget
import java.io.IOException
import kotlin.coroutines.resume
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import org.json.JSONArray

/**
 * Waymark's native features, exposed to the page as the `Waymark` Capacitor
 * plugin (web side: src/platform/native.ts and src/state/shell.svelte.ts).
 *
 * Every method resolves `{ value }`, so the page's `callNative(name, params)`
 * stays generic. Events, each kept until the page subscribes so nothing from a
 * cold start is lost: `back`, `openBooking` (a reminder or the widget),
 * `sharedText` (an email), `openFile` (a trip file or a backup) and
 * `openCode` (a trip's QR code, read by the camera app).
 */
@CapacitorPlugin(
    name = "Waymark",
    permissions = [Permission(alias = WaymarkPlugin.NOTIFICATIONS, strings = [Manifest.permission.POST_NOTIFICATIONS])],
)
class WaymarkPlugin : Plugin() {

    private val scope = MainScope()

    // Enabled only while the page has something to dismiss or go back from.
    // Otherwise the system owns Back, which keeps the predictive
    // back-to-home animation working. While a Back gesture is under way the
    // page hears how far it has gone (`backProgress`), so the screen or sheet
    // it would close can follow the finger, and `backCancel` if it is let go.
    private val backCallback = object : OnBackPressedCallback(false) {
        override fun handleOnBackStarted(backEvent: BackEventCompat) =
            notifyListeners("backProgress", progressOf(backEvent))

        override fun handleOnBackProgressed(backEvent: BackEventCompat) =
            notifyListeners("backProgress", progressOf(backEvent))

        override fun handleOnBackCancelled() = notifyListeners("backCancel", JSObject())

        override fun handleOnBackPressed() = notifyListeners("back", JSObject())
    }

    private fun progressOf(event: BackEventCompat) = JSObject().apply {
        put("progress", event.progress.toDouble())
        put("edge", if (event.swipeEdge == BackEventCompat.EDGE_LEFT) "left" else "right")
    }

    override fun load() {
        activity.onBackPressedDispatcher.addCallback(activity, backCallback)
        bridge.addWebViewListener(object : WebViewListener() {
            override fun onRenderProcessGone(webView: WebView, detail: RenderProcessGoneDetail): Boolean {
                // The renderer crashed or was killed for memory. The WebView is
                // unusable now; rebuild the activity instead of crashing the app.
                activity.recreate()
                return true
            }
        })
        Notifications.createChannels(context)
        DepartureWatch.schedule(context)
        scope.launch { NextUpWidget.publishPreview(context) }
        handleIntent(activity.intent)
    }

    override fun handleOnNewIntent(intent: Intent) {
        super.handleOnNewIntent(intent)
        handleIntent(intent)
    }

    override fun handleOnDestroy() {
        scope.cancel()
        super.handleOnDestroy()
    }

    // ── From outside ────────────────────────────────────────────────

    private fun handleIntent(intent: Intent?) {
        intent ?: return
        when (intent.action) {
            MainActivity.ACTION_OPEN_BOOKING -> {
                val tripId = intent.getStringExtra(MainActivity.EXTRA_TRIP_ID) ?: return
                val segmentId = intent.getStringExtra(MainActivity.EXTRA_SEGMENT_ID) ?: return
                emit("openBooking", JSObject().put("tripId", tripId).put("segmentId", segmentId))
            }

            Intent.ACTION_SEND -> {
                val stream = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri::class.java)
                val text = intent.getStringExtra(Intent.EXTRA_TEXT)
                when {
                    stream != null -> openFile(stream)
                    !text.isNullOrBlank() -> emit("sharedText", JSObject().put("text", text.take(MAX_SHARED_CHARS)))
                }
            }

            Intent.ACTION_VIEW -> {
                val data = intent.data ?: return
                if (data.scheme == MainActivity.SHARE_SCHEME && data.host == "import") {
                    data.getQueryParameter("d")?.let { emit("openCode", JSObject().put("code", it)) }
                } else if (data.scheme == MainActivity.SHARE_SCHEME) {
                    // Any other waymark:// link, from a sibling app (style.md §14.1).
                    emit("link", JSObject().put("url", data.toString().take(MAX_LINK_CHARS)))
                } else {
                    openFile(data)
                }
            }
        }
    }

    /**
     * A trip file, a backup, a calendar file or a wallet pass, read here
     * because the page cannot open a content URI. A pass is a zip, so it goes
     * over as base64; everything else as text.
     */
    private fun openFile(uri: Uri) {
        scope.launch {
            val event = try {
                val bytes = withContext(Dispatchers.IO) { readBytes(uri) }
                when {
                    bytes == null -> JSObject().put("problem", "It is too large to be a Waymark trip.")
                    bytes.isZip() -> JSObject().put("base64", Base64.encodeToString(bytes, Base64.NO_WRAP))
                    else -> JSObject().put("text", bytes.toString(Charsets.UTF_8))
                }
            } catch (e: IOException) {
                JSObject().put("problem", "It may have moved, or no longer be there. (${e.message})")
            } catch (e: SecurityException) {
                JSObject().put("problem", "Waymark was not allowed to read it. (${e.message})")
            }
            emit("openFile", event)
        }
    }

    /** The file's bytes, or null when it is larger than any trip could be. */
    private fun readBytes(uri: Uri): ByteArray? {
        val stream = context.contentResolver.openInputStream(uri) ?: throw IOException("Nothing to read")
        return stream.use { input ->
            val bytes = input.readNBytesCompat(MAX_FILE_BYTES + 1)
            if (bytes.size > MAX_FILE_BYTES) null else bytes
        }
    }

    private fun ByteArray.isZip() =
        size > 4 && this[0] == 0x50.toByte() && this[1] == 0x4b.toByte() && this[2] == 0x03.toByte() && this[3] == 0x04.toByte()

    private fun java.io.InputStream.readNBytesCompat(limit: Int): ByteArray {
        val out = java.io.ByteArrayOutputStream()
        val buffer = ByteArray(BUFFER_BYTES)
        while (out.size() < limit) {
            val read = read(buffer, 0, minOf(buffer.size, limit - out.size()))
            if (read < 0) break
            out.write(buffer, 0, read)
        }
        return out.toByteArray()
    }

    private fun emit(name: String, data: JSObject) = notifyListeners(name, data, true)

    // ── Calls from the page ─────────────────────────────────────────

    /** Run [block] and resolve the call with `{ value }`. */
    private fun respond(call: PluginCall, block: suspend () -> Any?) {
        scope.launch {
            try {
                val result = JSObject()
                block()?.let { result.put("value", it) }
                call.resolve(result)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                call.reject(e.message ?: e.toString())
            }
        }
    }

    private fun PluginCall.require(key: String): String =
        getString(key) ?: throw IllegalArgumentException("Missing \"$key\"")

    /**
     * The page has drawn the shelf: the moment the app is usable, which
     * Android reports as "Fully drawn" and the cold start check in CI times.
     */
    @PluginMethod
    fun ready(call: PluginCall) = respond(call) {
        activity.reportFullyDrawn()
        null
    }

    @PluginMethod
    fun setBackHandler(call: PluginCall) = respond(call) {
        backCallback.isEnabled = call.getBoolean("enabled", false) == true
        null
    }

    // The Kotlin app's trips, once.

    @PluginMethod
    fun readHandover(call: PluginCall) = respond(call) { withContext(Dispatchers.IO) { Handover.read(context) } }

    @PluginMethod
    fun removeHandover(call: PluginCall) = respond(call) {
        withContext(Dispatchers.IO) { Handover.remove(context) }
        true
    }

    @PluginMethod
    fun handoverStranded(call: PluginCall) = respond(call) {
        withContext(Dispatchers.IO) { Handover.stranded(context) }
    }

    // Codes, files and printing.

    @PluginMethod
    fun readCode(call: PluginCall) = respond(call) {
        val image = call.require("image")
        withContext(Dispatchers.Default) { Barcodes.read(Base64.decode(image, Base64.DEFAULT)) }
    }

    @PluginMethod
    fun shareFile(call: PluginCall) = respond(call) {
        Exports.share(
            activity,
            name = call.require("name"),
            text = call.require("text"),
            mime = call.getString("type")?.ifEmpty { null } ?: "application/octet-stream",
            title = call.getString("title") ?: call.require("name"),
        )
        true
    }

    /** Plain words to the share sheet: a message, not a file. */
    @PluginMethod
    fun shareText(call: PluginCall) = respond(call) {
        Exports.shareText(activity, call.require("text"), call.getString("title") ?: "Waymark")
        true
    }

    /** A file made on the page as bytes (base64), to the share sheet. */
    @PluginMethod
    fun shareBytes(call: PluginCall) = respond(call) {
        Exports.share(
            activity,
            name = call.require("name"),
            bytes = Base64.decode(call.require("data"), Base64.DEFAULT),
            mime = call.getString("type")?.ifEmpty { null } ?: "application/octet-stream",
            title = call.getString("title") ?: call.require("name"),
        )
        true
    }

    @PluginMethod
    fun print(call: PluginCall) = respond(call) {
        suspendCancellableCoroutine { done ->
            Exports.print(activity, bridge.webView, call.getString("name") ?: "Waymark") {
                if (done.isActive) done.resume(true)
            }
        }
    }

    // Tickets, backups and the sibling apps.

    @PluginMethod
    fun openDocument(call: PluginCall) = respond(call) {
        val bytes = Base64.decode(call.require("data"), Base64.DEFAULT)
        Documents.open(activity, call.require("name"), call.getString("mime") ?: "application/octet-stream", bytes)
    }

    @PluginMethod
    fun setBright(call: PluginCall) = respond(call) {
        Documents.bright(activity, call.getBoolean("on", false) == true)
        true
    }

    @PluginMethod
    fun writeBackup(call: PluginCall) = respond(call) {
        Documents.writeBackup(context, call.require("name"), call.require("text"), call.getInt("keep", 5) ?: 5)
    }

    @PluginMethod
    fun canOpenUrl(call: PluginCall) = respond(call) { Documents.canOpen(context, call.require("url")) }

    @PluginMethod
    fun openUrl(call: PluginCall) = respond(call) { Documents.openUrl(activity, call.require("url")) }

    // Reminders, the journey under way, and the widget.

    @PluginMethod
    fun schedule(call: PluginCall) = respond(call) {
        val schedule = Schedule.fromJson(call.data)
        withContext(Dispatchers.IO) { Alerts.update(context, schedule) }
        schedule.reminders.size
    }

    @PluginMethod
    fun updateWidget(call: PluginCall) = respond(call) {
        val entries = call.data.optJSONArray("entries") ?: JSONArray()
        NextUpWidget.save(context, entries)
        true
    }

    /** True if reminders may be posted, asking on Android 13 and later if they may not yet. */
    @PluginMethod
    fun requestNotifications(call: PluginCall) {
        when {
            Notifications.granted(context) -> respond(call) { true }

            // Below Android 13 there is no prompt: they are off in system settings.
            Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU -> respond(call) { false }

            else -> requestPermissionForAlias(NOTIFICATIONS, call, "onNotificationPermission")
        }
    }

    /** Whether reminders may be posted, without asking. */
    @PluginMethod
    fun notificationsAllowed(call: PluginCall) = respond(call) { Notifications.granted(context) }

    /**
     * The app's notification settings: once reminders have been turned down,
     * the system no longer asks, so this is the only way back.
     */
    @PluginMethod
    fun openNotificationSettings(call: PluginCall) = respond(call) {
        activity.startActivity(
            Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        )
        true
    }

    /**
     * The clipboard's text, for a pasted booking email: the WebView cannot
     * read the clipboard itself. Android shows its own "pasted" notice.
     */
    @PluginMethod
    fun readClipboard(call: PluginCall) = respond(call) {
        val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        val clip = clipboard.primaryClip
        if (clip == null || clip.itemCount == 0) {
            null
        } else {
            clip.getItemAt(0).coerceToText(context)?.toString()?.take(MAX_SHARED_CHARS)
        }
    }

    @PermissionCallback
    fun onNotificationPermission(call: PluginCall) = respond(call) {
        val granted = Notifications.granted(context)
        // Anything that fell due while they were off is posted now.
        if (granted) withContext(Dispatchers.IO) { Alerts.check(context) }
        granted
    }

    companion object {
        const val NOTIFICATIONS = "notifications"

        /** An email is kilobytes; cap absurdly large shares. */
        private const val MAX_SHARED_CHARS = 200_000

        // Matches MAX_LINK_LENGTH in src/platform/links.ts; longer links are dropped there.
        private const val MAX_LINK_CHARS = 8_192

        /** As MAX_FILE_BYTES in src/share/files.ts: larger than any real archive by far. */
        private const val MAX_FILE_BYTES = 16 * 1024 * 1024
        private const val BUFFER_BYTES = 64 * 1024
    }
}
