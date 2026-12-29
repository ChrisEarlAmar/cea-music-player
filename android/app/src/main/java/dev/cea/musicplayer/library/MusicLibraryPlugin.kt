package dev.cea.musicplayer.library

import android.Manifest
import android.content.ContentUris
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaMetadataRetriever
import android.util.Base64
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import android.provider.Settings
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

/** Read-only MediaStore discovery. Audio bytes never cross the bridge. */
@CapacitorPlugin(
    name = "MusicLibrary",
    permissions = [
        Permission(alias = "audio", strings = [Manifest.permission.READ_MEDIA_AUDIO]),
        Permission(alias = "storage", strings = [Manifest.permission.READ_EXTERNAL_STORAGE]),
    ],
)
class MusicLibraryPlugin : Plugin() {
    private val worker = Executors.newSingleThreadExecutor()
    private val artworkWorkers = Executors.newFixedThreadPool(2)
    private val enumerations = ConcurrentHashMap<String, Int>() // id -> page size

    private val alias get() = if (Build.VERSION.SDK_INT >= 33) "audio" else "storage"
    private val prefs get() = context.getSharedPreferences("library", 0)

    private fun access(): JSObject {
        val state = when {
            getPermissionState(alias) == PermissionState.GRANTED -> "granted"
            getPermissionState(alias) == PermissionState.DENIED ->
                if (prefs.getBoolean("asked", false)) "settingsRequired" else "denied"
            else -> "prompt"
        }
        return JSObject().put("state", state)
    }

    @PluginMethod
    fun ping(call: PluginCall) {
        call.resolve(JSObject().put("value", "cea-native").put("apiLevel", Build.VERSION.SDK_INT))
    }

    @PluginMethod
    fun getAudioAccess(call: PluginCall) = call.resolve(access())

    @PluginMethod
    fun requestAudioAccess(call: PluginCall) {
        if (getPermissionState(alias) == PermissionState.GRANTED) call.resolve(access())
        else requestPermissionForAlias(alias, call, "onPermission")
    }

    @PermissionCallback
    private fun onPermission(call: PluginCall) {
        // "denied" with no rationale after a request means Android will not ask again.
        val permanentlyDenied = getPermissionState(alias) == PermissionState.DENIED
        prefs.edit().putBoolean("asked", permanentlyDenied).apply()
        call.resolve(access())
    }

    @PluginMethod
    fun openAppSettings(call: PluginCall) {
        val intent = Intent(
            Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
            Uri.fromParts("package", context.packageName, null),
        )
        context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        call.resolve()
    }

    @PluginMethod
    fun beginEnumeration(call: PluginCall) {
        val id = UUID.randomUUID().toString()
        enumerations[id] = (call.getInt("pageSize") ?: 200).coerceIn(1, 500)
        page(call, id, 0L)
    }

    @PluginMethod
    fun nextEnumerationPage(call: PluginCall) {
        val id = call.getString("enumerationId")
        val cursor = call.getString("cursor")?.toLongOrNull()
        if (id == null || cursor == null || !enumerations.containsKey(id)) {
            call.reject("The scan expired", "SCAN_EXPIRED")
            return
        }
        page(call, id, cursor)
    }

    @PluginMethod
    fun cancelEnumeration(call: PluginCall) {
        call.getString("enumerationId")?.let { enumerations.remove(it) }
        call.resolve()
    }

    /** The embedded cover, read from the file itself so that edits show at once. */
    @PluginMethod
    fun getArtwork(call: PluginCall) {
        val uri = call.getString("uri")?.let(Uri::parse)
        if (uri == null || uri.scheme != "content" || uri.authority != MediaStore.AUTHORITY) {
            call.reject("Not a library item", "VALIDATION_FAILED")
            return
        }
        val size = (call.getInt("size") ?: 256).coerceIn(64, 1024)
        artworkWorkers.execute {
            val dataUrl = try { thumbnail(uri, size) } catch (failure: Exception) { null }
            call.resolve(JSObject().put("dataUrl", dataUrl ?: JSONObject.NULL))
        }
    }

