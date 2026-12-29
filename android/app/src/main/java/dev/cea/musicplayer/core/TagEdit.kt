package dev.cea.musicplayer.core

import java.io.File

enum class Field(val key: String, val frameId: String) {
    TITLE("title", "TIT2"),
    ARTIST("artist", "TPE1"),
    ALBUM("album", "TALB"),
    ALBUM_ARTIST("albumArtist", "TPE2"),
    GENRE("genre", "TCON"),
    YEAR("yearText", "TDRC"),
    TRACK("trackNumber", "TRCK"),
    DISC("discNumber", "TPOS");

    fun read(fields: TagFields): String? = when (this) {
        TITLE -> fields.title
        ARTIST -> fields.artist
        ALBUM -> fields.album
        ALBUM_ARTIST -> fields.albumArtist
        GENRE -> fields.genre
        YEAR -> fields.yearText
        TRACK -> fields.trackNumber?.toString()
        DISC -> fields.discNumber?.toString()
    }

    companion object {
        fun fromKey(key: String): Field? = entries.firstOrNull { it.key == key }
    }
}

sealed class ArtworkEdit {
    object Unchanged : ArtworkEdit()
    object RemoveFront : ArtworkEdit()
    class ReplaceFront(val data: ByteArray, val mime: String) : ArtworkEdit()
}

/** A null value means "clear"; an absent key means "unchanged". */
class TagEdit(val fields: Map<Field, String?>, val artwork: ArtworkEdit = ArtworkEdit.Unchanged) {
    val isEmpty get() = fields.isEmpty() && artwork == ArtworkEdit.Unchanged

    /** Returns null when the edit is acceptable for this file. */
    fun validate(info: Mp3Info): String? {
        for ((field, value) in fields) {
            if (value == null) continue
            if (value.isBlank() || value.length > 1000 || value.contains('\u0000')) return "VALIDATION_FAILED"
            if ((field == Field.TRACK || field == Field.DISC) && (value.toIntOrNull() ?: 0) !in 1..9999) {
                return "VALIDATION_FAILED"
            }
            // ID3v2.3 only has a four digit year frame.
            if (field == Field.YEAR && (info.id3v2Major ?: 3) == 3 && !value.matches(Regex("\\d{4}"))) {
                return "VALIDATION_FAILED"
            }
        }
        return null
    }
}

fun interface TagWriter {
    /** Modifies the private candidate file. Returns null on success, else an error code. */
    fun apply(candidate: File, edit: TagEdit): String?
}

/** Compares a written candidate against the original. */
object Preservation {
    fun violation(before: Mp3Info, after: Mp3Info, edit: TagEdit): String? {
        if (after.unsupported != null) return "output unreadable: ${after.unsupported}"
        if (before.audioSha256 != after.audioSha256) return "audio payload changed"
        if (after.id3v2Major != null && after.id3v2Major != (before.id3v2Major ?: 3)) return "tag version changed"
        if (before.hasId3v1 != after.hasId3v1) return "ID3v1 presence changed"
        if (edit.fields.isEmpty() && !before.id3v1.contentEquals(after.id3v1)) return "ID3v1 changed"

        for (field in Field.entries) {
            // An ID3v1 genre carried into a new ID3v2 tag has no counterpart in `before`.
            if (before.id3v2Major == null && field == Field.GENRE && field !in edit.fields) continue
            val expected = if (field in edit.fields) {
                edit.fields[field]?.let { normalize(field, it) }
            } else {
                field.read(before.fields)
            }
            val actual = field.read(after.fields)
            if (actual != expected) return "${field.key} mismatch"
        }
        fun cleared(field: Field) = field in edit.fields && edit.fields[field] == null
        if (!cleared(Field.TRACK) && before.fields.trackTotal != after.fields.trackTotal) return "track total lost"
        if (!cleared(Field.DISC) && before.fields.discTotal != after.fields.discTotal) return "disc total lost"

        if (before.id3v2Major != null) {
            val touched = HashSet<String>()
            for (field in edit.fields.keys) touched.add(field.frameId)
            if (Field.YEAR in edit.fields) touched.addAll(listOf("TYER", "TDAT"))
            frameChanges(before, after, touched, edit.artwork != ArtworkEdit.Unchanged)?.let {
                return "unedited frames changed ($it)"
            }
        }

        fun key(p: Picture) = "${p.type}|${p.mime}|${p.description}|${Hashes.bytes(p.data)}"
        val keptBefore = before.pictures.filter { edit.artwork == ArtworkEdit.Unchanged || it.type != 3 }.map(::key)
        val keptAfter = after.pictures.filter { edit.artwork == ArtworkEdit.Unchanged || it.type != 3 }.map(::key)
        if (keptBefore.sorted() != keptAfter.sorted()) return "unedited pictures changed"

        val front = after.pictures.filter { it.type == 3 }
        when (val artwork = edit.artwork) {
            ArtworkEdit.Unchanged -> Unit
            ArtworkEdit.RemoveFront -> if (front.isNotEmpty()) return "front cover still present"
            is ArtworkEdit.ReplaceFront ->
                if (front.size != 1 || !front[0].data.contentEquals(artwork.data)) return "front cover mismatch"
        }
        return null
    }

    /**
     * Unedited frames must be identical, flags and bytes: the writer copies them,
     * so any difference is a defect. Reports frame IDs only, never their contents.
     */
    private fun frameChanges(before: Mp3Info, after: Mp3Info, touched: Set<String>, artworkEdited: Boolean): String? {
        fun untouched(info: Mp3Info): Map<String, List<String>> = info.frames
            .filter { it.id !in touched && !(artworkEdited && isFrontCover(it)) }
            .groupBy({ it.id }, { "${it.flags}:${Hashes.bytes(it.data)}" })
            .mapValues { it.value.sorted() }
        val old = untouched(before)
        val new = untouched(after)
        if (old == new) return null
        val parts = listOf(
            "removed" to old.keys.filter { it !in new },
            "added" to new.keys.filter { it !in old },
            "altered" to old.keys.filter { it in new && old[it] != new[it] },
        )
        return parts.filter { it.second.isNotEmpty() }
            .joinToString("; ") { (label, ids) -> "$label: ${ids.sorted().joinToString(", ")}" }
    }

    private fun isFrontCover(frame: Id3Frame): Boolean {
        if (frame.id != "APIC" || frame.data.size < 3) return false
        var end = 1
        while (end < frame.data.size && frame.data[end] != 0.toByte()) end++
        return end + 1 < frame.data.size && frame.data[end + 1].toInt() == 3
    }

    private fun normalize(field: Field, value: String) =
        if (field == Field.TRACK || field == Field.DISC) value.toInt().toString() else value
}
