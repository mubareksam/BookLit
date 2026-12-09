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

    /** Sign out: forget the credential, keep the server address and the theme. */
    fun clear() {
        prefs.edit().remove(KEY_TOKEN).apply()
    }

    /**
     * Delete the account on this device: the credential, the cached identity,
     * the notes kept for offline reading and any half-finished session. The
     * server has already let go; so does the phone.
     */
    fun clearAccount() {
        prefs.edit()
            .remove(KEY_TOKEN)
            .remove(KEY_USER_ID)
            .remove(KEY_USERNAME)
            .remove(KEY_DISPLAY_NAME)
            .remove(KEY_EMAIL)
            .remove(KEY_NOTES)
            .remove(KEY_SESSION_DRAFT)
            .apply()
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

    /**
     * A session in progress, kept on disk.
     *
     * Forty minutes of reading on a train, then the phone is killed for memory —
     * the reading must not vanish with the process. The draft holds the clock, the
     * pages turned, the words recalled and the checks, and it is restored paused:
     * time that was not measured is not credited, but the evidence survives.
     */
    var sessionDraftJson: String?
        get() = prefs.getString(KEY_SESSION_DRAFT, null)
        set(value) {
            prefs.edit().apply {
                if (value == null) remove(KEY_SESSION_DRAFT) else putString(KEY_SESSION_DRAFT, value)
            }.apply()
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
        const val KEY_SESSION_DRAFT = "session_draft_json"
    }
}

/** Build-time default, kept in one place so the settings screen can override it. */
object BuildConfigDefaults {
    val baseUrl: String = com.booklit.reader.BuildConfig.BOOKLIT_BASE_URL
}
