package dev.cea.musicplayer.metadata

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.IntentSender
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import androidx.activity.result.ActivityResult
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import dev.cea.musicplayer.core.ArtworkEdit
import dev.cea.musicplayer.core.ConsentRequired
import dev.cea.musicplayer.core.Field
import dev.cea.musicplayer.core.Hashes
import dev.cea.musicplayer.core.Mp3Inspector
import dev.cea.musicplayer.core.Operation
import dev.cea.musicplayer.core.Phase
import dev.cea.musicplayer.core.PlaybackLease
import dev.cea.musicplayer.core.TagEdit
import dev.cea.musicplayer.core.WriteCoordinator
import dev.cea.musicplayer.core.WriteException
import dev.cea.musicplayer.playback.PlaybackService
import org.json.JSONObject
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

@CapacitorPlugin(
    name = "MusicTags",
    permissions = [Permission(alias = "write", strings = [Manifest.permission.WRITE_EXTERNAL_STORAGE])],
)
class MusicTagsPlugin : Plugin() {
    private val worker = Executors.newSingleThreadExecutor()
    private val main = Handler(Looper.getMainLooper())

    private lateinit var source: MediaStoreSource
    private lateinit var artwork: ArtworkStore
    private lateinit var coordinator: WriteCoordinator
    private lateinit var consent: ActivityResultLauncher<IntentSenderRequest>
    private var consentCall: Pair<PluginCall, String>? = null

    private val lease = object : PlaybackLease {
        override fun acquire(source: String) = onMain { PlaybackService.engine?.releaseSource(source) }
        override fun release(source: String, rewritten: Boolean) {
            onMain { PlaybackService.engine?.reopen() }
        }
    }

    /** Returns false if the main thread did not confirm in time. */
    private fun onMain(action: () -> Unit): Boolean {
        val done = CountDownLatch(1)
        var ok = false
        main.post {
            try {
                action()
                ok = true
            } finally {
                done.countDown()
            }
        }
        return done.await(3, TimeUnit.SECONDS) && ok
    }

    override fun load() {
        source = MediaStoreSource(context.contentResolver)
        artwork = ArtworkStore(File(context.noBackupFilesDir, "artwork"), context.contentResolver)
        // noBackupFilesDir is private and never treated as evictable cache.
        coordinator = WriteCoordinator(
            File(context.noBackupFilesDir, "writes").apply { mkdirs() }, source, NativeTagWriter(), lease,
        )
        consent = bridge.registerForActivityResult(ActivityResultContracts.StartIntentSenderForResult()) {
            val (call, id) = consentCall ?: return@registerForActivityResult
            consentCall = null
            run(call) {
                if (it.resultCode == Activity.RESULT_OK) coordinator.execute(id).toJs()
                else coordinator.cancel(id, "WRITE_CONSENT_DENIED").second.toJs()
            }
        }
        worker.execute { runCatching { coordinator.recover() } }
    }

    private fun run(call: PluginCall, block: () -> JSObject?) {
        worker.execute {
            try {
                call.resolve(block() ?: JSObject())
            } catch (failure: WriteException) {
                call.reject(failure.message ?: failure.code, failure.code)
            } catch (failure: SecurityException) {
                call.reject("Audio access is required", "READ_PERMISSION_REQUIRED")
            } catch (failure: java.io.FileNotFoundException) {
                call.reject("The file is no longer available", "SOURCE_MISSING")
            } catch (failure: Throwable) {
                call.reject("The operation failed", "WRITE_FAILED")
            }
        }
    }

    private fun uri(call: PluginCall): String =
        call.getObject("source")?.getString("uri") ?: throw WriteException("SOURCE_MISSING")

    private fun operationId(call: PluginCall): String =
        call.getString("operationId") ?: throw WriteException("OPERATION_NOT_FOUND")

    @PluginMethod
    fun readMetadata(call: PluginCall) = run(call) {
        val target = uri(call)
        val copy = File.createTempFile("read", ".mp3", context.cacheDir)
        try {
            source.open(target).use { input -> copy.outputStream().use { input.copyTo(it) } }
            val info = Mp3Inspector.inspect(copy)
            val fields = JSObject()
            fun nullable(key: String, value: Any?) = fields.put(key, value ?: JSONObject.NULL)
            val tags = info.fields
            nullable("title", tags.title)
            nullable("artist", tags.artist)
            nullable("album", tags.album)
            nullable("albumArtist", tags.albumArtist)
            nullable("genre", tags.genre)
            nullable("yearText", tags.yearText)
            nullable("trackNumber", tags.trackNumber)
            nullable("trackTotal", tags.trackTotal)
            nullable("discNumber", tags.discNumber)
            nullable("discTotal", tags.discTotal)
            val pictures = JSArray()
            info.pictures.forEach {
                pictures.put(
                    JSObject()
                        .put("type", if (it.type == 3) "Front Cover" else "Other (${it.type})")
                        .put("mimeType", it.mime)
                        .put("byteLength", it.data.size),
                )
            }
            val capabilities = JSObject()
                .put("readable", true)
                .put("editSupport", if (info.unsupported == null) "supported" else "unsupported")
                .put("writeAccess", "unknown")
            info.unsupported?.let { capabilities.put("reasonCode", it) }
            JSObject()
                .put("source", call.getObject("source"))
                .put("sourceRevision", Hashes.sha256(copy))
                .put("fields", fields)
                .put("rawTagVersion", info.id3v2Major?.let { "ID3v2.$it" } ?: JSONObject.NULL)
                .put("pictureSummary", pictures)
                .put("capabilities", capabilities)
                .put("warnings", JSArray())
        } finally {
            copy.delete()
        }
    }

