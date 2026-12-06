import Foundation
import AVFoundation
import MediaPlayer
import Capacitor

/// Native iOS Capacitor audio bridge mirroring `native/android/TaktPlaybackService.java`
/// and `TaktPlayerPlugin.java`.
///
/// Uses:
/// - `AVAudioSession` (`.playback`) for background audio stability and interruption recovery
/// - `AVAudioEngine` + `AVAudioUnitEQ` (5/10-band EQ + global Volume Booster gain up to +12 dB)
/// - `MPNowPlayingInfoCenter` + `MPRemoteCommandCenter` for Lock Screen & Control Center parity
@objc(KlyxAudioEnginePlugin)
public class KlyxAudioEnginePlugin: CAPPlugin {
    private let audioEngine = AVAudioEngine()
    private let playerNode = AVAudioPlayerNode()
    private let eqNode = AVAudioUnitEQ(numberOfBands: 5)
    private let eqFrequencies: [Float] = [60, 230, 910, 3600, 14000]

    private var currentAudioFile: AVAudioFile?
    private var currentRate: Float = 1.0
    private var currentBoostPercent: Int = 100
    private var currentTitle: String = ""
    private var currentArtist: String = ""
    private var currentAlbum: String = ""
    private var currentDurationSec: Double = 0
    private var currentElapsedSec: Double = 0
    private var isEngineConfigured: Bool = false

    public override func load() {
        super.load()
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

        audioEngine.attach(playerNode)
        audioEngine.attach(eqNode)
        audioEngine.connect(playerNode, to: eqNode, format: nil)
        audioEngine.connect(eqNode, to: audioEngine.mainMixerNode, format: nil)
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
    }

    private func refreshNowPlayingInfo(isPlaying: Bool) {
        var info: [String: Any] = [
            MPMediaItemPropertyTitle: currentTitle,
            MPMediaItemPropertyArtist: currentArtist,
            MPMediaItemPropertyPlaybackDuration: currentDurationSec,
            MPNowPlayingInfoPropertyElapsedPlaybackTime: currentElapsedSec,
            MPNowPlayingInfoPropertyPlaybackRate: isPlaying ? currentRate : 0.0
        ]
        if !currentAlbum.isEmpty {
            info[MPMediaItemPropertyAlbumTitle] = currentAlbum
        }
        MPNowPlayingInfoCenter.default().nowPlayingInfo = info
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
        DispatchQueue.main.async { [weak self] in
            self?.refreshNowPlayingInfo(isPlaying: isPlaying)
        }
        call.resolve(["ok": true])
    }

    @objc func setEq(_ call: CAPPluginCall) {
        let enabled = call.getBool("enabled") ?? true
        let rawGains = call.getArray("gains", Double.self) ?? [0, 0, 0, 0, 0]
        for index in 0..<min(eqNode.bands.count, rawGains.count) {
            let clamped = max(-12.0, min(12.0, rawGains[index]))
            eqNode.bands[index].gain = enabled ? Float(clamped) : 0.0
            eqNode.bands[index].bypass = !enabled
        }
        call.resolve(["ok": true, "enabled": enabled])
    }

    @objc func setBoostPercent(_ call: CAPPluginCall) {
        let requested = call.getInt("percent") ?? 100
        let clamped = KlyxBoostMapper.clampPercent(requested)
        let db = KlyxBoostMapper.percentToDecibels(clamped)
        currentBoostPercent = clamped
        eqNode.globalGain = db
        call.resolve([
            "supported": true,
            "percent": clamped,
            "gainDb": db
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
            "engine": "av-audio-engine",
            "isRunning": audioEngine.isRunning,
            "boostPercent": currentBoostPercent,
            "rate": currentRate,
            "positionSec": currentElapsedSec,
            "durationSec": currentDurationSec
        ])
    }
}
