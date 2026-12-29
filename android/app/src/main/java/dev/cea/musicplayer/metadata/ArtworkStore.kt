package dev.cea.musicplayer.metadata

import android.content.ContentResolver
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import android.util.Base64
import dev.cea.musicplayer.core.WriteException
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.UUID

class StagedArtwork(val id: String, val preview: String, val width: Int, val height: Int)

/** Imports a picked image into private storage as a bounded, upright JPEG. */
class ArtworkStore(private val directory: File, private val resolver: ContentResolver) {
    fun import(source: Uri): StagedArtwork {
        val raw = read(source)
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(raw, 0, raw.size, bounds)
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) throw WriteException("UNSUPPORTED_IMAGE")
        if (bounds.outWidth.toLong() * bounds.outHeight > MAX_PIXELS) throw WriteException("IMAGE_TOO_LARGE")

        var sample = 1
        while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= MAX_EDGE) sample *= 2
        val options = BitmapFactory.Options().apply { inSampleSize = sample }
        var bitmap = BitmapFactory.decodeByteArray(raw, 0, raw.size, options)
            ?: throw WriteException("UNSUPPORTED_IMAGE")
        val scale = minOf(1f, MAX_EDGE.toFloat() / maxOf(bitmap.width, bitmap.height))
        val matrix = orientation(raw).apply { postScale(scale, scale) }
        bitmap = Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, matrix, true)

        var quality = 90
        var encoded = jpeg(bitmap, quality)
        while (encoded.size > MAX_OUTPUT && quality > 40) {
            quality -= 10
            encoded = jpeg(bitmap, quality)
        }
        if (encoded.size > MAX_OUTPUT) throw WriteException("IMAGE_TOO_LARGE")

        check(directory.isDirectory || directory.mkdirs())
        val id = UUID.randomUUID().toString()
        File(directory, "$id.jpg").writeBytes(encoded)
        val small = minOf(1f, 320f / maxOf(bitmap.width, bitmap.height))
        val thumbnail = Bitmap.createScaledBitmap(
            bitmap, (bitmap.width * small).toInt().coerceAtLeast(1),
            (bitmap.height * small).toInt().coerceAtLeast(1), true,
        )
        val preview = "data:image/jpeg;base64," + Base64.encodeToString(jpeg(thumbnail, 80), Base64.NO_WRAP)
        return StagedArtwork(id, preview, bitmap.width, bitmap.height)
    }

    fun read(id: String): ByteArray {
        val file = fileFor(id)
        if (!file.isFile) throw WriteException("ARTWORK_MISSING")
        return file.readBytes()
    }

    fun release(id: String) {
        fileFor(id).delete()
    }

    private fun fileFor(id: String): File {
        // IDs are UUIDs we issued; never treat them as paths.
        if (!id.matches(Regex("[0-9a-f-]{36}"))) throw WriteException("ARTWORK_MISSING")
        return File(directory, "$id.jpg")
    }

    private fun read(source: Uri): ByteArray {
        val output = ByteArrayOutputStream()
        resolver.openInputStream(source)?.use { input ->
            val buffer = ByteArray(64 * 1024)
            while (true) {
                val count = input.read(buffer)
                if (count < 0) break
                if (output.size() + count > MAX_INPUT) throw WriteException("IMAGE_TOO_LARGE")
                output.write(buffer, 0, count)
            }
        } ?: throw WriteException("UNSUPPORTED_IMAGE")
        return output.toByteArray()
    }

    private fun orientation(raw: ByteArray): Matrix {
        val matrix = Matrix()
        val value = try {
            ExifInterface(raw.inputStream()).getAttributeInt(
                ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL,
            )
        } catch (failure: Exception) {
            ExifInterface.ORIENTATION_NORMAL
        }
        when (value) {
            ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> matrix.postScale(-1f, 1f)
            ExifInterface.ORIENTATION_ROTATE_180 -> matrix.postRotate(180f)
            ExifInterface.ORIENTATION_FLIP_VERTICAL -> matrix.postScale(1f, -1f)
            ExifInterface.ORIENTATION_TRANSPOSE -> matrix.apply { postRotate(90f); postScale(-1f, 1f) }
            ExifInterface.ORIENTATION_ROTATE_90 -> matrix.postRotate(90f)
            ExifInterface.ORIENTATION_TRANSVERSE -> matrix.apply { postRotate(270f); postScale(-1f, 1f) }
            ExifInterface.ORIENTATION_ROTATE_270 -> matrix.postRotate(270f)
        }
        return matrix
    }

    private fun jpeg(bitmap: Bitmap, quality: Int): ByteArray =
        ByteArrayOutputStream().also { bitmap.compress(Bitmap.CompressFormat.JPEG, quality, it) }.toByteArray()

    private companion object {
        const val MAX_INPUT = 20 * 1024 * 1024
        const val MAX_PIXELS = 40_000_000L
        const val MAX_EDGE = 1600
        const val MAX_OUTPUT = 2 * 1024 * 1024
    }
}
