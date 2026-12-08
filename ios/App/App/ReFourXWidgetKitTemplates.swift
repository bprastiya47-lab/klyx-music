import Foundation
#if canImport(WidgetKit) && canImport(SwiftUI)
import WidgetKit
import SwiftUI

/// Shared snapshot model decoded from App Group `group.id.my.ohternyatapedia.takt.widgets`.
/// Updated strictly on playback/lyric events via `KlyxAudioEnginePlugin.updateWidgetState`.
public struct ReFourXWidgetSnapshot: Codable {
    public let trackId: String
    public let title: String
    public let artist: String
    public let artworkThumbnailBase64: String
    public let isPlaying: Bool
    public let isLiked: Bool
    public let activeLyricLine: String
    public let prevLyricLine: String
    public let nextLyricLine: String
    public let accentHex: String
    public let voiceListening: Bool

    public static let placeholder = ReFourXWidgetSnapshot(
        trackId: "",
        title: "ReFourX Music",
        artist: "Siap diputar",
        artworkThumbnailBase64: "",
        isPlaying: false,
        isLiked: false,
        activeLyricLine: "Lirik sinkron tampil otomatis",
        prevLyricLine: "",
        nextLyricLine: "",
        accentHex: "#C4F135",
        voiceListening: false
    )

    public static func loadFromAppGroup() -> ReFourXWidgetSnapshot {
        let suite = UserDefaults(suiteName: "group.id.my.ohternyatapedia.takt.widgets") ?? UserDefaults.standard
        guard let raw = suite.string(forKey: "refourx_widget_state_v1"),
              let data = raw.data(using: .utf8),
              let decoded = try? JSONDecoder().decode(ReFourXWidgetSnapshot.self, from: data) else {
            return .placeholder
        }
        return decoded
    }
}

@available(iOS 14.0, *)
public struct ReFourXWidgetEntry: TimelineEntry {
    public let date: Date
    public let snapshot: ReFourXWidgetSnapshot
}

@available(iOS 14.0, *)
public struct ReFourXTimelineProvider: TimelineProvider {
    public init() {}

    public func placeholder(in context: Context) -> ReFourXWidgetEntry {
        ReFourXWidgetEntry(date: Date(), snapshot: .placeholder)
    }

    public func getSnapshot(in context: Context, completion: @escaping (ReFourXWidgetEntry) -> Void) {
        completion(ReFourXWidgetEntry(date: Date(), snapshot: ReFourXWidgetSnapshot.loadFromAppGroup()))
    }

    public func getTimeline(in context: Context, completion: @escaping (Timeline<ReFourXWidgetEntry>) -> Void) {
        // Strictly event-driven (.never policy): refreshed via WidgetCenter.shared.reloadAllTimelines()
        let entry = ReFourXWidgetEntry(date: Date(), snapshot: ReFourXWidgetSnapshot.loadFromAppGroup())
        completion(Timeline(entries: [entry], policy: .never))
    }
}

@available(iOS 14.0, *)
public struct ReFourXPlayerWidgetView: View {
    public let entry: ReFourXWidgetEntry

    public var body: some View {
        HStack(spacing: 10) {
            VStack(alignment: .leading, spacing: 3) {
                Text(entry.snapshot.title)
                    .font(.system(size: 14, weight: .bold))
                    .foregroundColor(.white)
                    .lineLimit(1)
                Text(entry.snapshot.voiceListening ? "Asisten X mendengarkan..." : entry.snapshot.artist)
                    .font(.system(size: 12))
                    .foregroundColor(Color.white.opacity(0.68))
                    .lineLimit(1)
            }
            Spacer()
            Link(destination: URL(string: "refourx://widget?action=ACTION_PLAY_PAUSE")!) {
                Image(systemName: entry.snapshot.isPlaying ? "pause.fill" : "play.fill")
                    .foregroundColor(.white)
                    .frame(width: 34, height: 34)
                    .background(Color.white.opacity(0.12))
                    .cornerRadius(10)
            }
            Link(destination: URL(string: "refourx://widget?action=ACTION_SUMMON_X")!) {
                Image(systemName: "mic.fill")
                    .foregroundColor(Color(red: 11/255, green: 15/255, blue: 12/255))
                    .frame(width: 38, height: 38)
                    .background(Color(red: 196/255, green: 241/255, blue: 53/255))
                    .cornerRadius(12)
            }
        }
        .padding(12)
        .background(Color(red: 11/255, green: 15/255, blue: 12/255))
    }
}
#endif
