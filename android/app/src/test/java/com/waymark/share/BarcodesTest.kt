package com.waymark.share

import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.qrcode.QRCodeWriter
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

/** Passes drawn the way an airline app shows them: a code in a phone-sized screenshot. */
class BarcodesTest {

    // One leg, then the conditional block and a signature, as a US carrier's mobile pass carries.
    private val pass = "M1DOE/JANE            EK7QH2P SFOORDUA 0123 334Y012A0045 147>5181WW1334BUA " +
        "             2901623456789012UA UA 12345678901    *30600000K09  ^160MEUCIQDx3k9vR2nZ"

    private val white = 0xffffffff.toInt()
    private val black = 0xff000000.toInt()

    /** A [width] × [height] screen with the code at [size] px, [top] down, and a header of solid blocks. */
    private fun screenshot(
        text: String,
        width: Int = 1080,
        height: Int = 2340,
        size: Int = 760,
        top: Int = 900,
        dark: Boolean = false,
    ): IntArray {
        val paper = if (dark) black else white
        val ink = if (dark) white else black
        val pixels = IntArray(width * height) { paper }
        // App chrome: a logo and buttons, square and dark, the kind that look like finder patterns.
        for ((x0, y0, s) in listOf(Triple(60, 120, 90), Triple(930, 120, 90), Triple(60, 2100, 140))) {
            for (y in y0 until y0 + s) for (x in x0 until x0 + s) pixels[y * width + x] = ink
        }
        val hints = mapOf(EncodeHintType.ERROR_CORRECTION to ErrorCorrectionLevel.M, EncodeHintType.MARGIN to 2)
        val matrix = QRCodeWriter().encode(text, BarcodeFormat.QR_CODE, size, size, hints)
        val left = (width - size) / 2
        for (y in 0 until size) for (x in 0 until size) {
            if (matrix[x, y]) pixels[(top + y) * width + left + x] = ink
        }
        return pixels
    }

    @Test
    fun aQrPassInAScreenshotReads() {
        assertEquals(pass, Barcodes.readPixels(1080, 2340, screenshot(pass)))
    }

    @Test
    fun aQrPassInDarkModeReads() {
        assertEquals(pass, Barcodes.readPixels(1080, 2340, screenshot(pass, dark = true)))
    }

    @Test
    fun aSmallQrLowOnTheScreenReads() {
        assertEquals(pass, Barcodes.readPixels(1080, 2340, screenshot(pass, size = 420, top = 1500)))
    }

    @Test
    fun aTripCodeReadsToo() {
        val code = "waymark://import?d=eJyrVkrLz1eyUkpKLFKqBQAvBgVV"
        assertEquals(code, Barcodes.readPixels(1080, 2340, screenshot(code)))
    }

    @Test
    fun aBlankScreenHasNothing() {
        assertNull(Barcodes.readPixels(400, 800, IntArray(400 * 800) { white }))
    }
}
