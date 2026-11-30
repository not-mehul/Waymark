package com.waymark.share

import android.graphics.BitmapFactory
import com.google.zxing.BarcodeFormat
import com.google.zxing.BinaryBitmap
import com.google.zxing.DecodeHintType
import com.google.zxing.LuminanceSource
import com.google.zxing.MultiFormatReader
import com.google.zxing.RGBLuminanceSource
import com.google.zxing.ReaderException
import com.google.zxing.common.GlobalHistogramBinarizer
import com.google.zxing.common.HybridBinarizer
import com.google.zxing.multi.GenericMultipleBarcodeReader
import com.google.zxing.multi.qrcode.QRCodeMultiReader

/**
 * Codes read from a picture with ZXing and nothing else: no camera
 * permission, no network, no Play services. A boarding pass from a screenshot
 * of a mobile one or a photo of a printed one, or a friend's trip code. The
 * page picks the picture and shrinks it before it crosses the bridge.
 */
object Barcodes {

    private const val MAX_SIDE = 2048

    /** Past this, a smaller copy is tried too: a big QR's modules can be too coarse for the finder. */
    private const val SMALLER_SIDE = 1024

    private val HINTS = mapOf(
        DecodeHintType.POSSIBLE_FORMATS to listOf(
            BarcodeFormat.QR_CODE,
            BarcodeFormat.AZTEC,
            BarcodeFormat.PDF_417,
            BarcodeFormat.DATA_MATRIX,
        ),
        DecodeHintType.TRY_HARDER to true,
        // A pass screenshotted in dark mode is light on dark.
        DecodeHintType.ALSO_INVERTED to true,
    )

    /** The start of a boarding pass's text (IATA BCBP): format M, then how many legs. */
    private val BOARDING_PASS = Regex("M[1-9][^\\r\\n]{20}")

    /** The text of the code in [image], or null when none can be read. */
    fun read(image: ByteArray): String? {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(image, 0, image.size, bounds)
        val longest = maxOf(bounds.outWidth, bounds.outHeight)
        if (longest <= 0) return null
        var sample = 1
        while (longest / sample > MAX_SIDE) sample *= 2
        val options = BitmapFactory.Options().apply { inSampleSize = sample }
        val bitmap = BitmapFactory.decodeByteArray(image, 0, image.size, options) ?: return null
        val pixels = IntArray(bitmap.width * bitmap.height)
        bitmap.getPixels(pixels, 0, bitmap.width, 0, 0, bitmap.width, bitmap.height)
        val width = bitmap.width
        val height = bitmap.height
        bitmap.recycle()
        return readPixels(width, height, pixels)
    }

    /**
     * The text of the code in a picture of [width] × [height] ARGB [pixels].
     * A screenshot of a pass is mostly not the pass: an airline's app puts
     * logos, buttons and sometimes a second code around it, and any of those
     * can throw ZXing's finder off. So it looks at the whole picture, then a
     * smaller copy, then the middle square, each read two ways, and prefers a
     * boarding pass to anything else it finds.
     */
    fun readPixels(width: Int, height: Int, pixels: IntArray): String? {
        val whole = RGBLuminanceSource(width, height, pixels)
        val found = LinkedHashSet<String>()
        for (source in sources(whole, width, height, pixels)) {
            for (text in decodeAll(source)) {
                if (BOARDING_PASS.containsMatchIn(text)) return text
                found += text
            }
            // Something else read (a trip code, say): no need to look harder.
            if (found.isNotEmpty()) return found.first()
        }
        return null
    }

    private fun sources(whole: LuminanceSource, width: Int, height: Int, pixels: IntArray): Sequence<LuminanceSource> =
        sequence {
            yield(whole)
            val longest = maxOf(width, height)
            if (longest > SMALLER_SIDE) yield(scaled(width, height, pixels, SMALLER_SIDE.toFloat() / longest))
            val side = minOf(width, height)
            if (width != height) yield(whole.crop((width - side) / 2, (height - side) / 2, side, side))
        }

    /** Every code that reads in [source], with each binarizer and reader in turn. */
    private fun decodeAll(source: LuminanceSource): List<String> {
        val texts = LinkedHashSet<String>()
        // The hybrid binarizer suits screenshots; the global one copes better
        // with a photo of paper under uneven light.
        for (binarizer in listOf(HybridBinarizer(source), GlobalHistogramBinarizer(source))) {
            val bitmap = BinaryBitmap(binarizer)
            attempt { texts += MultiFormatReader().decode(bitmap, HINTS).text }
            // Several finder patterns tried in combination: a stray square in
            // an app's layout no longer hides the real code.
            attempt { QRCodeMultiReader().decodeMultiple(bitmap, HINTS).forEach { texts += it.text } }
            attempt {
                GenericMultipleBarcodeReader(MultiFormatReader()).decodeMultiple(bitmap, HINTS)
                    .forEach { texts += it.text }
            }
            if (texts.any { BOARDING_PASS.containsMatchIn(it) }) break
        }
        return texts.toList()
    }

    private inline fun attempt(read: () -> Unit) {
        try {
            read()
        } catch (_: ReaderException) {
            // Nothing found this way; the next one may.
        } catch (_: RuntimeException) {
            // ZXing throws the odd index error on a damaged code; treat it as not found.
        }
    }

    /** A copy at [scale], each new pixel the average of the ones it covers. */
    private fun scaled(width: Int, height: Int, pixels: IntArray, scale: Float): LuminanceSource {
        val w = maxOf(1, (width * scale).toInt())
        val h = maxOf(1, (height * scale).toInt())
        val out = IntArray(w * h)
        for (y in 0 until h) {
            val y0 = y * height / h
            val y1 = maxOf(y0 + 1, (y + 1) * height / h)
            for (x in 0 until w) {
                val x0 = x * width / w
                val x1 = maxOf(x0 + 1, (x + 1) * width / w)
                var r = 0
                var g = 0
                var b = 0
                var n = 0
                for (yy in y0 until y1) {
                    for (xx in x0 until x1) {
                        val p = pixels[yy * width + xx]
                        r += (p shr 16) and 0xff
                        g += (p shr 8) and 0xff
                        b += p and 0xff
                        n++
                    }
                }
                out[y * w + x] = (0xff shl 24) or ((r / n) shl 16) or ((g / n) shl 8) or (b / n)
            }
        }
        return RGBLuminanceSource(w, h, out)
    }
}
