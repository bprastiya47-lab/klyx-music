#import <Foundation/Foundation.h>
#import <Capacitor/Capacitor.h>

CAP_PLUGIN(KlyxAudioEnginePlugin, "KlyxAudioEngine",
    CAP_PLUGIN_METHOD(updateNowPlaying, CAPPluginReturnPromise);
    CAP_PLUGIN_METHOD(updateLockscreenLyric, CAPPluginReturnPromise);
    CAP_PLUGIN_METHOD(setEq, CAPPluginReturnPromise);
    CAP_PLUGIN_METHOD(setBoostPercent, CAPPluginReturnPromise);
    CAP_PLUGIN_METHOD(setAudioSessionActive, CAPPluginReturnPromise);
    CAP_PLUGIN_METHOD(getState, CAPPluginReturnPromise);
    CAP_PLUGIN_METHOD(getAudioRoute, CAPPluginReturnPromise);
    CAP_PLUGIN_METHOD(presentAirPlayPicker, CAPPluginReturnPromise);
    CAP_PLUGIN_METHOD(updateWidgetState, CAPPluginReturnPromise);
    CAP_PLUGIN_METHOD(consumePendingWidgetAction, CAPPluginReturnPromise);
)
