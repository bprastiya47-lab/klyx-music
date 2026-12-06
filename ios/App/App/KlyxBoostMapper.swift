import Foundation

/// Pure Swift helper mirroring `native/android/TaktBoostMapper.java` for KLYX iOS Volume Booster
/// and Capacitor own-origin validation.
public enum KlyxBoostMapper {
    public static let minPercent: Int = 100
    public static let maxPercent: Int = 400
    public static let maxGainDecibels: Float = 12.0 // +12 dB ceiling (~400%)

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
