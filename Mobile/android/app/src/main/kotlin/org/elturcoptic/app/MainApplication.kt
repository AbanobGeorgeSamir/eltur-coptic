package org.elturcoptic.app

import android.app.Application
import androidx.work.Configuration
import androidx.work.WorkManager

class MainApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        if (!WorkManager.isInitialized()) {
            WorkManager.initialize(this, Configuration.Builder().build())
        }
    }
}
