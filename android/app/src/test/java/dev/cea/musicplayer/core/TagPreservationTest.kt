package dev.cea.musicplayer.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class TagPreservationTest {
    @get:Rule val temp = TemporaryFolder()
    private val writer = CliTagWriter()

    private fun check(name: String, edit: TagEdit): Mp3Info {
        val source = fixture(name)
        val before = Mp3Inspector.inspect(source)
        assertNull("$name unsupported", before.unsupported)
        assertNull(edit.validate(before))
        val candidate = source.copyTo(temp.newFile(), overwrite = true)
        assertNull("$name write", writer.apply(candidate, edit))
        val after = Mp3Inspector.inspect(candidate)
        assertNull("$name preservation", Preservation.violation(before, after, edit))
        return after
    }

    private fun cover() = ArtworkEdit.ReplaceFront(fixture("cover_new.jpg").readBytes(), "image/jpeg")

    @Test fun titleAndCoverOnEveryWritableVariant() {
        for (name in listOf("v23_rich.mp3", "v24_rich.mp3", "untagged.mp3", "vbr_untagged.mp3", "v1_only.mp3")) {
            val after = check(name, TagEdit(mapOf(Field.TITLE to "New title"), cover()))
            assertEquals("New title", after.fields.title)
        }
    }

    @Test fun unicodeTextIncludingSupplementaryCharacters() {
        val title = "Ñandú – 音楽 🎵"
        for (name in listOf("v23_rich.mp3", "v24_rich.mp3")) {
            assertEquals(title, check(name, TagEdit(mapOf(Field.TITLE to title))).fields.title)
        }
    }

    @Test fun everyFieldAndKeptTotals() {
        for (name in listOf("v23_rich.mp3", "v24_rich.mp3")) {
            val after = check(
                name,
                TagEdit(
                    mapOf(
                        Field.TITLE to "t", Field.ARTIST to "a", Field.ALBUM to "al", Field.ALBUM_ARTIST to "aa",
                        Field.GENRE to "Jazz", Field.YEAR to "2024", Field.TRACK to "3", Field.DISC to "2",
                    ),
                ),
            )
            assertEquals(3, after.fields.trackNumber)
            assertEquals(12, after.fields.trackTotal)
            assertEquals(2, after.fields.discTotal)
        }
    }

    @Test fun clearingFields() {
        for (name in listOf("v23_rich.mp3", "v24_rich.mp3")) {
            val after = check(name, TagEdit(mapOf(Field.GENRE to null, Field.YEAR to null, Field.TRACK to null)))
            assertNull(after.fields.genre)
            assertNull(after.fields.yearText)
            assertNull(after.fields.trackNumber)
        }
    }

    @Test fun removingFrontCoverKeepsOtherPictures() {
        for (name in listOf("v23_rich.mp3", "v24_rich.mp3")) {
            val after = check(name, TagEdit(emptyMap(), ArtworkEdit.RemoveFront))
            assertEquals(listOf(4), after.pictures.map { it.type })
        }
    }

    @Test fun unsafeVariantsAreReadOnly() {
        // Construct the header here so fixture metadata normalization cannot
        // change which ID3 version this rejection case exercises.
        val v22 = temp.newFile("unsupported-v22.mp3").apply {
            writeBytes(byteArrayOf(0x49, 0x44, 0x33, 2, 0, 0, 0, 0, 0, 0))
        }
        assertEquals("ID3v2.2", Mp3Inspector.inspect(v22).unsupported)
        assertNotNull(Mp3Inspector.inspect(fixture("not_audio.mp3")).unsupported)
    }

    // Frames that TagLib's own save() rewrote or deleted, which made a cover change fail
    // with "UNSUPPORTED_TAG: unedited frames changed".
    private val fragileFrames = listOf(
        "TCON" to "\u0000(17)Rock",
        "POPM" to "Windows Media Player 9 Series\u0000\u00c4",
        "WOAR" to "http://example.test\u0000",
        "WXXX" to "\u0000\u0000http://example.test\u0000",
        "TPE3" to "\u0001\u00ff\u00fe\u0000\u0000",
        "COMM" to "\u0000eng\u0000\u0000",
        "TCOM" to "\u0000a\u0000\u0000b",
        "IPLS" to "\u0000producer\u0000Bob\u0000",
        "TSST" to "\u0000disc",
        "TMOO" to "\u0000calm",
        "PRIV" to "WM/Provider\u0000X",
        "XABC" to "\u0001\u0002",
        "APIC" to "\u0000image/jpeg\u0000\u0000\u0000OTHERPICTURE",
        "APIC" to "\u0000image/jpeg\u0000\u0003\u0000OLDFRONT",
    )

    private fun tagged(major: Int, frames: List<Pair<String, String>>): java.io.File {
        fun size(value: Int, bits: Int) =
            ByteArray(4) { ((value shr (bits * (3 - it))) and ((1 shl bits) - 1)).toByte() }
        val body = java.io.ByteArrayOutputStream()
        for ((id, text) in frames) {
            val data = text.toByteArray(Charsets.ISO_8859_1)
            body.write(id.toByteArray())
            body.write(size(data.size, if (major == 4) 7 else 8))
            body.write(byteArrayOf(0, 0))
            body.write(data)
        }
        val audio = fixture("untagged.mp3").readBytes()
        return temp.newFile().apply {
            writeBytes(byteArrayOf(0x49, 0x44, 0x33, major.toByte(), 0, 0) + size(body.size(), 7) + body.toByteArray() + audio)
        }
    }

    @Test fun coverAndTitleKeepFragileFramesByteForByte() {
        for (major in listOf(3, 4)) {
            for (edit in listOf(TagEdit(emptyMap(), cover()), TagEdit(mapOf(Field.TITLE to "Nuevo 音"), cover()))) {
                val source = tagged(major, listOf("TIT2" to "\u0000Old") + fragileFrames)
                val before = Mp3Inspector.inspect(source)
                assertNull(before.unsupported)
                assertNull(writer.apply(source, edit))
                val after = Mp3Inspector.inspect(source)
                assertNull("v2.$major", Preservation.violation(before, after, edit))
                assertEquals(before.audioSha256, after.audioSha256)
                assertEquals(listOf(3, 0), after.pictures.map { it.type })
                for ((id, text) in fragileFrames.filter { it.first != "APIC" }) {
                    val frame = after.frames.single { it.id == id }
                    assertEquals(id, text, String(frame.data, Charsets.ISO_8859_1))
                }
            }
        }
    }

    @Test fun verifierNamesTheFramesThatChanged() {
        val before = Mp3Inspector.inspect(
            tagged(3, listOf("TIT2" to "\u0000T", "TSST" to "\u0000disc", "POPM" to "a\u0000\u0001")),
        )
        val after = Mp3Inspector.inspect(
            tagged(3, listOf("TIT2" to "\u0000T", "POPM" to "a\u0000\u0001\u0000\u0000\u0000\u0000")),
        )
        assertEquals(
            "unedited frames changed (removed: TSST; altered: POPM)",
            Preservation.violation(before, after, TagEdit(emptyMap(), ArtworkEdit.RemoveFront)),
        )
    }
}
