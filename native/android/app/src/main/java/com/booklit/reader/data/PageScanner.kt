package com.booklit.reader.data

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.TimeUnit

/**
 * One scan of one page, reduced to numbers.
 *
 * The photograph never leaves the phone. What travels is:
 *
 *   · the words the camera could read, so the server can compare them with the
 *     transcript of this same page from this same reader;
 *   · five measurements of the page itself, because the words alone can be
 *     screenshotted.
 *
 * The measurements are the same five the website produces in
 * `src/lib/domain/ocrService.ts`, computed the same way, so a phone and a laptop
 * are judged by the same rules rather than by their own opinions.
 */
data class PageScanPayload(
    val detectedPage: Int?,
    val text: String,
    val confidence: Double,
    val pagePlanes: Int,
    val spineCurvature: Double,
    val edgeFlatness: Double,
    val glareRatio: Double,
    val textLineSkew: Double
) {
    fun toJson(): JSONObject = JSONObject()
        .put("detectedPage", detectedPage ?: JSONObject.NULL)
        .put("observedText", text)
        .put("ocrConfidence", confidence)
        .put(
            "geometry",
            JSONObject()
                .put("pagePlanes", pagePlanes)
                .put("spineCurvature", spineCurvature)
                .put("edgeFlatness", edgeFlatness)
                .put("glareRatio", glareRatio)
                .put("textLineSkew", textLineSkew)
                .put(
                    "notes",
                    JSONArray().put("gutter ${(spineCurvature * 100).toInt()}% · lines ${(textLineSkew * 100).toInt()}%")
                )
        )

    companion object {
        fun fromJson(json: JSONObject?): PageScanPayload? {
            if (json == null) return null
            val geometry = json.optJSONObject("geometry") ?: JSONObject()
            return PageScanPayload(
                detectedPage = if (json.has("detectedPage") && !json.isNull("detectedPage")) {
                    json.optInt("detectedPage")
                } else {
                    null
                },
                text = json.optString("observedText"),
                confidence = json.optDouble("ocrConfidence", 0.0),
                pagePlanes = geometry.optInt("pagePlanes", 1),
                spineCurvature = geometry.optDouble("spineCurvature", 0.0),
                edgeFlatness = geometry.optDouble("edgeFlatness", 0.0),
                glareRatio = geometry.optDouble("glareRatio", 0.0),
                textLineSkew = geometry.optDouble("textLineSkew", 0.0)
            )
        }
    }
}

object PageScanner {
    /**
     * Read a captured page.
     *
     * OCR is ML Kit's on-device Latin model: it ships with the app, so scanning
     * works with no network. Geometry is computed from the decoded bitmap here,
     * next to the OCR, and thrown away with the frame.
     */
    /**
     * Reads an ISBN out of a photograph of a book's back cover.
     *
     * Barcodes themselves are not text, but the ISBN is always printed beside
     * them, and the same on-device recogniser that reads a page reads it. Only a
     * number with a valid ISBN-10/13 checksum is accepted, so a price or a
     * publisher's code is not mistaken for a book.
     */
    fun findIsbn(text: String): String? {
        val candidates = Regex("(?:97[89][\\s-]?)?[0-9][0-9\\s-]{8,16}[0-9Xx]")
            .findAll(text)
            .map { it.value.filter { ch -> ch.isDigit() || ch == 'X' || ch == 'x' } }
            .map { it.uppercase() }
            .distinct()
        return candidates.firstOrNull { isbn13(it) || isbn10(it) }
    }

    private fun isbn13(value: String): Boolean {
        if (value.length != 13 || !value.all { it.isDigit() }) return false
        val sum = value.take(12).mapIndexed { i, ch -> (ch - '0') * if (i % 2 == 0) 1 else 3 }.sum()
        return (10 - sum % 10) % 10 == (value[12] - '0')
    }

    private fun isbn10(value: String): Boolean {
        if (value.length != 10) return false
        var sum = 0
        value.forEachIndexed { i, ch ->
            val digit = if (ch == 'X') 10 else if (ch.isDigit()) ch - '0' else return false
            sum += (10 - i) * digit
        }
        return sum % 11 == 0
    }

    suspend fun analyse(context: Context, uri: Uri, hintPage: Int?): PageScanPayload? {
        val bitmap = decode(context, uri) ?: return null
        val words = readWords(bitmap)
        val geometry = measure(bitmap)
        bitmap.recycle()

        val page = words.pageNumber ?: hintPage
        return PageScanPayload(
            detectedPage = page,
            text = words.text.take(700),
            confidence = if (words.text.length > 40) 0.85 else 0.4,
            pagePlanes = geometry.pagePlanes,
            spineCurvature = geometry.spineCurvature,
            edgeFlatness = geometry.edgeFlatness,
            glareRatio = geometry.glareRatio,
            textLineSkew = geometry.textLineSkew
        )
    }

    private data class Words(val text: String, val pageNumber: Int?)

