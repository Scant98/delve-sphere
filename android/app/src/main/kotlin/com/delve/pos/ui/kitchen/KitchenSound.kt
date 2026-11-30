package com.delve.pos.ui.kitchen

import android.media.AudioManager
import android.media.ToneGenerator
import android.util.Log
import kotlinx.coroutines.delay

/**
 * Short notification beep when a ticket enters `new` (SPEC section 9). Generated, so no audio assets; the generator is
 * released right after the tone. A device without a tone generator just stays silent.
 */
suspend fun playNewTicketTone(durationMs: Int = 150) {
    val tone = runCatching { ToneGenerator(AudioManager.STREAM_NOTIFICATION, 80) }
        .onFailure { Log.w("KitchenSound", "no tone generator", it) }.getOrNull() ?: return
    try {
        tone.startTone(ToneGenerator.TONE_PROP_BEEP2, durationMs)
        delay(durationMs + 100L)
    } finally {
        tone.release()
    }
}
