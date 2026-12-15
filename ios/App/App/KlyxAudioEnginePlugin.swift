import Foundation
import AVFoundation
import AVKit
import MediaPlayer
import UIKit
import Capacitor
#if canImport(WidgetKit)
import WidgetKit
#endif

/// Native iOS Capacitor audio, AirPlay & WidgetKit bridge mirroring `native/android/TaktPlaybackService.java`
/// and `TaktPlayerPlugin.java`.
///
/// Uses:
/// - `AVAudioSession` (`.playback`, `.allowAirPlay`, `.allowBluetoothA2DP`) with interruption & route recovery
/// - `AVAudioEngine` + 10-band `AVAudioUnitEQ` + `AVAudioUnitDynamicsProcessor` soft limiter
/// - `MPNowPlayingInfoCenter` (with artwork) + `MPRemoteCommandCenter` for Lock Screen & Control Center parity
/// - `AVRoutePickerView` bridge for native AirPlay / Bluetooth output selection
/// - App Groups `UserDefaults` + `WidgetCenter.shared.reloadAllTimelines()` for event-driven widgets
@objc(KlyxAudioEnginePlugin)
public class KlyxAudioEnginePlugin: CAPPlugin {
    public static let widgetAppGroupSuite = "group.id.my.ohternyatapedia.takt.widgets"
    public static let widgetStateKey = "refourx_widget_state_v1"
    public static let pendingWidgetActionKey = "refourx_pending_widget_action_v1"
    private static weak var activeInstance: KlyxAudioEnginePlugin?

    private let audioEngine = AVAudioEngine()
    private let playerNode = AVAudioPlayerNode()
    private let eqNode = AVAudioUnitEQ(numberOfBands: 10)
    private let limiterNode = AVAudioUnitDynamicsProcessor()
    private let eqFrequencies: [Float] = KlyxBoostMapper.eq10BandFrequencies

    private var currentAudioFile: AVAudioFile?
    private var currentRate: Float = 1.0
    private var currentBoostPercent: Int = 100
    private var currentTitle: String = ""
    private var currentArtist: String = ""
    private var currentAlbum: String = ""
    private var currentArtwork: MPMediaItemArtwork?
    private var currentDurationSec: Double = 0
    private var currentElapsedSec: Double = 0
    private var currentIsPlaying: Bool = false
    private var lockscreenLyricsEnabled: Bool = true
    private var currentActiveLyricLine: String = ""
    private var currentPrevLyricLine: String = ""
    private var currentNextLyricLine: String = ""
    private var lastEmittedLockscreenLyric: String = ""
    private var isEngineConfigured: Bool = false

    public override func load() {
        super.load()
        KlyxAudioEnginePlugin.activeInstance = self
        configureAudioSession()
        configureAudioEngine()
        configureRemoteCommands()
        observeAudioInterruptions()
    }

    deinit {
        NotificationCenter.default.removeObserver(self)
        audioEngine.stop()
    }

    private func configureAudioSession() {
        let session = AVAudioSession.sharedInstance()
        do {
            try session.setCategory(.playback, mode: .default, options: [.allowAirPlay, .allowBluetoothA2DP])
            try session.setActive(true)
        } catch {
            CAPLog.print("[KlyxAudioEngine] Failed to configure AVAudioSession: \(error.localizedDescription)")
        }
    }

    private func configureAudioEngine() {
        guard !isEngineConfigured else { return }

        for (index, freq) in eqFrequencies.enumerated() where index < eqNode.bands.count {
            let band = eqNode.bands[index]
            band.filterType = index == 0 ? .lowShelf : (index == eqFrequencies.count - 1 ? .highShelf : .parametric)
            band.frequency = freq
            band.bandwidth = 1.0
            band.gain = 0.0
            band.bypass = false
        }
        eqNode.globalGain = 0.0

        // Configure AVAudioUnitDynamicsProcessor as an anti-clipping soft limiter
        limiterNode.threshold = KlyxBoostMapper.softLimiterThresholdDb(forBoostPercent: currentBoostPercent)
        limiterNode.headRoom = KlyxBoostMapper.softLimiterHeadRoomDb(forBoostPercent: currentBoostPercent)
        limiterNode.attackTime = 0.005
        limiterNode.releaseTime = 0.12
        limiterNode.masterGain = 0.0
        limiterNode.bypass = false

        audioEngine.attach(playerNode)
        audioEngine.attach(eqNode)
        audioEngine.attach(limiterNode)
        audioEngine.connect(playerNode, to: eqNode, format: nil)
        audioEngine.connect(eqNode, to: limiterNode, format: nil)
        audioEngine.connect(limiterNode, to: audioEngine.mainMixerNode, format: nil)
        isEngineConfigured = true
    }

