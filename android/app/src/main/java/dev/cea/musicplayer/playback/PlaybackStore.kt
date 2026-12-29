package dev.cea.musicplayer.playback

import android.content.Context
import android.util.AtomicFile
import org.json.JSONObject
import java.io.File

/** Native-owned queue snapshot, so restoration never depends on JavaScript. */
class PlaybackStore(context: Context) {
    private val file = AtomicFile(File(context.noBackupFilesDir, "playback.json"))

    fun load(): JSONObject? = try {
        JSONObject(String(file.readFully(), Charsets.UTF_8)).takeIf { it.optInt("version") == VERSION }
    } catch (failure: Exception) {
        null // missing or corrupt: start empty instead of crashing
    }

    fun save(state: JSONObject) {
        val output = file.startWrite()
        try {
            output.write(state.put("version", VERSION).toString().toByteArray(Charsets.UTF_8))
            file.finishWrite(output)
        } catch (failure: Exception) {
            file.failWrite(output)
        }
    }

    private companion object {
        const val VERSION = 1
    }
}
