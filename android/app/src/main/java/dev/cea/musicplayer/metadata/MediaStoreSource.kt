package dev.cea.musicplayer.metadata

import android.app.RecoverableSecurityException
import android.content.ContentResolver
import android.content.IntentSender
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import dev.cea.musicplayer.core.ConsentRequired
import dev.cea.musicplayer.core.SourceAccess
import dev.cea.musicplayer.core.WriteException
import java.io.File
import java.io.FileNotFoundException
import java.io.FileOutputStream
import java.io.InputStream

/** Only MediaStore audio URIs are accepted: JavaScript cannot point the writer elsewhere. */
class MediaStoreSource(private val resolver: ContentResolver) : SourceAccess {
    private fun uri(source: String): Uri {
        val uri = Uri.parse(source)
        if (uri.scheme != "content" || uri.authority != MediaStore.AUTHORITY || "audio" !in uri.pathSegments) {
            throw WriteException("SOURCE_MISSING")
        }
        return uri
    }

    override fun open(source: String): InputStream =
        resolver.openInputStream(uri(source)) ?: throw FileNotFoundException()

    /** Opens read-write without truncating, so missing consent surfaces before any change. */
    override fun checkWritable(source: String) {
        val target = uri(source)
        try {
            resolver.openFileDescriptor(target, "rw")?.close() ?: throw WriteException("SOURCE_MISSING")
        } catch (denied: SecurityException) {
            throw ConsentRequired(consentFor(target, denied))
        }
    }

    private fun consentFor(target: Uri, denied: SecurityException): IntentSender? = when {
        Build.VERSION.SDK_INT >= 30 -> MediaStore.createWriteRequest(resolver, listOf(target)).intentSender
        Build.VERSION.SDK_INT == 29 && denied is RecoverableSecurityException ->
            denied.userAction.actionIntent.intentSender
        else -> null // API 26-28 needs the storage write permission instead
    }

    override fun overwrite(source: String, content: File) {
        val descriptor = resolver.openFileDescriptor(uri(source), "rw") ?: throw FileNotFoundException()
        descriptor.use {
            FileOutputStream(it.fileDescriptor).use { output ->
                output.channel.truncate(0)
                content.inputStream().use { input -> input.copyTo(output) }
                output.flush()
                it.fileDescriptor.sync()
            }
        }
    }
}
