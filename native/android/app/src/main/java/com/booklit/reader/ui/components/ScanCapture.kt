package com.booklit.reader.ui.components

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import com.booklit.reader.data.PageScanPayload
import com.booklit.reader.data.PageScanner
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

/**
 * A page scan, the Android way.
 *
 * The frame is taken by the system camera into the app's own cache, read once,
 * and deleted. Telling the server "I scanned it" is worth nothing; the words and
 * the measurements are what count, and that is all this keeps.
 *
 * Exposed as a plain lambda so the session screen can put "Scan this page"
 * wherever it belongs without knowing anything about intents.
 */
@Composable
fun rememberPageScan(
    onScanned: (PageScanPayload) -> Unit,
    onFailed: (String) -> Unit
): () -> Unit {
    val context: Context = LocalContext.current
    val scope = rememberCoroutineScope()
    var pending by remember { mutableStateOf<Uri?>(null) }

    val takePicture = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.TakePicture()
    ) { captured ->
        val uri = pending
        pending = null
        if (uri == null) return@rememberLauncherForActivityResult
        if (!captured) {
            deleteScan(uri)
            onFailed("No frame taken. A photo of the open page is what proves it.")
            return@rememberLauncherForActivityResult
        }
        scope.launch {
            val payload = withContext(Dispatchers.IO) {
                try {
                    PageScanner.analyse(context, uri, null)
                } catch (_: Exception) {
                    null
                } finally {
                    deleteScan(uri)
                }
            }
            if (payload == null || payload.text.length < 20) {
                onFailed("No readable page text. Lay the page flat with light across it, not behind it.")
            } else {
                onScanned(payload)
            }
        }
    }

    val startCapture: () -> Unit = remember(takePicture) {
        {
            val uri = newScanUri(context)
            if (uri == null) {
                onFailed("This phone would not open a camera file for the scan.")
            } else {
                pending = uri
                takePicture.launch(uri)
            }
        }
    }

    val askPermission = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) {
            startCapture()
        } else {
            onFailed(
                "A page scan needs the camera. Without it the session is logged, not verified."
            )
        }
    }

    return remember(startCapture, askPermission) {
        {
            val granted = ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.CAMERA
            ) == PackageManager.PERMISSION_GRANTED
            if (granted) {
                startCapture()
            } else {
                askPermission.launch(Manifest.permission.CAMERA)
            }
        }
    }
}

private fun scanDirectory(context: Context): File =
    File(context.cacheDir, "scans").apply { if (!exists()) mkdirs() }

private fun newScanUri(context: Context): Uri? = try {
    val file = File(scanDirectory(context), "page-${System.currentTimeMillis()}.jpg")
    FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
} catch (_: Exception) {
    null
}

private fun deleteScan(uri: Uri) {
    try {
        val file = File(uri.path ?: return)
        if (file.exists()) file.delete()
    } catch (_: Exception) {
        // Leftovers in the cache are harmless: the system sweeps it.
    }
}
