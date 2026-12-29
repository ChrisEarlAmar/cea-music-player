package dev.cea.musicplayer.core

import java.io.File
import java.io.FileOutputStream
import java.io.InputStream
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.util.Properties
import java.util.UUID

enum class Phase {
    PREPARED, AWAITING_CONSENT, COMMITTING, VERIFYING, RESTORING,
    SUCCEEDED, CANCELLED, FAILED, RECOVERY_REQUIRED;

    val terminal get() = this == SUCCEEDED || this == CANCELLED || this == FAILED || this == RECOVERY_REQUIRED
    val wire get() = name.lowercase().replace(Regex("_(.)")) { it.groupValues[1].uppercase() }
}

enum class Integrity(val wire: String) {
    UNTOUCHED("untouched"), CANDIDATE_WRITTEN("candidateWritten"), VERIFIED("verified"),
    ORIGINAL_RESTORED("originalRestored"), UNKNOWN("unknown")
}

data class Operation(
    val id: String,
    val requestId: String,
    val source: String,
    val phase: Phase,
    val integrity: Integrity,
    val baselineSha: String,
    val candidateSha: String,
    val error: String? = null,
)

class WriteException(val code: String, message: String = code) : Exception(message)

/** The user (or the platform) has to grant write access before the source can be opened. */
class ConsentRequired(val token: Any? = null) : Exception("WRITE_CONSENT_REQUIRED")

/** Access to the user's file. Android implements this over ContentResolver. */
interface SourceAccess {
    fun open(source: String): InputStream

    /** Must fail here, before any byte changes, if the source cannot be rewritten. */
    fun checkWritable(source: String)

    /** Replaces the whole content of the source and syncs it. */
    fun overwrite(source: String, content: File)
}

/** Ensures the player has released its descriptors for a source while it is rewritten. */
interface PlaybackLease {
    fun acquire(source: String): Boolean
    fun release(source: String, rewritten: Boolean)

    object None : PlaybackLease {
        override fun acquire(source: String) = true
        override fun release(source: String, rewritten: Boolean) = Unit
    }
}

/**
 * Recoverable single-file write: stage, verify the candidate, journal, commit,
 * read back, restore on failure. `root` must be app-private storage that is never
 * cleared as cache.
 */
