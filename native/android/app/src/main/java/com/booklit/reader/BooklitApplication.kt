package com.booklit.reader

import android.app.Application
import com.booklit.reader.data.BooklitRepository

/**
 * Application object: one repository, one token, for the whole process.
 */
class BooklitApplication : Application() {
    lateinit var repository: BooklitRepository
        private set

    override fun onCreate() {
        super.onCreate()
        repository = BooklitRepository(this)
    }
}
