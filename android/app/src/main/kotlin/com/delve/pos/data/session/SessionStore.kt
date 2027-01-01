package com.delve.pos.data.session

import com.delve.pos.domain.Business
import com.delve.pos.domain.KeptTeam
import com.delve.pos.domain.Mate
import android.content.Context
import android.util.Log
import androidx.core.content.edit
import com.delve.pos.domain.PosJson
import com.delve.pos.domain.Session
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import java.util.UUID

/**
 * The login session (bearer token + staff). Persisted only encrypted with a Keystore-backed key; the token never
 * touches plain storage. A blob that cannot be decrypted is treated as "logged out".
 */
class SessionStore(context: Context) {
    private val prefs = context.getSharedPreferences("delve_session", Context.MODE_PRIVATE)
    private val cipher = KeystoreCipher("delve_session_key")
    private val _session = MutableStateFlow(load())
    val session: StateFlow<Session?> = _session

    @Synchronized
    fun setAccessPaused(token: String, paused: Boolean) {
        val current = _session.value ?: return
        if (current.token == token && current.accessPaused != paused) save(current.copy(accessPaused = paused))
    }

    @Synchronized
    fun save(session: Session) {
        prefs.edit { putString(KEY, cipher.encrypt(PosJson.encodeToString(Session.serializer(), session).toByteArray())) }
        _session.value = session
    }

    @Synchronized
    fun clear() {
        prefs.edit { remove(KEY) }
        _session.value = null
    }

    private fun load(): Session? {
        val blob = prefs.getString(KEY, null) ?: return null
        return try {
            PosJson.decodeFromString(Session.serializer(), String(cipher.decrypt(blob)))
        } catch (e: Exception) {
            Log.w("SessionStore", "stored session unreadable; treating as logged out", e)
            prefs.edit { remove(KEY) }
            null
        }
    }

    private companion object { const val KEY = "session_v1" }
}

/** Non-secret preferences: server URL, theme, the names on the sign-in page and "who used this device last" (to protect unsynced work of another user). */
class Settings(context: Context, private val defaultServerUrl: String) {
    private val prefs = context.getSharedPreferences("delve_settings", Context.MODE_PRIVATE)
    private val _serverUrl = MutableStateFlow(prefs.getString(SERVER_URL, null) ?: defaultServerUrl)
    val serverUrl: StateFlow<String> = _serverUrl

    fun setServerUrl(url: String) {
        val clean = url.trim().trimEnd('/').ifEmpty { defaultServerUrl }
        prefs.edit { putString(SERVER_URL, clean) }
        _serverUrl.value = clean
    }

    /** Theme id of this device (SPEC section 9); null until the user picks one. The UI maps unknown ids to the default. */
    private val _themeId = MutableStateFlow(prefs.getString(THEME, null))
    val themeId: StateFlow<String?> = _themeId

    fun setThemeId(id: String) {
        prefs.edit { putString(THEME, id) }
        _themeId.value = id
    }

    /** Kitchen board: play a tone when a ticket enters `new` (SPEC section 9). Default on. */
    private val _kitchenSound = MutableStateFlow(prefs.getBoolean(KITCHEN_SOUND, true))
    val kitchenSound: StateFlow<Boolean> = _kitchenSound

    fun setKitchenSound(on: Boolean) {
        prefs.edit { putBoolean(KITCHEN_SOUND, on) }
        _kitchenSound.value = on
    }

    /** Printers of this device, as JSON (see PrintSettings). */
    var printing: String?
        get() = prefs.getString(PRINTING, null)
        set(v) = prefs.edit { putString(PRINTING, v) }

    /** Tells this device from the others when it takes a print request. */
    val deviceId: String by lazy { prefs.getString(DEVICE, null) ?: UUID.randomUUID().toString().also { id -> prefs.edit { putString(DEVICE, id) } } }

    /** Names for the sign-in page (SPEC section 9). Stays after sign-out; only [forgetTeam] or another business takes it away. */
    private val _team = MutableStateFlow(prefs.getString(TEAM, null)?.let { runCatching { PosJson.decodeFromString(KeptTeam.serializer(), it) }.getOrNull() })
    val team: StateFlow<KeptTeam?> = _team

    @Synchronized
    fun keepTeam(business: Business, people: List<Mate>?) {
        val kept = KeptTeam(business.id, business.code, business.name, serverUrl.value).with(people, _team.value)
        prefs.edit { putString(TEAM, PosJson.encodeToString(KeptTeam.serializer(), kept)) }
        _team.value = kept
    }

    @Synchronized
    fun forgetTeam() {
        prefs.edit { remove(TEAM) }
        _team.value = null
    }

    var lastBusinessCode: String
        get() = prefs.getString(LAST_BUSINESS, "") ?: ""
        set(v) = prefs.edit { putString(LAST_BUSINESS, v) }

    var lastUsername: String
        get() = prefs.getString(LAST_USERNAME, "") ?: ""
        set(v) = prefs.edit { putString(LAST_USERNAME, v) }

    /** "<businessId>/<staffId>" of the last successful login; the outbox belongs to this user. */
    var lastUserKey: String?
        get() = prefs.getString(LAST_USER, null)
        set(v) = prefs.edit { putString(LAST_USER, v) }

    private companion object {
        const val SERVER_URL = "server_url"; const val LAST_BUSINESS = "last_business"
        const val LAST_USERNAME = "last_username"; const val LAST_USER = "last_user"
        const val THEME = "theme"; const val KITCHEN_SOUND = "kitchenSound"
        const val PRINTING = "printing"
        const val DEVICE = "device_id"; const val TEAM = "team"
    }
}
