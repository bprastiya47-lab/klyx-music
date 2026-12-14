import Foundation
#if canImport(WidgetKit) && canImport(SwiftUI)
import WidgetKit
import SwiftUI
#if canImport(ActivityKit)
import ActivityKit
#endif

/// Shared snapshot model decoded from App Group `group.id.my.ohternyatapedia.takt.widgets`.
/// Updated strictly on playback/lyric events via `KlyxAudioEnginePlugin.updateWidgetState`.
public struct ReFourXWidgetSnapshot: Codable, Hashable {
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
private extension Color {
    static let rfxBg = Color(red: 11/255, green: 15/255, blue: 12/255)
    static let rfxLime = Color(red: 196/255, green: 241/255, blue: 53/255)
}

@available(iOS 14.0, *)
public struct ReFourXPlayerWidgetView: View {
    @Environment(\.widgetFamily) private var family
    public let entry: ReFourXWidgetEntry

    public init(entry: ReFourXWidgetEntry) {
        self.entry = entry
    }

    public var body: some View {
        switch family {
        case .systemSmall:
            smallHomeBody
        default:
            mediumHomeBody
        }
    }

    private var smallHomeBody: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Circle()
                    .fill(entry.snapshot.isPlaying ? Color.rfxLime : Color.white.opacity(0.35))
                    .frame(width: 8, height: 8)
                Text("ReFourX")
                    .font(.system(size: 11, weight: .bold))
                    .foregroundColor(.white.opacity(0.7))
                Spacer()
                Link(destination: URL(string: "refourx://widget?action=ACTION_SUMMON_X")!) {
                    Image(systemName: "mic.fill")
                        .font(.system(size: 12, weight: .bold))
                        .foregroundColor(.rfxBg)
                        .frame(width: 26, height: 26)
                        .background(Color.rfxLime)
                        .cornerRadius(8)
                }
            }
            Spacer()
            Text(entry.snapshot.title)
                .font(.system(size: 14, weight: .bold))
                .foregroundColor(.white)
                .lineLimit(2)
            Text(entry.snapshot.artist)
                .font(.system(size: 11))
                .foregroundColor(.white.opacity(0.65))
                .lineLimit(1)
            HStack(spacing: 8) {
                Link(destination: URL(string: "refourx://widget?action=ACTION_PLAY_PAUSE")!) {
                    Image(systemName: entry.snapshot.isPlaying ? "pause.fill" : "play.fill")
                        .foregroundColor(.white)
                        .frame(maxWidth: .infinity, minHeight: 28)
                        .background(Color.white.opacity(0.12))
                        .cornerRadius(8)
                }
                Link(destination: URL(string: "refourx://widget?action=ACTION_NEXT")!) {
                    Image(systemName: "forward.fill")
                        .foregroundColor(.white)
                        .frame(width: 32, height: 28)
                        .background(Color.white.opacity(0.12))
                        .cornerRadius(8)
                }
            }
        }
        .padding(12)
        .background(Color.rfxBg)
    }

    private var mediumHomeBody: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 10) {
                VStack(alignment: .leading, spacing: 3) {
                    Text(entry.snapshot.title)
                        .font(.system(size: 14, weight: .bold))
                        .foregroundColor(.white)
                        .lineLimit(1)
                    Text(entry.snapshot.voiceListening ? "Asisten Leo mendengarkan..." : entry.snapshot.artist)
                        .font(.system(size: 12))
                        .foregroundColor(Color.white.opacity(0.68))
                        .lineLimit(1)
                }
                Spacer()
                Link(destination: URL(string: "refourx://widget?action=ACTION_PREV")!) {
                    Image(systemName: "backward.fill")
                        .foregroundColor(.white.opacity(0.85))
                        .frame(width: 30, height: 34)
                }
                Link(destination: URL(string: "refourx://widget?action=ACTION_PLAY_PAUSE")!) {
                    Image(systemName: entry.snapshot.isPlaying ? "pause.fill" : "play.fill")
                        .foregroundColor(.white)
                        .frame(width: 34, height: 34)
                        .background(Color.white.opacity(0.12))
                        .cornerRadius(10)
                }
                Link(destination: URL(string: "refourx://widget?action=ACTION_NEXT")!) {
                    Image(systemName: "forward.fill")
                        .foregroundColor(.white.opacity(0.85))
                        .frame(width: 30, height: 34)
                }
                Link(destination: URL(string: "refourx://widget?action=ACTION_SUMMON_X")!) {
                    Image(systemName: "mic.fill")
                        .foregroundColor(.rfxBg)
                        .frame(width: 36, height: 36)
                        .background(Color.rfxLime)
                        .cornerRadius(11)
                }
            }
            if !entry.snapshot.activeLyricLine.isEmpty {
                Text(entry.snapshot.activeLyricLine)
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundColor(.rfxLime)
                    .lineLimit(1)
            }
        }
        .padding(12)
        .background(Color.rfxBg)
    }
}