    private fun decode(context: Context, uri: Uri): Bitmap? = try {
        context.contentResolver.openInputStream(uri)?.use { stream ->
            BitmapFactory.decodeStream(stream)
        }
    } catch (_: Exception) {
        null
    }

    private fun readWords(bitmap: Bitmap): Words {
        return try {
            val image = InputImage.fromBitmap(bitmap, 0)
            val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
            val result = Tasks.await(recognizer.process(image), 12, TimeUnit.SECONDS)
            val flat = result.text.replace(Regex("\\s+"), " ").trim()
            Words(flat, findPageNumber(flat))
        } catch (_: Exception) {
            Words("", null)
        }
    }

    /** A page number is a short number standing alone near the text. */
    private fun findPageNumber(text: String): Int? {
        val matches = Regex("(?<![\\d])([1-9][0-9]{0,4})(?![\\d])").findAll(text)
        for (match in matches) {
            val value = match.value.toIntOrNull() ?: continue
            if (value in 1..4000) return value
        }
        return null
    }

    /**
     * The same five numbers, measured the same way as on the web:
     * a gutter that darkens near the spine, baselines that fan across the page,
     * edges that fall away toward the margins, and glare.
     */
    private data class Geometry(
        val pagePlanes: Int,
        val spineCurvature: Double,
        val edgeFlatness: Double,
        val glareRatio: Double,
        val textLineSkew: Double
    )

    private fun measure(source: Bitmap): Geometry {
        val width = 180
        val height = maxOf(120, (source.height.toDouble() / source.width * width).toInt())
        val small = Bitmap.createScaledBitmap(source, width, height, true)
        val pixels = IntArray(width * height)
        small.getPixels(pixels, 0, width, 0, 0, width, height)
        small.recycle()

        val luma = DoubleArray(width * height)
        var glare = 0
        for (i in pixels.indices) {
            val p = pixels[i]
            val r = (p shr 16) and 0xFF
            val g = (p shr 8) and 0xFF
            val b = p and 0xFF
            val value = 0.2126 * r + 0.7152 * g + 0.0722 * b
            luma[i] = value
            if (value > 246) glare += 1
        }

        val top = (height * 0.15).toInt()
        val bottom = (height * 0.85).toInt()
        val column = DoubleArray(width)
        for (x in 0 until width) {
            var sum = 0.0
            for (y in top until bottom) sum += luma[y * width + x]
            column[x] = sum / maxOf(1, bottom - top)
        }

        var gutterMin = Double.MAX_VALUE
        for (x in (width * 0.3).toInt() until (width * 0.7).toInt()) {
            val smoothed =
                (column[maxOf(0, x - 2)] + column[x] + column[minOf(width - 1, x + 2)]) / 3.0
            if (smoothed < gutterMin) gutterMin = smoothed
        }
        fun band(from: Double, to: Double): Double {
            var sum = 0.0
            var count = 0
            for (x in (width * from).toInt() until (width * to).toInt()) {
                sum += column[x]
                count += 1
            }
            return sum / maxOf(1, count)
        }

        val leftEdge = band(0.05, 0.2)
        val rightEdge = band(0.8, 0.95)
        val sides = (leftEdge + rightEdge) / 2.0
        val depth = if (sides > 1) maxOf(0.0, (sides - gutterMin) / sides) else 0.0
        val planes = if (depth > 0.05) 2 else 1
        val curvature = minOf(1.0, depth / 0.35)

        val strips = 10
        val peaks = mutableListOf<Double>()
        for (strip in 0 until strips) {
            val x0 = (width * strip / strips) + 4
            val x1 = (width * (strip + 1) / strips) - 4
            if (x1 <= x0) continue
            var bestRow = -1
            var bestDark = Double.MAX_VALUE
            var y = top
            while (y < bottom) {
                var sum = 0.0
                for (x in x0 until x1) sum += luma[y * width + x]
                val mean = sum / (x1 - x0)
                if (mean < bestDark) {
                    bestDark = mean
                    bestRow = y
                }
                y += 2
            }
            if (bestRow >= 0) peaks.add(bestRow.toDouble() / height)
        }

        var skew = 0.0
        if (peaks.size >= 4) {
            val mean = peaks.average()
            val variance = peaks.sumOf { (it - mean) * (it - mean) } / peaks.size
            skew = minOf(1.0, Math.sqrt(variance) / 0.06)
        }

        val edgeVariance =
            (Math.abs(leftEdge - sides) + Math.abs(rightEdge - sides)) / maxOf(1.0, sides * 2)
        val flatness = minOf(1.0, edgeVariance / 0.12)

        fun round(value: Double) = Math.round(value * 1000) / 1000.0
        return Geometry(
            pagePlanes = planes,
            spineCurvature = round(curvature),
            edgeFlatness = round(flatness),
            glareRatio = round(glare.toDouble() / (width * height)),
            textLineSkew = round(skew)
        )
    }
}
