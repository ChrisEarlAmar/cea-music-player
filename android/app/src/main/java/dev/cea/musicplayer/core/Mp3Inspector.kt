package dev.cea.musicplayer.core

import java.io.File
import java.io.RandomAccessFile
import java.nio.charset.Charset
import java.security.MessageDigest

/*
 * Read-only view of an MP3, deliberately independent of the TagLib writer so that
 * readback verification cannot share the writer's bugs. It never writes. Anything
 * it cannot describe completely is reported as unsupported, which makes the file
 * read-only in the editor.
 */

class Id3Frame(val id: String, val data: ByteArray, val flags: Int = 0)

class Picture(val type: Int, val mime: String, val description: String, val data: ByteArray)

data class TagFields(
    val title: String? = null,
    val artist: String? = null,
    val album: String? = null,
    val albumArtist: String? = null,
    val genre: String? = null,
    val yearText: String? = null,
    val trackNumber: Int? = null,
    val trackTotal: Int? = null,
    val discNumber: Int? = null,
    val discTotal: Int? = null,
)

class Mp3Info(
    /** 3 or 4, or null when the file has no ID3v2 tag. */
    val id3v2Major: Int?,
    val frames: List<Id3Frame>,
    val pictures: List<Picture>,
    val fields: TagFields,
    /** The raw 128 byte ID3v1 block, when present. */
    val id3v1: ByteArray?,
    val audioSha256: String,
    /** Non-null means the editor must not write this file. */
    val unsupported: String?,
) {
    val hasId3v1 get() = id3v1 != null
}

object Hashes {
    fun sha256(file: File): String = file.inputStream().use { stream(it) }

    fun stream(input: java.io.InputStream): String {
        val digest = MessageDigest.getInstance("SHA-256")
        val buffer = ByteArray(64 * 1024)
        while (true) {
            val read = input.read(buffer)
            if (read < 0) break
            digest.update(buffer, 0, read)
        }
        return hex(digest.digest())
    }

    fun bytes(data: ByteArray): String = hex(MessageDigest.getInstance("SHA-256").digest(data))

    private fun hex(digest: ByteArray) = digest.joinToString("") { "%02x".format(it) }
}

object Mp3Inspector {
    private const val MAX_TAG_BYTES = 32 * 1024 * 1024
    private const val SYNC_SEARCH_BYTES = 64 * 1024

    fun inspect(file: File): Mp3Info = RandomAccessFile(file, "r").use { raf -> read(raf) }

    private fun read(raf: RandomAccessFile): Mp3Info {
        val length = raf.length()
        var unsupported: String? = null
        var major: Int? = null
        var frames = emptyList<Id3Frame>()
        var audioStart = 0L

        val header = ByteArray(10)
        if (length >= 10) raf.readFully(header)
        if (length >= 10 && String(header, 0, 3, Charsets.ISO_8859_1) == "ID3") {
            val version = header[3].toInt() and 0xFF
            val flags = header[5].toInt() and 0xFF
            val size = syncSafe(header, 6)
            val footer = if (flags and 0x10 != 0) 10 else 0
            audioStart = 10L + size + footer
            major = version
            when {
                version != 3 && version != 4 -> unsupported = "ID3v2.$version"
                flags and 0xF0 != 0 -> unsupported = "tag header flags"
                size > MAX_TAG_BYTES || audioStart > length -> unsupported = "tag size"
                else -> {
                    val body = ByteArray(size)
                    raf.readFully(body)
                    val parsed = parseFrames(body, version)
                    frames = parsed.first
                    unsupported = parsed.second
                }
            }
        }

        var audioEnd = length
        var v1: ByteArray? = null
        if (length >= 128) {
            val block = ByteArray(128)
            raf.seek(length - 128)
            raf.readFully(block)
            if (String(block, 0, 3, Charsets.ISO_8859_1) == "TAG") {
                v1 = block
                audioEnd -= 128
            }
        }
        if (audioEnd >= 32) {
            val ape = ByteArray(8)
            raf.seek(audioEnd - 32)
            raf.readFully(ape)
            if (String(ape, Charsets.ISO_8859_1) == "APETAGEX") unsupported = unsupported ?: "APE tag"
        }

        val start = audioStart.coerceAtMost(audioEnd)
        if (!hasMpegSync(raf, start, audioEnd)) unsupported = unsupported ?: "no MPEG audio"

        val pictures = ArrayList<Picture>()
        for (frame in frames.filter { it.id == "APIC" }) {
            val picture = parsePicture(frame.data)
            if (picture == null) unsupported = unsupported ?: "unreadable picture frame" else pictures.add(picture)
        }

        var fields = fieldsFrom(frames)
        if (major == null && v1 != null) fields = fieldsFromV1(v1)

        return Mp3Info(
            id3v2Major = major,
            frames = frames,
            pictures = pictures,
            fields = fields,
            id3v1 = v1,
            audioSha256 = hashRange(raf, start, audioEnd),
            unsupported = unsupported,
        )
    }

