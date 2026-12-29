package dev.cea.musicplayer.playback

import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.ShuffleOrder
import dev.cea.musicplayer.core.QueueException
import dev.cea.musicplayer.core.QueueModel
import dev.cea.musicplayer.core.QueueState
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

/**
 * Owns the queue on top of the single ExoPlayer. All methods run on the main
 * thread. The player's playlist is kept in canonical order; shuffle is expressed
 * as a ShuffleOrder so transitions never need JavaScript.
 */
@OptIn(markerClass = [UnstableApi::class])
class PlaybackEngine(private val player: ExoPlayer, private val store: PlaybackStore) : Player.Listener {
    var onSnapshot: ((JSONObject) -> Unit)? = null

    private val sessionId = UUID.randomUUID().toString()
    private var sequence = 0L
    private var queue = QueueState()
    private val entries = HashMap<String, JSONObject>()
    private var error: JSONObject? = null
    private var failures = 0
    private val handler = Handler(Looper.getMainLooper())

    private val checkpoint = object : Runnable {
        override fun run() {
            if (!player.isPlaying) return
            persist()
            handler.postDelayed(this, CHECKPOINT_MS)
        }
    }

    init {
        restore()
        player.addListener(this)
    }

    fun release() {
        persist()
        handler.removeCallbacks(checkpoint)
        player.removeListener(this)
    }

    // ---- commands ---------------------------------------------------------

    fun setQueue(items: List<JSONObject>, startEntryId: String, play: Boolean) {
        val ids = items.map { it.getString("entryId") }
        if (startEntryId !in ids) throw QueueException("QUEUE_ENTRY_NOT_FOUND")
        queue = QueueModel.replace(queue, ids, startEntryId)
        entries.clear()
        items.forEach { entries[it.getString("entryId")] = it }
        error = null
        failures = 0
        player.setMediaItems(items.map(::mediaItem), ids.indexOf(startEntryId), 0L)
        applyOrder()
        player.prepare()
        player.playWhenReady = play
        changed()
    }

    fun insert(items: List<JSONObject>, afterEntryId: String?, revision: String) {
        val ids = items.map { it.getString("entryId") }
        val wasEmpty = queue.entries.isEmpty()
        queue = QueueModel.insert(queue, ids, afterEntryId, revision.toLongOrNull() ?: -1)
        items.forEach { entries[it.getString("entryId")] = it }
        player.addMediaItems(queue.entries.indexOf(ids.first()), items.map(::mediaItem))
        applyOrder()
        if (wasEmpty) player.prepare() // loads paused: playWhenReady is unchanged
        changed()
    }

    fun remove(entryId: String, revision: String) {
        val index = queue.entries.indexOf(entryId)
        queue = QueueModel.remove(queue, entryId, revision.toLongOrNull() ?: -1)
        entries.remove(entryId)
        player.removeMediaItem(index)
        applyOrder()
        if (queue.entries.isEmpty()) {
            player.pause()
            player.stop()
        }
        changed()
    }

    fun move(entryId: String, beforeEntryId: String?, revision: String) {
        val from = queue.entries.indexOf(entryId)
        queue = QueueModel.move(queue, entryId, beforeEntryId, revision.toLongOrNull() ?: -1)
        player.moveMediaItem(from, queue.entries.indexOf(entryId))
        changed()
    }

    fun select(entryId: String) {
        val index = queue.entries.indexOf(entryId)
        if (index < 0) throw QueueException("QUEUE_ENTRY_NOT_FOUND")
        player.seekTo(index, 0L)
        if (player.playbackState == Player.STATE_IDLE) player.prepare()
    }

    fun setModes(repeatMode: String?, shuffle: Boolean?) {
        repeatMode?.let {
            player.repeatMode = when (it) {
                "one" -> Player.REPEAT_MODE_ONE
                "all" -> Player.REPEAT_MODE_ALL
                else -> Player.REPEAT_MODE_OFF
            }
        }
        shuffle?.let {
            queue = QueueModel.setShuffle(queue, it, currentEntryId())
            applyOrder()
        }
        changed()
    }

    fun skipNext() {
        if (player.hasNextMediaItem()) {
            player.seekToNextMediaItem()
        } else if (player.duration != C.TIME_UNSET) {
            // Explicit Next on the last entry with repeat off ends paused.
            player.pause()
            player.seekTo(player.duration)
        }
    }

    fun refreshMetadata(track: JSONObject) {
        val trackId = track.getString("trackId")
        val position = player.currentPosition
        val current = player.currentMediaItemIndex
        queue.entries.forEachIndexed { index, id ->
            val entry = entries[id] ?: return@forEachIndexed
            if (entry.optString("trackId") != trackId) return@forEachIndexed
            for (key in listOf("title", "artist", "album", "artworkVersion")) entry.put(key, track.opt(key))
            player.replaceMediaItem(index, mediaItem(entry))
        }
        applyOrder()
        if (queue.entries.isNotEmpty()) player.seekTo(current, position)
        changed()
    }

    /** Releases every descriptor on `uri` before the file is rewritten. Leaves playback paused. */
    fun releaseSource(uri: String) {
        if (entries.values.none { it.getJSONObject("source").getString("uri") == uri }) return
        player.pause()
        player.stop() // keeps the playlist and position, drops loaders and buffers
        persist()
    }

