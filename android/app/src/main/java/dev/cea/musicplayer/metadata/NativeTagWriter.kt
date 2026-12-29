package dev.cea.musicplayer.metadata

import dev.cea.musicplayer.core.ArtworkEdit
import dev.cea.musicplayer.core.TagEdit
import dev.cea.musicplayer.core.TagWriter
import java.io.File

/** JNI adapter for app/src/main/cpp/mp3tag_core.cpp. Only ever given staging files. */
class NativeTagWriter : TagWriter {
    override fun apply(candidate: File, edit: TagEdit): String? {
        val keys = edit.fields.keys.map { it.key.toByteArray() }.toTypedArray()
        val values = edit.fields.values.map { it?.toByteArray(Charsets.UTF_8) }.toTypedArray()
        val replacement = edit.artwork as? ArtworkEdit.ReplaceFront
        val action = when (edit.artwork) {
            ArtworkEdit.Unchanged -> 0
            is ArtworkEdit.ReplaceFront -> 1
            ArtworkEdit.RemoveFront -> 2
        }
        val error = nativeApply(
            candidate.path.toByteArray(Charsets.UTF_8), keys, values, action,
            replacement?.data, replacement?.mime?.toByteArray(),
        )
        return error.ifEmpty { null }
    }

    private external fun nativeApply(
        path: ByteArray,
        keys: Array<ByteArray>,
        values: Array<ByteArray?>,
        artworkAction: Int,
        artwork: ByteArray?,
        mime: ByteArray?,
    ): String

    private companion object {
        init {
            System.loadLibrary("mp3tag")
        }
    }
}
