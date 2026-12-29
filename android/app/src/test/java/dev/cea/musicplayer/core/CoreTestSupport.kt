package dev.cea.musicplayer.core

import org.junit.Assume
import java.io.File

fun fixture(name: String): File =
    File(object {}.javaClass.getResource("/fixtures/$name")!!.toURI())

/** Drives the real TagLib writer through the host CLI (see scripts/test-native.sh). */
class CliTagWriter : TagWriter {
    override fun apply(candidate: File, edit: TagEdit): String? {
        val cli = System.getenv("MP3TAG_CLI")
        Assume.assumeNotNull(cli)
        val command = mutableListOf(cli!!, candidate.path)
        edit.fields.forEach { (field, value) ->
            command.add(if (value == null) "clear:${field.key}" else "set:${field.key}=$value")
        }
        var art: File? = null
        when (val artwork = edit.artwork) {
            ArtworkEdit.Unchanged -> Unit
            ArtworkEdit.RemoveFront -> command.add("remove-cover")
            is ArtworkEdit.ReplaceFront -> {
                art = File.createTempFile("art", ".jpg").apply { writeBytes(artwork.data) }
                command.add("cover:${art.path}")
            }
        }
        val process = ProcessBuilder(command).redirectErrorStream(true).start()
        val output = process.inputStream.bufferedReader().readText().trim()
        val status = process.waitFor()
        art?.delete()
        return if (status == 0) null else output.lines().last()
    }
}

/** A file-backed source with switchable failures. */
class FakeSource : SourceAccess {
    var writable = true
    var failOverwrites = 0
    var corruptOverwrites = 0
    var overwrites = 0

    override fun open(source: String) = File(source).inputStream()

    override fun checkWritable(source: String) {
        if (!writable) throw ConsentRequired()
    }

    override fun overwrite(source: String, content: File) {
        overwrites++
        val bytes = content.readBytes()
        if (failOverwrites > 0) {
            failOverwrites--
            File(source).writeBytes(bytes.copyOf(bytes.size / 2))
            throw java.io.IOException("injected failure during copy")
        }
        if (corruptOverwrites > 0) {
            corruptOverwrites--
            bytes[bytes.size / 2] = (bytes[bytes.size / 2] + 1).toByte()
        }
        File(source).writeBytes(bytes)
    }
}
