# TAKT / ReFourX Android ProGuard / R8 Rules
-optimizationpasses 2
-allowaccessmodification
-keepattributes Signature,InnerClasses,EnclosingMethod,*Annotation*

-keep class id.my.ohternyatapedia.takt.MainActivity { *; }
-keep class id.my.ohternyatapedia.takt.TaktPlaybackService { *; }
-keep class id.my.ohternyatapedia.takt.TaktPlaybackService$* { *; }
-keep class id.my.ohternyatapedia.takt.TaktPlayerPlugin { *; }
-keep class id.my.ohternyatapedia.takt.TaktStreamResolver { *; }
-keep class id.my.ohternyatapedia.takt.TaktPlaybackStore { *; }
-keep class id.my.ohternyatapedia.takt.TaktPlaybackStore$* { *; }
-keep class id.my.ohternyatapedia.takt.RadioExtender { *; }
-keep class id.my.ohternyatapedia.takt.PlaybackErrorPolicy { *; }
-keep class id.my.ohternyatapedia.takt.ResolveException { *; }
-keep class id.my.ohternyatapedia.takt.ErrorKind { *; }
-keep class id.my.ohternyatapedia.takt.ReFourXVoiceService { *; }
-keep class id.my.ohternyatapedia.takt.ReFourXVoiceService$* { *; }
-keep class id.my.ohternyatapedia.takt.TaktVaultPlugin { *; }
-keep class id.my.ohternyatapedia.takt.TaktVaultValidator { *; }
-keep class id.my.ohternyatapedia.takt.AudioDspBridge { *; }
-keep class id.my.ohternyatapedia.takt.DeviceAudioMonitor { *; }
-keep class id.my.ohternyatapedia.takt.DeviceAudioMonitor$* { *; }
-keep class id.my.ohternyatapedia.takt.OfflineCachePolicy { *; }
-keep class id.my.ohternyatapedia.takt.OfflineStorageManager { *; }
-keep class id.my.ohternyatapedia.takt.ReFourXMediaLibraryService { *; }
-keep class id.my.ohternyatapedia.takt.ReFourXQuickTileService { *; }
-keep class id.my.ohternyatapedia.takt.ReFourXFloatingIslandService { *; }
-keep class id.my.ohternyatapedia.takt.widgets.** { *; }

# Keep Capacitor plugin annotations and bridge methods
-keep class * extends com.getcapacitor.Plugin {
    @com.getcapacitor.PluginMethod <methods>;
}

# AndroidX Credentials & Google Identity rules
-dontwarn androidx.credentials.**
-keep class androidx.credentials.** { *; }
-dontwarn com.google.android.libraries.identity.googleid.**
-keep class com.google.android.libraries.identity.googleid.** { *; }

# Media3 / ExoPlayer rules
-dontwarn androidx.media3.**
-keep class androidx.media3.session.** { *; }
-keep class androidx.media3.exoplayer.** { *; }

# Rhino / NewPipeExtractor rules
-dontwarn org.mozilla.javascript.**
-keep class org.mozilla.javascript.** { *; }
-dontwarn org.schabi.newpipe.extractor.**
-keep class org.schabi.newpipe.extractor.** { *; }
