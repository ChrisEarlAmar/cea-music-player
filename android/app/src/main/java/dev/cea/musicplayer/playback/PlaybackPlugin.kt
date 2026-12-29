package dev.cea.musicplayer.playback

import android.content.ComponentName
import androidx.core.content.ContextCompat
import androidx.media3.common.Player
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.google.common.util.concurrent.ListenableFuture
import dev.cea.musicplayer.core.QueueException
import org.json.JSONObject

/**
 * Bridge to the native player. A MediaController keeps the service bound and
 * carries transport commands; queue commands go to the engine in-process.
 */
@CapacitorPlugin(name = "Playback")
class PlaybackPlugin : Plugin() {
    private var future: ListenableFuture<MediaController>? = null

    private fun withPlayer(call: PluginCall, action: (MediaController, PlaybackEngine) -> Unit) {
        activity.runOnUiThread {
            val connection = future ?: MediaController.Builder(
                context,
                SessionToken(context, ComponentName(context, PlaybackService::class.java)),
            ).buildAsync().also { future = it }
            connection.addListener(
                {
                    try {
                        val controller = connection.get()
                        val engine = PlaybackService.engine ?: throw IllegalStateException("no engine")
                        engine.onSnapshot = { notifyListeners("snapshot", toJs(it)) }
                        action(controller, engine)
                        // Controller commands are asynchronous; the listener delivers the
                        // observed state that follows.
                        call.resolve(toJs(engine.snapshot()))
                    } catch (failure: QueueException) {
                        call.reject("The queue command was rejected", failure.code)
                    } catch (failure: Exception) {
                        if (future === connection && !connection.isCancelled && connection.isDone) {
                            MediaController.releaseFuture(connection)
                            future = null
                        }
                        call.reject("The player is unavailable", "PLAYBACK_UNAVAILABLE")
                    }
                },
                ContextCompat.getMainExecutor(context),
            )
        }
    }

    private fun toJs(json: JSONObject) = JSObject.fromJSONObject(json)

    private fun entries(call: PluginCall): List<JSONObject> {
        val array = call.getArray("entries") ?: throw QueueException("VALIDATION_FAILED")
        if (array.length() == 0) throw QueueException("VALIDATION_FAILED")
        return List(array.length()) { array.getJSONObject(it) }
    }

    private fun required(call: PluginCall, key: String): String =
        call.getString(key) ?: throw QueueException("VALIDATION_FAILED")

    @PluginMethod
    fun getSnapshot(call: PluginCall) = withPlayer(call) { _, _ -> }

    @PluginMethod
    fun setQueue(call: PluginCall) = withPlayer(call) { _, engine ->
        engine.setQueue(entries(call), required(call, "startEntryId"), call.getBoolean("play") ?: false)
    }

    @PluginMethod
    fun play(call: PluginCall) = withPlayer(call) { player, _ ->
        if (player.playbackState == Player.STATE_IDLE) player.prepare()
        if (player.playbackState == Player.STATE_ENDED) player.seekTo(0L)
        player.play()
    }

    @PluginMethod
    fun pause(call: PluginCall) = withPlayer(call) { player, _ -> player.pause() }

    @PluginMethod
    fun seekTo(call: PluginCall) = withPlayer(call) { player, _ ->
        val position = call.getDouble("positionMs")?.toLong() ?: throw QueueException("VALIDATION_FAILED")
        val duration = player.duration
        // A finished track still has playWhenReady set, so seeking back would start it again.
        if (player.playbackState == Player.STATE_ENDED) player.pause()
        player.seekTo(if (duration > 0) position.coerceIn(0L, duration) else position.coerceAtLeast(0L))
    }

    @PluginMethod
    fun skip(call: PluginCall) = withPlayer(call) { player, engine ->
        if (required(call, "direction") == "next") engine.skipNext() else player.seekToPrevious()
    }

    @PluginMethod
    fun selectEntry(call: PluginCall) = withPlayer(call) { _, engine -> engine.select(required(call, "entryId")) }

    @PluginMethod
    fun insertEntries(call: PluginCall) = withPlayer(call) { _, engine ->
        engine.insert(entries(call), call.getString("afterEntryId"), required(call, "expectedQueueRevision"))
    }

    @PluginMethod
    fun removeEntry(call: PluginCall) = withPlayer(call) { _, engine ->
        engine.remove(required(call, "entryId"), required(call, "expectedQueueRevision"))
    }

    @PluginMethod
    fun moveEntry(call: PluginCall) = withPlayer(call) { _, engine ->
        engine.move(required(call, "entryId"), call.getString("beforeEntryId"), required(call, "expectedQueueRevision"))
    }

    @PluginMethod
    fun setModes(call: PluginCall) = withPlayer(call) { _, engine ->
        engine.setModes(call.getString("repeatMode"), call.getBoolean("shuffleEnabled"))
    }

    @PluginMethod
    fun refreshTrackMetadata(call: PluginCall) = withPlayer(call) { _, engine ->
        engine.refreshMetadata(call.getObject("track") ?: throw QueueException("VALIDATION_FAILED"))
    }

    override fun handleOnDestroy() {
        activity.runOnUiThread {
            PlaybackService.engine?.onSnapshot = null
            future?.let { MediaController.releaseFuture(it) }
            future = null
        }
    }
}