/// Home Screen Widget supporting `.systemSmall` and `.systemMedium`.
@available(iOS 14.0, *)
public struct ReFourXHomeWidget: Widget {
    public let kind: String = "ReFourXHomeWidget"

    public init() {}

    public var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: ReFourXTimelineProvider()) { entry in
            ReFourXPlayerWidgetView(entry: entry)
        }
        .configurationDisplayName("ReFourX Music")
        .description("Kontrol pemutar ReFourX, lirik aktif, dan pintasan Mic Leo.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

/// Lock Screen Accessory Widget (iOS 16+) supporting rectangular, circular, and inline slots.
@available(iOS 16.0, *)
public struct ReFourXLockScreenWidgetView: View {
    @Environment(\.widgetFamily) private var family
    public let entry: ReFourXWidgetEntry

    public init(entry: ReFourXWidgetEntry) {
        self.entry = entry
    }

    public var body: some View {
        switch family {
        case .accessoryCircular:
            ZStack {
                AccessoryWidgetBackground()
                Image(systemName: entry.snapshot.isPlaying ? "waveform" : "play.fill")
                    .font(.system(size: 18, weight: .bold))
            }
        case .accessoryInline:
            Label(
                entry.snapshot.activeLyricLine.isEmpty
                    ? entry.snapshot.title
                    : "♪ \(entry.snapshot.activeLyricLine)",
                systemImage: entry.snapshot.isPlaying ? "music.note" : "pause.fill"
            )
        default:
            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 4) {
                    Image(systemName: entry.snapshot.isPlaying ? "waveform" : "music.note")
                        .font(.system(size: 11, weight: .bold))
                    Text(entry.snapshot.title)
                        .font(.system(size: 13, weight: .bold))
                        .lineLimit(1)
                }
                Text(
                    entry.snapshot.activeLyricLine.isEmpty
                        ? entry.snapshot.artist
                        : "♪ \(entry.snapshot.activeLyricLine)"
                )
                    .font(.system(size: 11, weight: entry.snapshot.activeLyricLine.isEmpty ? .regular : .medium))
                    .foregroundColor(.secondary)
                    .lineLimit(1)
            }
        }
    }
}

@available(iOS 16.0, *)
public struct ReFourXLockScreenWidget: Widget {
    public let kind: String = "ReFourXLockScreenWidget"

    public init() {}

    public var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: ReFourXTimelineProvider()) { entry in
            ReFourXLockScreenWidgetView(entry: entry)
        }
        .configurationDisplayName("ReFourX Layar Kunci")
        .description("Pantau lagu & lirik sinkron yang sedang diputar langsung di Layar Kunci iPhone.")
        .supportedFamilies([.accessoryRectangular, .accessoryCircular, .accessoryInline])
    }
}