    @PluginMethod
    fun pickArtwork(call: PluginCall) {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*")
        startActivityForResult(call, intent, "onImagePicked")
    }

    @ActivityCallback
    private fun onImagePicked(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        val uri = result.data?.data
        if (result.resultCode != Activity.RESULT_OK || uri == null) {
            call.reject("No image was chosen", "CANCELLED")
            return
        }
        run(call) {
            val staged = artwork.import(uri)
            JSObject()
                .put("stagedArtworkId", staged.id)
                .put("previewUri", staged.preview)
                .put("width", staged.width)
                .put("height", staged.height)
                .put("mimeType", "image/jpeg")
        }
    }

    @PluginMethod
    fun releaseStagedArtwork(call: PluginCall) = run(call) {
        call.getString("stagedArtworkId")?.let { artwork.release(it) }
        null
    }

    @PluginMethod
    fun prepareWrite(call: PluginCall) = run(call) {
        val patch = call.getObject("patch") ?: JSObject()
        val fields = LinkedHashMap<Field, String?>()
        for (key in patch.keys()) {
            val field = Field.fromKey(key) ?: throw WriteException("VALIDATION_FAILED")
            val change = patch.getJSONObject(key)
            fields[field] = when (change.getString("action")) {
                "set" -> change.get("value").toString()
                "clear" -> null
                else -> throw WriteException("VALIDATION_FAILED")
            }
        }
        val art = call.getObject("artwork")
        val artworkEdit = when (art?.getString("action")) {
            null, "unchanged" -> ArtworkEdit.Unchanged
            "removeFrontCover" -> ArtworkEdit.RemoveFront
            "replaceFrontCover" -> ArtworkEdit.ReplaceFront(
                artwork.read(art!!.getString("stagedArtworkId") ?: ""), "image/jpeg",
            )
            else -> throw WriteException("VALIDATION_FAILED")
        }
        coordinator.prepare(
            call.getString("requestId") ?: throw WriteException("VALIDATION_FAILED"),
            uri(call),
            call.getString("expectedSourceRevision") ?: "",
            TagEdit(fields, artworkEdit),
        ).toJs()
    }

    @PluginMethod
    fun executeWrite(call: PluginCall) {
        if (needsWritePermission()) {
            requestPermissionForAlias("write", call, "onWritePermission")
            return
        }
        execute(call)
    }

    private fun needsWritePermission() = Build.VERSION.SDK_INT <= 28 &&
        ContextCompat.checkSelfPermission(context, Manifest.permission.WRITE_EXTERNAL_STORAGE) !=
        PackageManager.PERMISSION_GRANTED

    @PermissionCallback
    private fun onWritePermission(call: PluginCall) {
        if (getPermissionState("write") == PermissionState.GRANTED) execute(call)
        else call.reject("Write access was declined", "WRITE_CONSENT_DENIED")
    }

    private fun execute(call: PluginCall) {
        worker.execute {
            val id = call.getString("operationId") ?: ""
            try {
                call.resolve(coordinator.execute(id).toJs())
            } catch (required: ConsentRequired) {
                val sender = required.token as? IntentSender
                if (sender == null) {
                    call.reject("This file cannot be written", "WRITE_CONSENT_DENIED")
                } else {
                    main.post {
                        consentCall = call to id
                        consent.launch(IntentSenderRequest.Builder(sender).build())
                    }
                }
            } catch (failure: WriteException) {
                call.reject(failure.message ?: failure.code, failure.code)
            } catch (failure: Throwable) {
                call.reject("The write failed", "WRITE_FAILED")
            }
        }
    }

    @PluginMethod
    fun getWriteStatus(call: PluginCall) = run(call) { coordinator.status(operationId(call)).toJs() }

    @PluginMethod
    fun cancelWrite(call: PluginCall) = run(call) {
        val (accepted, operation) = coordinator.cancel(operationId(call))
        JSObject().put("accepted", accepted).put("operation", operation.toJs())
    }

    @PluginMethod
    fun listRecoverableWrites(call: PluginCall) = run(call) {
        val operations = JSArray()
        coordinator.list()
            .filter { !it.phase.terminal || it.phase == Phase.RECOVERY_REQUIRED }
            .forEach { operations.put(it.toJs()) }
        JSObject().put("operations", operations)
    }

    private fun Operation.toJs(): JSObject {
        val json = JSObject()
            .put("operationId", id)
            .put("source", JSObject().put("uri", this.source))
            .put("phase", phase.wire)
            .put("canCancel", phase == Phase.PREPARED || phase == Phase.AWAITING_CONSENT)
            .put("sourceIntegrity", integrity.wire)
            .put("updatedTrack", JSONObject.NULL)
        val failure = error?.let {
            JSObject().put("code", it).put("message", it).put("retryable", phase != Phase.RECOVERY_REQUIRED)
        }
        return json.put("error", failure ?: JSONObject.NULL)
    }
}
