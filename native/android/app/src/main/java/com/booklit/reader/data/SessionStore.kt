package com.booklit.reader.data

import android.content.Context
import android.content.SharedPreferences

/**
 * Where the session lives.
 *
 * Android app-private storage is already encrypted at rest on every device this
 * app supports (file-based encryption), the credential file is excluded from
 * cloud backup and device transfer (see res/xml/backup_rules.xml), and the token
 * is revocable server-side. What we do NOT do is leak it into logs, export it
 * with `adb backup`, or write it to external storage.
 */
class SessionStore(context: Context) {
    private val prefs: SharedPreferences =
        context.getSharedPreferences("booklit_session", Context.MODE_PRIVATE)

    var token: String?
        get() = prefs.getString(KEY_TOKEN, null)
        set(value) {
            prefs.edit().apply {
                if (value == null) remove(KEY_TOKEN) else putString(KEY_TOKEN, value)
            }.apply()
        }

    var baseUrl: String
        get() = prefs.getString(KEY_BASE_URL, null) ?: BuildConfigDefaults.baseUrl
        set(value) {
            val cleaned = value.trim().trimEnd('/')
            if (cleaned.isNotBlank()) prefs.edit().putString(KEY_BASE_URL, cleaned).apply()
        }

    val userId: String?
        get() = prefs.getString(KEY_USER_ID, null)

    fun saveIdentity(reader: Reader) {
        prefs.edit()
            .putString(KEY_USER_ID, reader.id)
            .putString(KEY_USERNAME, reader.username)
            .putString(KEY_DISPLAY_NAME, reader.displayName)
            .putString(KEY_EMAIL, reader.email)
            .apply()
    }

    fun clear() {
        prefs.edit().remove(KEY_TOKEN).apply()
    }

    /** Appearance: system | light | dark. Kept on the device, per reader. */
    var appearance: String
        get() = prefs.getString(KEY_APPEARANCE, "system") ?: "system"
        set(value) {
            prefs.edit().putString(KEY_APPEARANCE, value).apply()
        }

    /**
     * Notes are written to the device first, so a note taken on a train is not
     * lost to a dead signal; the server copy is the durable one.
     */
    var notesJson: String
        get() = prefs.getString(KEY_NOTES, "[]") ?: "[]"
        set(value) {
            prefs.edit().putString(KEY_NOTES, value).apply()
        }

    private companion object {
        const val KEY_TOKEN = "token"
        const val KEY_USER_ID = "user_id"
        const val KEY_BASE_URL = "base_url"
        const val KEY_USERNAME = "username"
        const val KEY_DISPLAY_NAME = "display_name"
        const val KEY_EMAIL = "email"
        const val KEY_APPEARANCE = "appearance"
        const val KEY_NOTES = "notes_json"
    }
}

/** Build-time default, kept in one place so the settings screen can override it. */
object BuildConfigDefaults {
    val baseUrl: String = com.booklit.reader.BuildConfig.BOOKLIT_BASE_URL
}