    fun reopen() {
        if (queue.entries.isNotEmpty() && player.playbackState == Player.STATE_IDLE) player.prepare()
    }

    // ---- state ------------------------------------------------------------

    fun snapshot(): JSONObject {
        val state = when {
            error != null -> "error"
            queue.entries.isEmpty() -> "idle"
            player.playbackState == Player.STATE_BUFFERING -> "buffering"
            player.playbackState == Player.STATE_ENDED -> "ended"
            player.playbackState == Player.STATE_READY -> "ready"
            else -> "idle"
        }
        val duration = player.duration.takeIf { it != C.TIME_UNSET }
        return JSONObject()
            .put("sessionId", sessionId)
            .put("sequence", ++sequence)
            .put("queueRevision", queue.revision.toString())
            .put("queue", JSONArray(queue.entries.map { entries.getValue(it) }))
            .put("playbackOrder", JSONArray(queue.order))
            .put("currentEntryId", currentEntryId() ?: JSONObject.NULL)
            .put("state", state)
            .put("isPlaying", player.isPlaying)
            .put("positionMs", player.currentPosition)
            .put("durationMs", duration ?: JSONObject.NULL)
            .put("seekable", player.isCurrentMediaItemSeekable)
            .put("repeatMode", repeatName())
            .put("shuffleEnabled", queue.shuffle)
            .put("sampledAtMonotonicMs", SystemClock.elapsedRealtime())
            .put("error", error ?: JSONObject.NULL)
    }

    override fun onEvents(player: Player, events: Player.Events) {
        if (events.contains(Player.EVENT_IS_PLAYING_CHANGED)) {
            handler.removeCallbacks(checkpoint)
            if (player.isPlaying) handler.postDelayed(checkpoint, CHECKPOINT_MS)
        }
        if (player.playbackState == Player.STATE_READY) {
            failures = 0
            error = null
        }
        changed()
    }

    /** Skip unplayable items, at most once per queue traversal. */
    override fun onPlayerError(failure: PlaybackException) {
        failures++
        if (failures < queue.entries.size && player.hasNextMediaItem()) {
            player.seekToNextMediaItem()
            player.prepare()
        } else {
            error = JSONObject()
                .put("code", "PLAYBACK_FAILED")
                .put("message", failure.errorCodeName)
                .put("retryable", true)
        }
    }

    private fun changed() {
        persist()
        onSnapshot?.invoke(snapshot())
    }

    private fun currentEntryId(): String? = queue.entries.getOrNull(player.currentMediaItemIndex)

    private fun repeatName() = when (player.repeatMode) {
        Player.REPEAT_MODE_ONE -> "one"
        Player.REPEAT_MODE_ALL -> "all"
        else -> "off"
    }

    private fun applyOrder() {
        player.shuffleModeEnabled = queue.shuffle
        if (queue.shuffle) player.setShuffleOrder(ShuffleOrder.DefaultShuffleOrder(queue.orderIndices(), 0L))
    }

    private fun mediaItem(entry: JSONObject): MediaItem {
        fun text(key: String) = if (entry.isNull(key)) null else entry.optString(key)
        val metadata = MediaMetadata.Builder()
            .setTitle(text("title"))
            .setArtist(text("artist"))
            .setAlbumTitle(text("album"))
        text("artworkUri")?.let { metadata.setArtworkUri(Uri.parse(it)) }
        return MediaItem.Builder()
            .setMediaId(entry.getString("entryId"))
            .setUri(entry.getJSONObject("source").getString("uri"))
            .setMediaMetadata(metadata.build())
            .build()
    }

    // ---- persistence ------------------------------------------------------

    private fun persist() {
        store.save(
            JSONObject()
                .put("queue", JSONArray(queue.entries.map { entries.getValue(it) }))
                .put("order", JSONArray(queue.order))
                .put("shuffle", queue.shuffle)
                .put("revision", queue.revision)
                .put("current", currentEntryId() ?: JSONObject.NULL)
                .put("positionMs", player.currentPosition)
                .put("repeatMode", repeatName()),
        )
    }

    /** Always restores paused. */
    private fun restore() {
        val saved = store.load() ?: return
        try {
            val items = saved.getJSONArray("queue").let { list -> List(list.length()) { list.getJSONObject(it) } }
            if (items.isEmpty()) return
            val order = saved.getJSONArray("order").let { list -> List(list.length()) { list.getString(it) } }
            val ids = items.map { it.getString("entryId") }
            require(order.size == ids.size && order.toSet() == ids.toSet())
            queue = QueueState(ids, order, saved.getBoolean("shuffle"), saved.getLong("revision"))
            items.forEach { entries[it.getString("entryId")] = it }
            val index = ids.indexOf(saved.optString("current")).coerceAtLeast(0)
            player.playWhenReady = false
            player.setMediaItems(items.map(::mediaItem), index, saved.optLong("positionMs"))
            player.repeatMode = when (saved.optString("repeatMode")) {
                "one" -> Player.REPEAT_MODE_ONE
                "all" -> Player.REPEAT_MODE_ALL
                else -> Player.REPEAT_MODE_OFF
            }
            applyOrder()
            player.prepare()
        } catch (failure: Exception) {
            queue = QueueState()
            entries.clear()
            player.clearMediaItems()
        }
    }

    private companion object {
        const val CHECKPOINT_MS = 5_000L
    }
}
