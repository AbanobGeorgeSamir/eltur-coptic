package org.elturcoptic.app

import android.app.Application
import android.os.Process
import androidx.work.Configuration
import androidx.work.WorkManager

class MainApplication : Application(), Configuration.Provider {
    override val workManagerConfiguration: Configuration
        get() = Configuration.Builder().build()

    override fun onCreate() {
        super.onCreate()
        if (Process.isIsolated()) {
            return
        }
        if (!WorkManager.isInitialized()) {
            WorkManager.initialize(this, workManagerConfiguration)
        }
    }
}