package com.booklit.reader

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.core.view.WindowCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.booklit.reader.ui.LoadingScreen
import com.booklit.reader.ui.NativeShell
import com.booklit.reader.ui.theme.BooklitTheme

/**
 * The Android app: one activity, Compose navigation, no embedded browser.
 */
class MainActivity : ComponentActivity() {

    private val viewModel: BooklitViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            val state by viewModel.state.collectAsStateWithLifecycle()
            // Appearance is a stored preference, so the sheet cannot flash the
            // wrong stock for a frame: it is decided before anything is drawn.
            val dark = when (state.appearance) {
                "dark" -> true
                "light" -> false
                else -> isSystemInDarkTheme()
            }
            BooklitTheme(dark = dark) {
                SideEffect {
                    WindowCompat.getInsetsController(window, window.decorView)
                        .isAppearanceLightStatusBars = !dark
                }
                if (state.booting) {
                    LoadingScreen()
                } else {
                    NativeShell(viewModel = viewModel, state = state)
                }
            }
        }
    }
}