class WriteCoordinator(
    private val root: File,
    private val access: SourceAccess,
    private val writer: TagWriter,
    private val lease: PlaybackLease = PlaybackLease.None,
    private val freeBytes: () -> Long = { root.usableSpace },
) {
    @Synchronized
    fun prepare(requestId: String, source: String, expectedRevision: String, edit: TagEdit): Operation {
        val all = list()
        all.firstOrNull { it.requestId == requestId }?.let { existing ->
            if (existing.source != source) throw WriteException("WRITE_CONFLICT")
            return existing
        }
        all.firstOrNull { it.source == source && it.phase == Phase.RECOVERY_REQUIRED }?.let {
            throw WriteException("RECOVERY_REQUIRED")
        }
        if (all.any { it.source == source && !it.phase.terminal }) throw WriteException("WRITE_CONFLICT")
        if (edit.isEmpty) throw WriteException("NO_CHANGES")

        val id = UUID.randomUUID().toString()
        val dir = File(root, id)
        check(dir.mkdirs()) { "cannot create journal directory" }
        try {
            val backup = File(dir, BACKUP)
            access.open(source).use { input -> copy(input, backup) }
            val baseline = Hashes.sha256(backup)
            if (baseline != expectedRevision) throw WriteException("SOURCE_CHANGED")

            val artworkBytes = (edit.artwork as? ArtworkEdit.ReplaceFront)?.data?.size ?: 0
            if (freeBytes() < backup.length() * 2 + artworkBytes * 2L + SPACE_OVERHEAD) {
                throw WriteException("INSUFFICIENT_SPACE")
            }

            val before = Mp3Inspector.inspect(backup)
            before.unsupported?.let {
                throw WriteException(if (it == "no MPEG audio") "UNSUPPORTED_FORMAT" else "UNSUPPORTED_TAG", it)
            }
            edit.validate(before)?.let { throw WriteException(it) }

            val candidate = File(dir, CANDIDATE)
            backup.copyTo(candidate)
            writer.apply(candidate, edit)?.let { throw WriteException(it) }
            Preservation.violation(before, Mp3Inspector.inspect(candidate), edit)?.let {
                throw WriteException("UNSUPPORTED_TAG", it)
            }
            val operation = Operation(
                id, requestId, source, Phase.PREPARED, Integrity.UNTOUCHED, baseline, Hashes.sha256(candidate),
            )
            save(operation)
            return operation
        } catch (failure: Throwable) {
            dir.deleteRecursively() // nothing was written to the source
            throw failure
        }
    }

    @Synchronized
    fun execute(id: String): Operation {
        var operation = status(id)
        if (operation.phase != Phase.PREPARED && operation.phase != Phase.AWAITING_CONSENT) return operation

        val current = try {
            hash(operation.source)
        } catch (denied: SecurityException) {
            throw WriteException("READ_PERMISSION_REQUIRED")
        } catch (missing: java.io.IOException) {
            return finish(operation, Phase.FAILED, Integrity.UNTOUCHED, "SOURCE_MISSING")
        }
        if (current != operation.baselineSha) {
            return finish(operation, Phase.FAILED, Integrity.UNTOUCHED, "SOURCE_CHANGED")
        }
        try {
            access.checkWritable(operation.source)
        } catch (consent: ConsentRequired) {
            save(operation.copy(phase = Phase.AWAITING_CONSENT))
            throw consent
        }
        if (!lease.acquire(operation.source)) throw WriteException("PLAYBACK_BUSY")

        var rewritten = false
        try {
            operation = operation.copy(phase = Phase.COMMITTING, integrity = Integrity.UNKNOWN)
            save(operation) // durable before the first destructive byte
            val result = try {
                access.overwrite(operation.source, File(File(root, id), CANDIDATE))
                operation = operation.copy(phase = Phase.VERIFYING, integrity = Integrity.CANDIDATE_WRITTEN)
                save(operation)
                if (hash(operation.source) == operation.candidateSha) {
                    rewritten = true
                    finish(operation, Phase.SUCCEEDED, Integrity.VERIFIED, null)
                } else {
                    restore(operation, "VERIFY_FAILED")
                }
            } catch (failure: Exception) {
                restore(operation, "COMMIT_FAILED")
            }
            return result
        } finally {
            lease.release(operation.source, rewritten)
        }
    }

    @Synchronized
    fun cancel(id: String, reason: String? = null): Pair<Boolean, Operation> {
        val operation = status(id)
        if (operation.phase != Phase.PREPARED && operation.phase != Phase.AWAITING_CONSENT) return false to operation
        return true to finish(operation, Phase.CANCELLED, Integrity.UNTOUCHED, reason)
    }

    /** Run once at startup, before any new write. */
    @Synchronized
    fun recover(): List<Operation> {
        // Folders without a journal never reached the source.
        root.listFiles()?.filter { it.isDirectory && !File(it, JOURNAL).exists() }?.forEach { it.deleteRecursively() }
        return list().filter { !it.phase.terminal || it.phase == Phase.RECOVERY_REQUIRED }.map { operation ->
            when (operation.phase) {
                Phase.PREPARED, Phase.AWAITING_CONSENT ->
                    finish(operation, Phase.CANCELLED, Integrity.UNTOUCHED, "INTERRUPTED")
                Phase.RECOVERY_REQUIRED -> operation
                else -> reconcile(operation)
            }
        }
    }

    /** User-initiated restore of the original for an operation that needs recovery. */
    @Synchronized
    fun retryRestore(id: String): Operation {
        val operation = status(id)
        if (operation.phase != Phase.RECOVERY_REQUIRED) return operation
        access.checkWritable(operation.source)
        if (!lease.acquire(operation.source)) throw WriteException("PLAYBACK_BUSY")
        try {
            return restore(operation, operation.error ?: "COMMIT_FAILED")
        } finally {
            lease.release(operation.source, false)
        }
    }

    fun status(id: String): Operation =
        list().firstOrNull { it.id == id } ?: throw WriteException("OPERATION_NOT_FOUND")

    fun list(): List<Operation> = root.listFiles().orEmpty().mapNotNull { load(File(it, JOURNAL)) }

    private fun reconcile(operation: Operation): Operation {
        val current = try {
            hash(operation.source)
        } catch (failure: Exception) {
            return finish(operation, Phase.RECOVERY_REQUIRED, Integrity.UNKNOWN, "RECOVERY_REQUIRED")
        }
        return when {
            current == operation.candidateSha -> finish(operation, Phase.SUCCEEDED, Integrity.VERIFIED, null)
            current == operation.baselineSha -> finish(operation, Phase.FAILED, Integrity.UNTOUCHED, "INTERRUPTED")
            // A truncated copy of our candidate is our own partial write. Anything else
            // could be another app's change, so the user decides.
            isPartialCandidate(operation) -> try {
                restore(operation, "INTERRUPTED")
            } catch (failure: Exception) {
                finish(operation, Phase.RECOVERY_REQUIRED, Integrity.UNKNOWN, "RECOVERY_REQUIRED")
            }
            else -> finish(operation, Phase.RECOVERY_REQUIRED, Integrity.UNKNOWN, "RECOVERY_REQUIRED")
        }
    }

    private fun isPartialCandidate(operation: Operation): Boolean = try {
        File(File(root, operation.id), CANDIDATE).inputStream().buffered().use { expected ->
            access.open(operation.source).buffered().use { actual ->
                var result = true
                while (true) {
                    val byte = actual.read()
                    if (byte < 0) break
                    if (expected.read() != byte) {
                        result = false
                        break
                    }
                }
                result
            }
        }
    } catch (failure: Exception) {
        false
    }

    private fun restore(operation: Operation, cause: String): Operation {
        try {
            save(operation.copy(phase = Phase.RESTORING, integrity = Integrity.UNKNOWN, error = cause))
            access.overwrite(operation.source, File(File(root, operation.id), BACKUP))
            if (hash(operation.source) == operation.baselineSha) {
                return finish(operation, Phase.FAILED, Integrity.ORIGINAL_RESTORED, cause)
            }
        } catch (failure: Exception) {
            // Fall through: the backup is kept and further writes are blocked.
        }
        return finish(operation, Phase.RECOVERY_REQUIRED, Integrity.UNKNOWN, "RECOVERY_REQUIRED")
    }

    private fun finish(operation: Operation, phase: Phase, integrity: Integrity, error: String?): Operation {
        val done = operation.copy(phase = phase, integrity = integrity, error = error)
        save(done)
        if (phase != Phase.RECOVERY_REQUIRED) {
            val dir = File(root, operation.id)
            File(dir, BACKUP).delete()
            File(dir, CANDIDATE).delete()
        }
        return done
    }

    private fun hash(source: String) = access.open(source).use { Hashes.stream(it) }

    private fun copy(input: InputStream, target: File) {
        FileOutputStream(target).use { output ->
            input.copyTo(output)
            output.fd.sync()
        }
    }

    private fun save(operation: Operation) {
        val dir = File(root, operation.id)
        val properties = Properties()
        properties["requestId"] = operation.requestId
        properties["source"] = operation.source
        properties["phase"] = operation.phase.name
        properties["integrity"] = operation.integrity.name
        properties["baselineSha"] = operation.baselineSha
        properties["candidateSha"] = operation.candidateSha
        operation.error?.let { properties["error"] = it }
        val temp = File(dir, "$JOURNAL.tmp")
        FileOutputStream(temp).use {
            properties.store(it, null)
            it.fd.sync()
        }
        Files.move(
            temp.toPath(), File(dir, JOURNAL).toPath(),
            StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING,
        )
    }

    private fun load(file: File): Operation? {
        if (!file.isFile) return null
        val p = Properties()
        file.inputStream().use { p.load(it) }
        return Operation(
            id = file.parentFile!!.name,
            requestId = p.getProperty("requestId"),
            source = p.getProperty("source"),
            phase = Phase.valueOf(p.getProperty("phase")),
            integrity = Integrity.valueOf(p.getProperty("integrity")),
            baselineSha = p.getProperty("baselineSha"),
            candidateSha = p.getProperty("candidateSha"),
            error = p.getProperty("error"),
        )
    }

    private companion object {
        const val JOURNAL = "journal.properties"
        const val BACKUP = "original.bak"
        const val CANDIDATE = "candidate.mp3"
        const val SPACE_OVERHEAD = 8L * 1024 * 1024
    }
}
