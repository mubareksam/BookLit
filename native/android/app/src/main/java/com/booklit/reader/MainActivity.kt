package com.booklit.reader

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.runtime.getValue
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
            BooklitTheme {
                val state by viewModel.state.collectAsStateWithLifecycle()
                if (state.booting) {
                    LoadingScreen()
                } else {
                    NativeShell(viewModel = viewModel, state = state)
                }
            }
        }
    }
}