    private func configureRemoteCommands() {
        let center = MPRemoteCommandCenter.shared()

        center.playCommand.isEnabled = true
        center.playCommand.addTarget { [weak self] _ in
            self?.notifyListeners("remoteCommand", data: ["command": "play"])
            return .success
        }

        center.pauseCommand.isEnabled = true
        center.pauseCommand.addTarget { [weak self] _ in
            self?.notifyListeners("remoteCommand", data: ["command": "pause"])
            return .success
        }

        center.togglePlayPauseCommand.isEnabled = true
        center.togglePlayPauseCommand.addTarget { [weak self] _ in
            self?.notifyListeners("remoteCommand", data: ["command": "toggle"])
            return .success
        }

        center.nextTrackCommand.isEnabled = true
        center.nextTrackCommand.addTarget { [weak self] _ in
            self?.notifyListeners("remoteCommand", data: ["command": "next"])
            return .success
        }

        center.previousTrackCommand.isEnabled = true
        center.previousTrackCommand.addTarget { [weak self] _ in
            self?.notifyListeners("remoteCommand", data: ["command": "prev"])
            return .success
        }

        center.skipBackwardCommand.isEnabled = true
        center.skipBackwardCommand.preferredIntervals = [10]
        center.skipBackwardCommand.addTarget { [weak self] event in
            let interval = (event as? MPSkipIntervalCommandEvent)?.interval ?? 10
            let nextPos = max(0, (self?.currentElapsedSec ?? 0) - interval)
            self?.currentElapsedSec = nextPos
            self?.notifyListeners("remoteCommand", data: [
                "command": "seek",
                "positionSec": nextPos
            ])
            self?.refreshNowPlayingInfo(isPlaying: self?.currentIsPlaying ?? true)
            return .success
        }

        center.skipForwardCommand.isEnabled = true
        center.skipForwardCommand.preferredIntervals = [10]
        center.skipForwardCommand.addTarget { [weak self] event in
            let interval = (event as? MPSkipIntervalCommandEvent)?.interval ?? 10
            let dur = self?.currentDurationSec ?? 0
            let rawPos = (self?.currentElapsedSec ?? 0) + interval
            let nextPos = dur > 0 ? min(dur, rawPos) : rawPos
            self?.currentElapsedSec = nextPos
            self?.notifyListeners("remoteCommand", data: [
                "command": "seek",
                "positionSec": nextPos
            ])
            self?.refreshNowPlayingInfo(isPlaying: self?.currentIsPlaying ?? true)
            return .success
        }

        center.changePlaybackPositionCommand.isEnabled = true
        center.changePlaybackPositionCommand.addTarget { [weak self] event in
            guard let posEvent = event as? MPChangePlaybackPositionCommandEvent else {
                return .commandFailed
            }
            self?.currentElapsedSec = max(0, posEvent.positionTime)
            self?.notifyListeners("remoteCommand", data: [
                "command": "seek",
                "positionSec": posEvent.positionTime
            ])
            self?.refreshNowPlayingInfo(isPlaying: true)
            return .success
        }
    }

