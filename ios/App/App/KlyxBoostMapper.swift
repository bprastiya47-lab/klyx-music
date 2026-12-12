import Foundation

/// Pure Swift helper mirroring `native/android/TaktBoostMapper.java` for KLYX / ReFourX iOS
/// Volume Booster, 10-band EQ mapping, AVAudioUnitDynamicsProcessor soft-limiter tuning,
/// and Capacitor own-origin validation.
public enum KlyxBoostMapper {
    public static let minPercent: Int = 100
    public static let maxPercent: Int = 400
    public static let maxGainDecibels: Float = 12.0 // +12 dB ceiling (~400%)
    public static let minEqGainDb: Float = -12.0
    public static let maxEqGainDb: Float = 12.0

    /// Standard 10-band graphic EQ center frequencies (Hz) matching Web DSP Pro & Android 10-band interpolation.
    public static let eq10BandFrequencies: [Float] = [
        32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000
    ]

    public static func clampPercent(_ percent: Int) -> Int {
        return max(minPercent, min(maxPercent, percent))
    }

    public static func percentToDecibels(_ percent: Int) -> Float {
        let clamped = clampPercent(percent)
        if clamped <= minPercent {
            return 0.0
        }
        let db = Float(20.0 * log10(Double(clamped) / 100.0))
        return min(maxGainDecibels, max(0.0, db))
    }

    public static func percentToLinearGain(_ percent: Int) -> Float {
        let db = percentToDecibels(percent)
        return pow(10.0, db / 20.0)
    }

    public static func clampEqGain(_ gainDb: Double) -> Float {
        guard gainDb.isFinite else { return 0.0 }
        return max(minEqGainDb, min(maxEqGainDb, Float(gainDb)))
    }

    /// Normalizes either 5-band or 10-band EQ input arrays into 10 clamped dB values.
    public static func expandTo10Bands(_ rawGains: [Double]) -> [Float] {
        if rawGains.count >= 10 {
            return (0..<10).map { clampEqGain(rawGains[$0]) }
        }
        if rawGains.count == 5 {
            let g = rawGains.map { clampEqGain($0) }
            return [
                g[0], g[0],
                g[1], (g[1] + g[2]) * 0.5,
                g[2], g[2],
                (g[2] + g[3]) * 0.5, g[3],
                (g[3] + g[4]) * 0.5, g[4]
            ]
        }
        return Array(repeating: 0.0, count: 10)
    }

    /// Computes a safe soft-limiter threshold (dBFS) for `AVAudioUnitDynamicsProcessor`
    /// so boosting up to +12 dB prevents harsh digital clipping.
    public static func softLimiterThresholdDb(forBoostPercent percent: Int) -> Float {
        let clamped = clampPercent(percent)
        if clamped <= 100 { return -1.0 }
        if clamped <= 200 { return -2.5 }
        if clamped <= 300 { return -4.0 }
        return -6.0
    }

    /// Computes soft-knee headroom (dB) for `AVAudioUnitDynamicsProcessor`.
    public static func softLimiterHeadRoomDb(forBoostPercent percent: Int) -> Float {
        let clamped = clampPercent(percent)
        return clamped > 150 ? 3.5 : 5.0
    }

    /// Exact Capacitor own-origin validation for iOS WKWebView media permissions.
    public static func isAllowedCapacitorOrigin(_ origin: String?) -> Bool {
        guard var normalized = origin?.trimmingCharacters(in: .whitespacesAndNewlines),
              !normalized.isEmpty else {
            return false
        }
        while normalized.hasSuffix("/") {
            normalized.removeLast()
        }
        let lower = normalized.lowercased()
        return lower == "capacitor://localhost"
            || lower == "https://localhost"
            || lower == "http://localhost"
    }
}
