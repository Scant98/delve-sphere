package com.delve.pos

import android.app.Application

class PosApp : Application() {
    /** Process-wide manual DI root (no framework). Created once; survives Activity recreation. */
    lateinit var container: AppContainer
        private set

    override fun onCreate() {
        super.onCreate()
        container = AppContainer(this)
    }
}
