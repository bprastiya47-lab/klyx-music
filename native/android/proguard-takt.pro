# TAKT Android ProGuard / R8 Rules
-keep class id.my.ohternyatapedia.takt.MainActivity$TaktMediaBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class id.my.ohternyatapedia.takt.TaktAudioService { *; }
-keep class id.my.ohternyatapedia.takt.TaktPlaybackService { *; }
-keep class id.my.ohternyatapedia.takt.TaktPlayerPlugin { *; }

# Keep Capacitor plugin annotations and bridge methods
-keepattributes *Annotation*
-keep class * extends com.getcapacitor.Plugin {
    @com.getcapacitor.PluginMethod <methods>;
}

# Rhino / NewPipeExtractor rules (used when NewPipeExtractor is enabled)
-dontwarn org.mozilla.javascript.**
-keep class org.mozilla.javascript.** { *; }
-dontwarn org.schabi.newpipe.extractor.**
-keep class org.schabi.newpipe.extractor.** { *; }