    private fun parseFrames(body: ByteArray, version: Int): Pair<List<Id3Frame>, String?> {
        val frames = ArrayList<Id3Frame>()
        var at = 0
        while (at + 10 <= body.size && body[at] != 0.toByte()) {
            val id = String(body, at, 4, Charsets.ISO_8859_1)
            if (!id.all { it in 'A'..'Z' || it in '0'..'9' }) return frames to "malformed frame id"
            val size = if (version == 4) syncSafe(body, at + 4) else int32(body, at + 4)
            // Format flags: compression, encryption, grouping, unsynchronisation.
            if (body[at + 9].toInt() != 0) return frames to "frame format flags on $id"
            if (size < 0 || size > body.size - at - 10) return frames to "bad size on $id"
            val status = body[at + 8].toInt() and 0xFF
            frames.add(Id3Frame(id, body.copyOfRange(at + 10, at + 10 + size), status))
            at += 10 + size
        }
        // Anything after the last frame must be padding.
        for (i in at until body.size) if (body[i] != 0.toByte()) return frames to "data in padding"
        return frames to null
    }

    private fun parsePicture(data: ByteArray): Picture? {
        if (data.size < 4) return null
        val encoding = data[0].toInt()
        if (encoding !in 0..3) return null
        var at = 1
        while (at < data.size && data[at] != 0.toByte()) at++
        if (at + 2 > data.size) return null
        val mime = String(data, 1, at - 1, Charsets.ISO_8859_1)
        at++
        val type = data[at].toInt() and 0xFF
        at++
        val wide = encoding == 1 || encoding == 2
        val start = at
        var end = -1
        while (at < data.size) {
            if (data[at] == 0.toByte() && (!wide || (at + 1 < data.size && data[at + 1] == 0.toByte()))) {
                end = at
                break
            }
            at += if (wide) 2 else 1
        }
        if (end < 0) return null
        val description = String(data, start, end - start, charset(encoding))
        return Picture(type, mime, description, data.copyOfRange(end + if (wide) 2 else 1, data.size))
    }

    private fun charset(encoding: Int): Charset = when (encoding) {
        1 -> Charsets.UTF_16
        2 -> Charsets.UTF_16BE
        3 -> Charsets.UTF_8
        else -> Charsets.ISO_8859_1
    }

    private fun strings(data: ByteArray, from: Int, encoding: Int): List<String> {
        if (from >= data.size) return emptyList()
        val text = String(data, from, data.size - from, charset(encoding))
        return text.split('\u0000').map { it.removePrefix("\uFEFF") }.dropLastWhile { it.isEmpty() }
    }

    private fun fieldsFrom(frames: List<Id3Frame>): TagFields {
        fun text(id: String): String? {
            val frame = frames.firstOrNull { it.id == id && it.data.isNotEmpty() } ?: return null
            val encoding = frame.data[0].toInt()
            if (encoding !in 0..3) return null
            return strings(frame.data, 1, encoding).joinToString("; ").ifEmpty { null }
        }
        val (track, trackTotal) = numberPair(text("TRCK"))
        val (disc, discTotal) = numberPair(text("TPOS"))
        return TagFields(
            title = text("TIT2"),
            artist = text("TPE1"),
            album = text("TALB"),
            albumArtist = text("TPE2"),
            genre = text("TCON"),
            yearText = text("TDRC") ?: text("TYER"),
            trackNumber = track,
            trackTotal = trackTotal,
            discNumber = disc,
            discTotal = discTotal,
        )
    }

    private fun numberPair(value: String?): Pair<Int?, Int?> {
        val parts = value?.split('/') ?: return null to null
        return parts[0].trim().toIntOrNull() to parts.getOrNull(1)?.trim()?.toIntOrNull()
    }

    private fun fieldsFromV1(block: ByteArray): TagFields {
        fun text(from: Int, size: Int): String? =
            String(block, from, size, Charsets.ISO_8859_1).substringBefore('\u0000').trimEnd().ifEmpty { null }
        val track = if (block[125] == 0.toByte() && block[126] != 0.toByte()) block[126].toInt() and 0xFF else null
        return TagFields(
            title = text(3, 30),
            artist = text(33, 30),
            album = text(63, 30),
            yearText = text(93, 4),
            trackNumber = track,
        )
    }

    private fun hasMpegSync(raf: RandomAccessFile, start: Long, end: Long): Boolean {
        val size = (end - start).coerceAtMost(SYNC_SEARCH_BYTES.toLong()).toInt()
        if (size < 4) return false
        val window = ByteArray(size)
        raf.seek(start)
        raf.readFully(window)
        return (0 until size - 2).any { i ->
            val b0 = window[i].toInt() and 0xFF
            val b1 = window[i + 1].toInt() and 0xFF
            val b2 = window[i + 2].toInt() and 0xFF
            // Frame sync, layer III, valid bitrate and sample rate.
            b0 == 0xFF && b1 and 0xE0 == 0xE0 && b1 and 0x06 == 0x02 &&
                b2 and 0xF0 != 0xF0 && b2 and 0x0C != 0x0C
        }
    }

    private fun hashRange(raf: RandomAccessFile, start: Long, end: Long): String {
        val digest = MessageDigest.getInstance("SHA-256")
        val buffer = ByteArray(64 * 1024)
        raf.seek(start)
        var left = end - start
        while (left > 0) {
            val read = raf.read(buffer, 0, left.coerceAtMost(buffer.size.toLong()).toInt())
            if (read < 0) break
            digest.update(buffer, 0, read)
            left -= read
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    private fun syncSafe(data: ByteArray, at: Int): Int {
        var value = 0
        for (i in 0 until 4) value = (value shl 7) or (data[at + i].toInt() and 0x7F)
        return value
    }

    private fun int32(data: ByteArray, at: Int): Int {
        var value = 0
        for (i in 0 until 4) value = (value shl 8) or (data[at + i].toInt() and 0xFF)
        return value
    }
}
