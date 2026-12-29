package dev.cea.musicplayer.core

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assert.assertThrows
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File

class WriteCoordinatorTest {
    @get:Rule val temp = TemporaryFolder()
    private val access = FakeSource()
    private lateinit var song: File
    private lateinit var root: File
    private lateinit var original: ByteArray
    private var busy = false
    private var free = Long.MAX_VALUE
    private val releases = ArrayList<Boolean>()
    private val lease = object : PlaybackLease {
        override fun acquire(source: String) = !busy
        override fun release(source: String, rewritten: Boolean) {
            releases.add(rewritten)
        }
    }
    private val edit = TagEdit(mapOf(Field.TITLE to "New title"))

    @Before fun setUp() {
        song = fixture("v23_rich.mp3").copyTo(temp.newFile("song.mp3"), overwrite = true)
        original = song.readBytes()
        root = temp.newFolder("journal")
    }

    private fun coordinator() = WriteCoordinator(root, access, CliTagWriter(), lease) { free }
    private fun prepare(request: String = "r1") =
        coordinator().prepare(request, song.path, Hashes.sha256(song), edit)
    private fun code(block: () -> Unit) = assertThrows(WriteException::class.java) { block() }.code

    @Test fun successIsVerifiedByReadingTheSourceAgain() {
        val done = coordinator().execute(prepare().id)
        assertEquals(Phase.SUCCEEDED, done.phase)
        assertEquals(Integrity.VERIFIED, done.integrity)
        assertEquals("New title", Mp3Inspector.inspect(song).fields.title)
        assertEquals(listOf(true), releases)
        assertFalse(File(File(root, done.id), "original.bak").exists())
    }

    @Test fun sameRequestIdNeverWritesTwice() {
        val first = prepare()
        coordinator().execute(first.id)
        val again = coordinator().prepare("r1", song.path, "stale", edit)
        assertEquals(first.id, again.id)
        coordinator().execute(again.id)
        assertEquals(1, access.overwrites)
    }

    @Test fun failureBeforeCommitLeavesTheSourceUntouched() {
        assertEquals("SOURCE_CHANGED", code { coordinator().prepare("a", song.path, "other", edit) })
        assertEquals("NO_CHANGES", code { coordinator().prepare("b", song.path, "x", TagEdit(emptyMap())) })
        free = 10
        assertEquals("INSUFFICIENT_SPACE", code { prepare("c") })
        assertArrayEquals(original, song.readBytes())
        assertTrue(coordinator().list().isEmpty())
    }

    @Test fun externalChangeAfterPrepareIsNotOverwritten() {
        val operation = prepare()
        song.appendBytes(byteArrayOf(1))
        val done = coordinator().execute(operation.id)
        assertEquals("SOURCE_CHANGED", done.error)
        assertEquals(0, access.overwrites)
    }

    @Test fun consentRequiredThenCancelled() {
        access.writable = false
        val operation = prepare()
        assertThrows(ConsentRequired::class.java) { coordinator().execute(operation.id) }
        assertEquals(Phase.AWAITING_CONSENT, coordinator().status(operation.id).phase)
        assertTrue(coordinator().cancel(operation.id, "WRITE_CONSENT_DENIED").first)
        assertArrayEquals(original, song.readBytes())
    }

    @Test fun busyPlayerRefusesTheWrite() {
        busy = true
        val operation = prepare()
        assertEquals("PLAYBACK_BUSY", code { coordinator().execute(operation.id) })
        assertArrayEquals(original, song.readBytes())
    }

    @Test fun failedCopyRestoresTheOriginal() {
        access.failOverwrites = 1
        val done = coordinator().execute(prepare().id)
        assertEquals(Phase.FAILED, done.phase)
        assertEquals(Integrity.ORIGINAL_RESTORED, done.integrity)
        assertArrayEquals(original, song.readBytes())
        assertEquals(listOf(false), releases)
    }

    @Test fun failedVerificationRestoresTheOriginal() {
        access.corruptOverwrites = 1
        val done = coordinator().execute(prepare().id)
        assertEquals("VERIFY_FAILED", done.error)
        assertArrayEquals(original, song.readBytes())
    }

    @Test fun failedRestoreKeepsTheBackupAndBlocksFurtherWrites() {
        access.failOverwrites = 2
        val done = coordinator().execute(prepare().id)
        assertEquals(Phase.RECOVERY_REQUIRED, done.phase)
        assertArrayEquals(original, File(File(root, done.id), "original.bak").readBytes())
        assertEquals("RECOVERY_REQUIRED", code { prepare("r2") })
        assertEquals(Phase.RECOVERY_REQUIRED, coordinator().recover().single().phase)

        val restored = coordinator().retryRestore(done.id)
        assertEquals(Integrity.ORIGINAL_RESTORED, restored.integrity)
        assertArrayEquals(original, song.readBytes())
    }

    /** Puts the journal in the state a killed process would leave behind. */
    private fun interrupted(sourceBytes: (candidate: ByteArray) -> ByteArray): Operation {
        val operation = prepare()
        val journal = File(File(root, operation.id), "journal.properties")
        journal.writeText(journal.readText().replace("phase=PREPARED", "phase=COMMITTING"))
        song.writeBytes(sourceBytes(File(journal.parentFile, "candidate.mp3").readBytes()))
        return coordinator().recover().single()
    }

    @Test fun recoveryRecognisesACompletedWrite() {
        assertEquals(Phase.SUCCEEDED, interrupted { it }.phase)
    }

    @Test fun recoveryRestoresAPartialWrite() {
        val done = interrupted { it.copyOf(it.size / 3) }
        assertEquals(Integrity.ORIGINAL_RESTORED, done.integrity)
        assertArrayEquals(original, song.readBytes())
    }

    @Test fun recoveryDoesNotOverwriteUnknownContent() {
        val done = interrupted { byteArrayOf(9, 9, 9) }
        assertEquals(Phase.RECOVERY_REQUIRED, done.phase)
        assertArrayEquals(byteArrayOf(9, 9, 9), song.readBytes())
    }

    @Test fun recoveryCancelsUncommittedWork() {
        prepare()
        assertEquals(Phase.CANCELLED, coordinator().recover().single().phase)
        assertArrayEquals(original, song.readBytes())
    }
}