    private fun thumbnail(uri: Uri, size: Int): String? {
        val retriever = MediaMetadataRetriever()
        val data = try {
            retriever.setDataSource(context, uri)
            retriever.embeddedPicture
        } finally {
            retriever.release()
        } ?: return null
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(data, 0, data.size, bounds)
        var sample = 1
        while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= size) sample *= 2
        val options = BitmapFactory.Options().apply { inSampleSize = sample }
        val bitmap = BitmapFactory.decodeByteArray(data, 0, data.size, options) ?: return null
        val output = ByteArrayOutputStream()
        bitmap.compress(Bitmap.CompressFormat.JPEG, 85, output)
        bitmap.recycle()
        return "data:image/jpeg;base64," + Base64.encodeToString(output.toByteArray(), Base64.NO_WRAP)
    }

    private fun page(call: PluginCall, enumerationId: String, after: Long) {
        if (getPermissionState(alias) != PermissionState.GRANTED) {
            call.reject("Audio access is required", "READ_PERMISSION_REQUIRED")
            return
        }
        val size = enumerations[enumerationId] ?: return call.reject("The scan expired", "SCAN_EXPIRED")
        worker.execute {
            try {
                call.resolve(query(enumerationId, after, size))
            } catch (failure: Exception) {
                call.reject("The media query failed", "SCAN_FAILED")
            }
        }
    }

    private fun query(enumerationId: String, after: Long, size: Int): JSObject {
        val columns = mutableListOf(
            MediaStore.Audio.Media._ID,
            MediaStore.Audio.Media.DISPLAY_NAME,
            MediaStore.Audio.Media.MIME_TYPE,
            MediaStore.Audio.Media.SIZE,
            MediaStore.Audio.Media.DATE_MODIFIED,
            MediaStore.Audio.Media.TITLE,
            MediaStore.Audio.Media.ARTIST,
            MediaStore.Audio.Media.ALBUM,
            MediaStore.Audio.Media.YEAR,
            MediaStore.Audio.Media.TRACK,
            MediaStore.Audio.Media.DURATION,
        )
        if (Build.VERSION.SDK_INT >= 29) columns.add(MediaStore.MediaColumns.VOLUME_NAME)
        if (Build.VERSION.SDK_INT >= 30) {
            columns.add(MediaStore.Audio.Media.ALBUM_ARTIST)
            columns.add(MediaStore.Audio.Media.GENRE)
        }

        val tracks = JSArray()
        var last = after
        var more = false
        val cursor = context.contentResolver.query(
            MediaStore.Audio.Media.EXTERNAL_CONTENT_URI,
            columns.toTypedArray(),
            "${MediaStore.Audio.Media._ID} > ? AND ${MediaStore.Audio.Media.MIME_TYPE} = ? " +
                "AND ${MediaStore.Audio.Media.IS_MUSIC} != 0",
            arrayOf(after.toString(), "audio/mpeg"),
            "${MediaStore.Audio.Media._ID} ASC",
        ) ?: throw IllegalStateException("no cursor")
        cursor.use { row ->
            fun text(column: String): String? {
                val index = row.getColumnIndex(column)
                if (index < 0 || row.isNull(index)) return null
                return row.getString(index).takeUnless { it.isEmpty() || it == "<unknown>" }
            }
            fun number(column: String): Long? {
                val index = row.getColumnIndex(column)
                return if (index < 0 || row.isNull(index)) null else row.getLong(index)
            }
            var count = 0
            while (row.moveToNext()) {
                if (count == size) {
                    more = true
                    break
                }
                val mediaId = row.getLong(0)
                val volume = text("volume_name") ?: "external"
                val uri = ContentUris.withAppendedId(MediaStore.Audio.Media.getContentUri(volume), mediaId)
                // MediaStore packs disc and track as disc * 1000 + track.
                val packed = number(MediaStore.Audio.Media.TRACK)?.toInt() ?: 0
                val source = JSObject()
                    .put("kind", "mediaStore")
                    .put("uri", uri.toString())
                    .put("volumeName", volume)
                    .put("mediaId", mediaId.toString())
                val modified = number(MediaStore.Audio.Media.DATE_MODIFIED) ?: 0
                val bytes = number(MediaStore.Audio.Media.SIZE)
                val track = JSObject().put("source", source)
                track.put("sourceRevision", "$modified:${bytes ?: 0}")
                track.put("displayName", text(MediaStore.Audio.Media.DISPLAY_NAME) ?: "")
                track.put("artworkVersion", modified.toString())
                fun nullable(key: String, value: Any?) = track.put(key, value ?: JSONObject.NULL)
                nullable("mimeType", text(MediaStore.Audio.Media.MIME_TYPE))
                nullable("sizeBytes", bytes?.toString())
                nullable("title", text(MediaStore.Audio.Media.TITLE))
                nullable("artist", text(MediaStore.Audio.Media.ARTIST))
                nullable("album", text(MediaStore.Audio.Media.ALBUM))
                nullable("albumArtist", text("album_artist"))
                nullable("genre", text("genre"))
                nullable("yearText", number(MediaStore.Audio.Media.YEAR)?.takeIf { it > 0 }?.toString())
                nullable("trackNumber", (packed % 1000).takeIf { it > 0 })
                nullable("trackTotal", null)
                nullable("discNumber", (packed / 1000).takeIf { it > 0 })
                nullable("discTotal", null)
                nullable("durationMs", number(MediaStore.Audio.Media.DURATION))
                tracks.put(track)
                last = mediaId
                count++
            }
        }

        val volumes = JSArray()
        if (Build.VERSION.SDK_INT >= 29) MediaStore.getExternalVolumeNames(context).forEach { volumes.put(it) }
        else volumes.put("external")
        if (!more) enumerations.remove(enumerationId)
        return JSObject()
            .put("enumerationId", enumerationId)
            .put("tracks", tracks)
            .put("nextCursor", if (more) last.toString() else JSONObject.NULL)
            .put("complete", !more)
            .put("completedVolumes", if (more) JSArray() else volumes)
            .put("unavailableVolumes", JSArray())
    }
}