// MARK: - Dynamic Island Live Activity (iOS 16.1+)
#if canImport(ActivityKit)
@available(iOS 16.1, *)
public struct ReFourXLiveActivityAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        public var title: String
        public var artist: String
        public var isPlaying: Bool
        public var activeLyricLine: String
        public var nextLyricLine: String
        public var progress: Double

        public init(
            title: String,
            artist: String,
            isPlaying: Bool,
            activeLyricLine: String,
            nextLyricLine: String = "",
            progress: Double
        ) {
            self.title = title
            self.artist = artist
            self.isPlaying = isPlaying
            self.activeLyricLine = activeLyricLine
            self.nextLyricLine = nextLyricLine
            self.progress = progress
        }
    }

    public var trackId: String
    public var accentHex: String

    public init(trackId: String, accentHex: String = "#C4F135") {
        self.trackId = trackId
        self.accentHex = accentHex
    }
}

@available(iOS 16.1, *)
public struct ReFourXLiveActivityWidget: Widget {
    public init() {}

    public var body: some WidgetConfiguration {
        ActivityConfiguration(for: ReFourXLiveActivityAttributes.self) { context in
            // Lock Screen / Banner Live Activity with synced lyrics
            HStack(spacing: 12) {
                Image(systemName: context.state.isPlaying ? "waveform.circle.fill" : "play.circle.fill")
                    .font(.system(size: 28))
                    .foregroundColor(.rfxLime)
                VStack(alignment: .leading, spacing: 2) {
                    Text(context.state.title)
                        .font(.system(size: 14, weight: .bold))
                        .foregroundColor(.white)
                        .lineLimit(1)
                    Text(
                        context.state.activeLyricLine.isEmpty
                            ? context.state.artist
                            : "♪ \(context.state.activeLyricLine)"
                    )
                        .font(.system(size: 12, weight: .semibold))
                        .foregroundColor(context.state.activeLyricLine.isEmpty ? .white.opacity(0.75) : .rfxLime)
                        .lineLimit(1)
                    if !context.state.nextLyricLine.isEmpty {
                        Text(context.state.nextLyricLine)
                            .font(.system(size: 10.5))
                            .foregroundColor(.white.opacity(0.48))
                            .lineLimit(1)
                    }
                }
                Spacer()
                Link(destination: URL(string: "refourx://widget?action=ACTION_PLAY_PAUSE")!) {
                    Image(systemName: context.state.isPlaying ? "pause.fill" : "play.fill")
                        .foregroundColor(.rfxBg)
                        .frame(width: 32, height: 32)
                        .background(Color.rfxLime)
                        .cornerRadius(16)
                }
            }
            .padding(14)
            .activityBackgroundTint(Color.rfxBg)
            .activitySystemActionForegroundColor(.rfxLime)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Image(systemName: context.state.isPlaying ? "waveform" : "music.note")
                        .foregroundColor(.rfxLime)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    Link(destination: URL(string: "refourx://widget?action=ACTION_PLAY_PAUSE")!) {
                        Image(systemName: context.state.isPlaying ? "pause.fill" : "play.fill")
                            .foregroundColor(.rfxLime)
                    }
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(alignment: .leading, spacing: 3) {
                        Text(context.state.title)
                            .font(.system(size: 13, weight: .bold))
                            .foregroundColor(.white)
                            .lineLimit(1)
                        Text(
                            context.state.activeLyricLine.isEmpty
                                ? context.state.artist
                                : "♪ \(context.state.activeLyricLine)"
                        )
                            .font(.system(size: 11.5, weight: .semibold))
                            .foregroundColor(.rfxLime)
                            .lineLimit(1)
                        if !context.state.nextLyricLine.isEmpty {
                            Text(context.state.nextLyricLine)
                                .font(.system(size: 10))
                                .foregroundColor(.white.opacity(0.5))
                                .lineLimit(1)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
            } compactLeading: {
                Image(systemName: context.state.isPlaying ? "waveform" : "music.note")
                    .foregroundColor(.rfxLime)
            } compactTrailing: {
                Text(context.state.title)
                    .font(.system(size: 11, weight: .semibold))
                    .lineLimit(1)
            } minimal: {
                Image(systemName: context.state.isPlaying ? "waveform" : "play.fill")
                    .foregroundColor(.rfxLime)
            }
        }
    }
}
#endif
#endif
