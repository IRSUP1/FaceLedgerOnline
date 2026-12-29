package com.faceledger.app;

import android.app.Application;

/** The app itself: only so that the crash notes (UsageNotes) are ready before any screen, service or receiver starts. */
public class FLApp extends Application {
    @Override
    public void onCreate() {
        super.onCreate();
        UsageNotes.install(this);
    }
}