    private func observeAudioInterruptions() {
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(handleAudioInterruption(_:)),
            name: AVAudioSession.interruptionNotification,
            object: AVAudioSession.sharedInstance()
        )
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(handleRouteChange(_:)),
            name: AVAudioSession.routeChangeNotification,
            object: AVAudioSession.sharedInstance()
        )
    }

    @objc private func handleAudioInterruption(_ notification: Notification) {
        guard let info = notification.userInfo,
              let typeRaw = info[AVAudioSessionInterruptionTypeKey] as? UInt,
              let type = AVAudioSession.InterruptionType(rawValue: typeRaw) else {
            return
        }
        if type == .began {
            playerNode.pause()
            notifyListeners("remoteCommand", data: ["command": "pause", "reason": "interruption"])
        } else if type == .ended {
            let optsRaw = info[AVAudioSessionInterruptionOptionKey] as? UInt ?? 0
            let opts = AVAudioSession.InterruptionOptions(rawValue: optsRaw)
            if opts.contains(.shouldResume) {
                try? AVAudioSession.sharedInstance().setActive(true)
                if !audioEngine.isRunning {
                    try? audioEngine.start()
                }
                playerNode.play()
                notifyListeners("remoteCommand", data: ["command": "play", "reason": "interruptionEnded"])
            }
        }
    }

    @objc private func handleRouteChange(_ notification: Notification) {
        guard let info = notification.userInfo,
              let reasonRaw = info[AVAudioSessionRouteChangeReasonKey] as? UInt,
              let reason = AVAudioSession.RouteChangeReason(rawValue: reasonRaw) else {
            return
        }
        if reason == .oldDeviceUnavailable {
            playerNode.pause()
            notifyListeners("remoteCommand", data: ["command": "pause", "reason": "headphonesUnplugged"])
        }
        notifyListeners("audioRouteChanged", data: buildAudioRoutePayload())
    }

    private func buildAudioRoutePayload() -> [String: Any] {
        let outputs = AVAudioSession.sharedInstance().currentRoute.outputs
        guard let primary = outputs.first else {
            return [
                "type": "speaker",
                "productName": "iPhone Speaker",
                "isAirPlay": false,
                "isUsbDac": false
            ]
        }
        let mappedType: String
        var isAirPlay = false
        var isUsb = false
        switch primary.portType {
        case .airPlay:
            mappedType = "airplay"
            isAirPlay = true
        case .bluetoothA2DP, .bluetoothLE, .bluetoothHFP:
            mappedType = "bluetooth"
        case .headphones, .lineOut:
            mappedType = "wired"
        case .usbAudio:
            mappedType = "usb-dac"
            isUsb = true
        default:
            mappedType = "speaker"
        }
        return [
            "type": mappedType,
            "productName": primary.portName,
            "portType": primary.portType.rawValue,
            "isAirPlay": isAirPlay,
            "isUsbDac": isUsb
        ]
    }

    private func refreshNowPlayingInfo(isPlaying: Bool) {
        currentIsPlaying = isPlaying
        let hasLiveLyric = lockscreenLyricsEnabled && !currentActiveLyricLine.isEmpty
        let formattedArtist: String
        if hasLiveLyric {
            formattedArtist = currentArtist.isEmpty
                ? "♪ \(currentActiveLyricLine)"
                : "♪ \(currentActiveLyricLine) • \(currentArtist)"
        } else {
            formattedArtist = currentArtist
        }
        var info: [String: Any] = [
            MPMediaItemPropertyTitle: currentTitle,
            MPMediaItemPropertyArtist: formattedArtist,
            MPMediaItemPropertyPlaybackDuration: currentDurationSec,
            MPNowPlayingInfoPropertyElapsedPlaybackTime: currentElapsedSec,
            MPNowPlayingInfoPropertyPlaybackRate: isPlaying ? currentRate : 0.0
        ]
        if hasLiveLyric {
            info[MPMediaItemPropertyAlbumTitle] = "♪ \(currentActiveLyricLine)"
        } else if !currentAlbum.isEmpty {
            info[MPMediaItemPropertyAlbumTitle] = currentAlbum
        } else {
            info[MPMediaItemPropertyAlbumTitle] = "ReFourX"
        }
        if let artwork = currentArtwork {
            info[MPMediaItemPropertyArtwork] = artwork
        }
        MPNowPlayingInfoCenter.default().nowPlayingInfo = info
    }

    @objc func updateLockscreenLyric(_ call: CAPPluginCall) {
        let enabled = call.getBool("enabled") ?? true
        let activeRaw = (call.getString("activeLine") ?? "")
            .replacingOccurrences(of: "\n", with: " ")
            .replacingOccurrences(of: "\r", with: " ")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        let prevRaw = (call.getString("prevLine") ?? "")
            .replacingOccurrences(of: "\n", with: " ")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        let nextRaw = (call.getString("nextLine") ?? "")
            .replacingOccurrences(of: "\n", with: " ")
            .trimmingCharacters(in: .whitespacesAndNewlines)

        let effectiveActive = enabled ? String(activeRaw.prefix(140)) : ""
        let effectivePrev = enabled ? String(prevRaw.prefix(140)) : ""
        let effectiveNext = enabled ? String(nextRaw.prefix(140)) : ""
        let nextSignature = "\(enabled)|\(effectiveActive)|\(effectiveNext)"

        lockscreenLyricsEnabled = enabled
        currentActiveLyricLine = effectiveActive
        currentPrevLyricLine = effectivePrev
        currentNextLyricLine = effectiveNext

        if nextSignature == lastEmittedLockscreenLyric {
            call.resolve(["ok": true, "deduped": true])
            return
        }
        lastEmittedLockscreenLyric = nextSignature

        DispatchQueue.main.async {
            self.refreshNowPlayingInfo(isPlaying: self.currentIsPlaying)
            if let defaults = UserDefaults(suiteName: Self.widgetAppGroupSuite),
               let raw = defaults.string(forKey: Self.widgetStateKey),
               let data = raw.data(using: .utf8),
               var json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] {
                json["activeLyricLine"] = effectiveActive
                json["prevLyricLine"] = effectivePrev
                json["nextLyricLine"] = effectiveNext
                json["updatedAt"] = Int(Date().timeIntervalSince1970 * 1000)
                if let updatedData = try? JSONSerialization.data(withJSONObject: json),
                   let updatedStr = String(data: updatedData, encoding: .utf8) {
                    defaults.set(updatedStr, forKey: Self.widgetStateKey)
                    defaults.synchronize()
                    #if canImport(WidgetKit)
                    if #available(iOS 14.0, *) {
                        WidgetCenter.shared.reloadAllTimelines()
                    }
                    #endif
                }
            }
            call.resolve(["ok": true])
        }
    }

    @objc func updateNowPlaying(_ call: CAPPluginCall) {
        currentTitle = call.getString("title") ?? currentTitle
        currentArtist = call.getString("artist") ?? currentArtist
        currentAlbum = call.getString("album") ?? ""
        currentDurationSec = max(0, call.getDouble("durationSec") ?? currentDurationSec)
        currentElapsedSec = max(0, call.getDouble("positionSec") ?? currentElapsedSec)
        let isPlaying = call.getBool("isPlaying") ?? false
        if let rate = call.getFloat("rate"), rate > 0 {
            currentRate = rate
        }

        if let base64Thumb = call.getString("artworkThumbnailBase64"),
           !base64Thumb.isEmpty,
           let imgData = Data(base64Encoded: base64Thumb),
           let image = UIImage(data: imgData) {
            currentArtwork = MPMediaItemArtwork(boundsSize: image.size) { _ in image }
        }

        DispatchQueue.main.async { [weak self] in
            self?.refreshNowPlayingInfo(isPlaying: isPlaying)
        }
        call.resolve(["ok": true])
    }

    @objc func setEq(_ call: CAPPluginCall) {
        let enabled = call.getBool("enabled") ?? true
        let rawGains = call.getArray("gains", Double.self) ?? Array(repeating: 0.0, count: 10)
        let expanded = KlyxBoostMapper.expandTo10Bands(rawGains)
        for index in 0..<min(eqNode.bands.count, expanded.count) {
            eqNode.bands[index].gain = enabled ? expanded[index] : 0.0
            eqNode.bands[index].bypass = !enabled
        }
        call.resolve(["ok": true, "enabled": enabled, "bands": eqNode.bands.count])
    }

    @objc func setBoostPercent(_ call: CAPPluginCall) {
        let requested = call.getInt("percent") ?? 100
        let clamped = KlyxBoostMapper.clampPercent(requested)
        let db = KlyxBoostMapper.percentToDecibels(clamped)
        currentBoostPercent = clamped
        eqNode.globalGain = db
        limiterNode.threshold = KlyxBoostMapper.softLimiterThresholdDb(forBoostPercent: clamped)
        limiterNode.headRoom = KlyxBoostMapper.softLimiterHeadRoomDb(forBoostPercent: clamped)
        call.resolve([
            "supported": true,
            "percent": clamped,
            "gainDb": db,
            "limiterThresholdDb": limiterNode.threshold
        ])
    }

    @objc func setAudioSessionActive(_ call: CAPPluginCall) {
        let active = call.getBool("active") ?? true
        do {
            try AVAudioSession.sharedInstance().setActive(active)
            if active && !audioEngine.isRunning {
                try audioEngine.start()
            }
            call.resolve(["ok": true, "active": active])
        } catch {
            call.reject("Gagal mengaktifkan sesi audio iOS: \(error.localizedDescription)")
        }
    }

    @objc func getState(_ call: CAPPluginCall) {
        call.resolve([
            "engine": "av-audio-engine-10band-limiter",
            "isRunning": audioEngine.isRunning,
            "eqBands": eqNode.bands.count,
            "boostPercent": currentBoostPercent,
            "limiterThresholdDb": limiterNode.threshold,
            "rate": currentRate,
            "positionSec": currentElapsedSec,
            "durationSec": currentDurationSec
        ])
    }

    @objc func getAudioRoute(_ call: CAPPluginCall) {
        call.resolve(buildAudioRoutePayload())
    }

    /// Presents the native iOS `AVRoutePickerView` sheet for AirPlay & Bluetooth audio output selection.
    @objc func presentAirPlayPicker(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard let rootView = self?.bridge?.viewController?.view else {
                call.resolve(["presented": false])
                return
            }
            let routePicker = AVRoutePickerView(frame: CGRect(x: -100, y: -100, width: 44, height: 44))
            routePicker.prioritizesVideoDevices = false
            rootView.addSubview(routePicker)
            var triggered = false
            for subview in routePicker.subviews {
                if let button = subview as? UIButton {
                    button.sendActions(for: .touchUpInside)
                    triggered = true
                    break
                }
            }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) {
                routePicker.removeFromSuperview()
            }
            call.resolve(["presented": triggered])
        }
    }

    private static func sharedWidgetDefaults() -> UserDefaults {
        return UserDefaults(suiteName: widgetAppGroupSuite) ?? UserDefaults.standard
    }

    /// Event-driven sync of ReFourX playback, active lyric line, aura color, and 128px cover thumbnail
    /// into App Groups shared UserDefaults, followed by WidgetKit timeline reload.
    @objc func updateWidgetState(_ call: CAPPluginCall) {
        let thumbRaw = call.getString("artworkThumbnailBase64") ?? ""
        let safeThumb = thumbRaw.count <= 96_000 ? thumbRaw : ""

        let payload: [String: Any] = [
            "trackId": call.getString("trackId") ?? "",
            "title": call.getString("title") ?? "ReFourX Music",
            "artist": call.getString("artist") ?? "Siap diputar",
            "artworkUrl": call.getString("artworkUrl") ?? "",
            "artworkThumbnailBase64": safeThumb,
            "isPlaying": call.getBool("isPlaying") ?? false,
            "isLiked": call.getBool("isLiked") ?? false,
            "activeLyricLine": call.getString("activeLyricLine") ?? "",
            "prevLyricLine": call.getString("prevLyricLine") ?? "",
            "nextLyricLine": call.getString("nextLyricLine") ?? "",
            "accentHex": call.getString("accentHex") ?? "#C4F135",
            "auraRgb": call.getString("auraRgb") ?? "196, 241, 53",
            "voiceListening": call.getBool("voiceListening") ?? false,
            "updatedAt": Int64(Date().timeIntervalSince1970 * 1000)
        ]

        if let data = try? JSONSerialization.data(withJSONObject: payload, options: []),
           let jsonStr = String(data: data, encoding: .utf8) {
            let defaults = KlyxAudioEnginePlugin.sharedWidgetDefaults()
            defaults.set(jsonStr, forKey: KlyxAudioEnginePlugin.widgetStateKey)
        }

        #if canImport(WidgetKit)
        if #available(iOS 14.0, *) {
            WidgetCenter.shared.reloadAllTimelines()
        }
        #endif

        call.resolve(["ok": true])
    }

    @objc func consumePendingWidgetAction(_ call: CAPPluginCall) {
        let defaults = KlyxAudioEnginePlugin.sharedWidgetDefaults()
        guard let raw = defaults.string(forKey: KlyxAudioEnginePlugin.pendingWidgetActionKey),
              !raw.isEmpty else {
            call.resolve([:])
            return
        }
        defaults.removeObject(forKey: KlyxAudioEnginePlugin.pendingWidgetActionKey)
        if let data = raw.data(using: .utf8),
           let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
            call.resolve(json)
        } else {
            call.resolve([:])
        }
    }

    /// Handles incoming `refourx://widget?action=...&mood=...` URLs from iOS WidgetKit taps.
    @objc public static func handleWidgetDeepLink(_ url: URL) -> Bool {
        guard let scheme = url.scheme?.lowercased(),
              (scheme == "refourx" || scheme == "klyx" || scheme == "takt"),
              url.host?.lowercased() == "widget",
              let comps = URLComponents(url: url, resolvingAgainstBaseURL: false) else {
            return false
        }
        let action = (comps.queryItems?.first(where: { $0.name == "action" })?.value ?? "").uppercased()
        let allowed: Set<String> = [
            "ACTION_PREV", "ACTION_PLAY_PAUSE", "ACTION_NEXT",
            "ACTION_LIKE", "ACTION_SUMMON_X", "ACTION_PLAY_MOOD",
            "ACTION_SEARCH", "ACTION_OFFLINE"
        ]
        guard allowed.contains(action) else { return false }
        let moodId = comps.queryItems?.first(where: { $0.name == "mood" })?.value ?? ""

        var payload: [String: Any] = [
            "action": action,
            "source": "ios_widget",
            "timestamp": Int64(Date().timeIntervalSince1970 * 1000)
        ]
        if !moodId.isEmpty {
            payload["moodId"] = moodId
        }
        if let data = try? JSONSerialization.data(withJSONObject: payload, options: []),
           let jsonStr = String(data: data, encoding: .utf8) {
            sharedWidgetDefaults().set(jsonStr, forKey: pendingWidgetActionKey)
        }
        activeInstance?.notifyListeners("widgetAction", data: payload)
        return true
    }
}
