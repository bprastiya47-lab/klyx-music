import { lazy, Suspense, type ComponentProps, type ComponentType } from 'react';
import { BUILTIN_STUDIO_TRACKS } from '../audio/builtinCatalog';
import { BRAND } from '../brand/brand';
import type { AudioPlayerController } from '../hooks/useAudioPlayer';
import {
  EQ_PRESETS,
  type CustomPlaylist,
  type DataUsageStats,
  type DownloadState,
  type EqPresetId,
  type HomeShelf,
  type NavTab,
  type Track,
} from '../types/music';
import type { AppPreferences } from '../utils/appPreferences';
import type { UserAuthProfile } from '../services/auth/oauthManager';
import type { KlyxStoryItem } from '../services/social/storyStore';
import type { CommandAction } from './CommandPalette';
import { ErrorBoundary } from './ErrorBoundary';
import { XKilatLoader } from './XKilatLoader';

const MoodCompassModal = lazy(() =>
  import('./MoodCompassModal').then((m) => ({ default: m.MoodCompassModal }))
);
const TimeCapsuleModal = lazy(() =>
  import('./TimeCapsuleModal').then((m) => ({ default: m.TimeCapsuleModal }))
);
const SoundcheckModal = lazy(() =>
  import('./SoundcheckModal').then((m) => ({ default: m.SoundcheckModal }))
);
const WrappedStoryModal = lazy(() =>
  import('./WrappedStoryModal').then((m) => ({ default: m.WrappedStoryModal }))
);
const SongClipStoryComposerModal = lazy(() =>
  import('./SongClipStoryComposerModal').then((m) => ({
    default: m.SongClipStoryComposerModal,
  }))
);
const StoryViewerModal = lazy(() =>
  import('./StoryViewerModal').then((m) => ({ default: m.StoryViewerModal }))
);
const BirthdayCelebrationModal = lazy(() =>
  import('./BirthdayCelebrationModal').then((m) => ({
    default: m.BirthdayCelebrationModal,
  }))
);
const CommandPalette = lazy(() =>
  import('./CommandPalette').then((m) => ({ default: m.CommandPalette }))
);
const DrivingModeModal = lazy(() =>
  import('./DrivingModeModal').then((m) => ({ default: m.DrivingModeModal }))
);
const EqualizerModal = lazy(() =>
  import('./EqualizerModal').then((m) => ({ default: m.EqualizerModal }))
);
const SettingsModal = lazy(() =>
  import('./SettingsModal').then((m) => ({ default: m.SettingsModal }))
);
const ProfileModal = lazy(() =>
  import('./ProfileModal').then((m) => ({ default: m.ProfileModal }))
);
const KlyxListenModal = lazy(() =>
  import('./KlyxListenModal').then((m) => ({ default: m.KlyxListenModal }))
);
const KlyxStudioModal = lazy(() =>
  import('./KlyxStudioModal').then((m) => ({ default: m.KlyxStudioModal }))
);
const VolumeBoosterModal = lazy(() =>
  import('./VolumeBoosterModal').then((m) => ({ default: m.VolumeBoosterModal }))
);
const KlyxCamModal = lazy(() =>
  import('./KlyxCamModal').then((m) => ({ default: m.KlyxCamModal }))
);

function ModalSuspenseFallback({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-label={label}
      className="fixed inset-0 z-[95] flex items-center justify-center bg-[#060606]/65 backdrop-blur-sm"
    >
      <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-[#0A0A0A]/90 px-4 py-3 shadow-2xl">
        <XKilatLoader variant="mini" size={18} />
        <span className="text-xs font-medium text-white/85">{label}</span>
      </div>
    </div>
  );
}

export interface AppModalRegistryProps {
  player: AudioPlayerController;
  preferences: AppPreferences;
  onUpdatePreferences: (patch: Partial<AppPreferences>) => void;
  StudioModalLazy?: ComponentType<ComponentProps<typeof KlyxStudioModal>>;
  CamModalLazy?: ComponentType<ComponentProps<typeof KlyxCamModal>>;
  WrappedModalLazy?: ComponentType<ComponentProps<typeof WrappedStoryModal>>;
  userProfile: UserAuthProfile | null;
  onUserProfileChange: (profile: UserAuthProfile | null) => void;
  isGuestMode: boolean;
  onOpenFrontDoor: () => void;
  onSignOutComplete: () => void;
  extraDataSaver: boolean;
  onToggleExtraDataSaver: () => void;
  dataStats: DataUsageStats;
  offlineIds: Set<string>;
  likedIds: Set<string>;
  downloads: Record<string, DownloadState>;
  offlineUsedBytes: number;
  totalSessionBytes: number;
  cacheClearedMsg: string | null;
  playlists: CustomPlaylist[];
  recentlyPlayed: Track[];
  shelves: HomeShelf[];
  klyxStories: KlyxStoryItem[];
  onRefreshStories: () => void;
  onReactStory: (storyId: string, emoji: string) => void;
  onReplyStory: (storyId: string, sender: string, text: string) => void;
  storyComposerState: { open: boolean; track: Track | null; wrappedBadge?: string | null };
  onSetStoryComposerState: (s: { open: boolean; track: Track | null; wrappedBadge?: string | null }) => void;
  storyViewerState: { open: boolean; index: number };
  onSetStoryViewerState: (s: { open: boolean; index: number }) => void;
  listenOpen: boolean;
  onCloseListen: () => void;
  eqOpen: boolean;
  onCloseEq: () => void;
  wrappedStoryOpen: boolean;
  onCloseWrappedStory: () => void;
  birthdayOpen: boolean;
  onCloseBirthday: () => void;
  moodCompassOpen: boolean;
  onCloseMoodCompass: () => void;
  timeCapsuleOpen: boolean;
  onCloseTimeCapsule: () => void;
  soundcheckOpen: boolean;
  onCloseSoundcheck: () => void;
  commandPaletteOpen: boolean;
  onCloseCommandPalette: () => void;
  commandActions: CommandAction[];
  drivingOpen: boolean;
  onCloseDriving: () => void;
  studioOpen: boolean;
  studioCustomLyrics: string[] | null;
  onCloseStudio: () => void;
  boosterOpen: boolean;
  onCloseBooster: () => void;
  highBoostConfirmed: boolean;
  onConfirmHighBoost: () => void;
  camOpen: boolean;
  onOpenCam: () => void;
  onCloseCam: () => void;
  profileOpen: boolean;
  onCloseProfile: () => void;
  settingsOpen: boolean;
  settingsFocusSection: 'diagnostics' | null;
  onCloseSettings: () => void;
  onOpenEq: () => void;
  onOpenBooster: () => void;
  onOpenProfile: () => void;
  onOpenSettings: () => void;
  onOpenWrappedStory: () => void;
  onOpenTimeCapsule: () => void;
  onSimulateBirthday: () => void;
  onDownloadTrack: (track: Track) => void;
  onClearApiCache: () => void;
  onResetSessionData: () => void;
  onClearSearchHistory: () => void;
  onReplayIntro: () => void;
  onReplayOnboarding?: () => void;
  onOpenWhatsNew?: () => void;
  onOpenSourceStatus?: () => void;
  onSetPendingDmMomentText: (text: string | null) => void;
  onSelectTab: (tab: NavTab) => void;
  onSearchCatalog: (query: string) => void;
  onShowToast: (msg: string) => void;
  onToggleLike: (track: Track) => void;
  voiceStatus: string;
  handsFreeVoice: boolean;
  voiceFeedbackText: string;
  voiceTranscript: string;
  voiceErrorText: string | null;
  onTriggerVoiceX: () => void;
  onToggleHandsFreeX: () => void;
  onToggleUltraBatterySaver: (enabled: boolean) => void;
}

/**
 * Centralized lazy-loaded modal registry with isolated ErrorBoundaries around heavy
 * studio, camera, equalizer, and settings panels so an isolated UI error never interrupts audio.
 */
export function AppModalRegistry(props: AppModalRegistryProps) {
  const {
    player,
    preferences,
    onUpdatePreferences,
    StudioModalLazy,
    CamModalLazy,
    WrappedModalLazy,
    userProfile,
    onUserProfileChange,
    isGuestMode,
    onOpenFrontDoor,
    onSignOutComplete,
    extraDataSaver,
    onToggleExtraDataSaver,
    dataStats,
    offlineIds,
    likedIds,
    downloads,
    offlineUsedBytes,
    totalSessionBytes,
    cacheClearedMsg,
    playlists,
    recentlyPlayed,
    shelves,
    klyxStories,
    onRefreshStories,
    onReactStory,
    onReplyStory,
    storyComposerState,
    onSetStoryComposerState,
    storyViewerState,
    onSetStoryViewerState,
    listenOpen,
    onCloseListen,
    eqOpen,
    onCloseEq,
    wrappedStoryOpen,
    onCloseWrappedStory,
    birthdayOpen,
    onCloseBirthday,
    moodCompassOpen,
    onCloseMoodCompass,
    timeCapsuleOpen,
    onCloseTimeCapsule,
    soundcheckOpen,
    onCloseSoundcheck,
    commandPaletteOpen,
    onCloseCommandPalette,
    commandActions,
    drivingOpen,
    onCloseDriving,
    studioOpen,
    studioCustomLyrics,
    onCloseStudio,
    boosterOpen,
    onCloseBooster,
    highBoostConfirmed,
    onConfirmHighBoost,
    camOpen,
    onOpenCam,
    onCloseCam,
    profileOpen,
    onCloseProfile,
    settingsOpen,
    settingsFocusSection,
    onCloseSettings,
    onOpenEq,
    onOpenBooster,
    onOpenProfile,
    onOpenSettings,
    onOpenWrappedStory,
    onOpenTimeCapsule,
    onSimulateBirthday,
    onDownloadTrack,
    onClearApiCache,
    onResetSessionData,
    onClearSearchHistory,
    onReplayIntro,
    onReplayOnboarding,
    onOpenWhatsNew,
    onOpenSourceStatus,
    onSetPendingDmMomentText,
    onSelectTab,
    onSearchCatalog,
    onShowToast,
    onToggleLike,
    voiceStatus,
    handsFreeVoice,
    voiceFeedbackText,
    voiceTranscript,
    voiceErrorText,
    onTriggerVoiceX,
    onToggleHandsFreeX,
    onToggleUltraBatterySaver,
  } = props;

  return (
    <>
      {listenOpen && (
        <ErrorBoundary variant="modal" featureName="ReFourX Listen" onClose={onCloseListen}>
          <Suspense fallback={null}>
            <KlyxListenModal
              open={listenOpen}
              extraDataSaver={extraDataSaver}
              currentTrack={player.currentTrack}
              isPlaying={player.isPlaying}
              offlineIds={offlineIds}
              downloads={downloads}
              onClose={onCloseListen}
              onPlayTrack={player.playTrack}
              onTogglePlayPause={player.togglePlayPause}
              onDownloadTrack={onDownloadTrack}
              onPauseCurrentBeforeListen={() => {
                if (player.isPlaying) player.togglePlayPause();
              }}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {eqOpen && (
        <ErrorBoundary variant="modal" featureName="Equalizer Pro" onClose={onCloseEq}>
          <Suspense fallback={<ModalSuspenseFallback label="Memuat Equalizer..." />}>
            <EqualizerModal
              open={eqOpen}
              player={player}
              dataStats={dataStats}
              extraDataSaver={extraDataSaver}
              cacheClearedMsg={cacheClearedMsg}
              crossfadeSec={preferences.crossfadeSec}
              onChangeCrossfade={(sec) => onUpdatePreferences({ crossfadeSec: sec })}
              onClose={onCloseEq}
              onToggleExtraDataSaver={onToggleExtraDataSaver}
              onClearApiCache={onClearApiCache}
              onResetSessionData={onResetSessionData}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {wrappedStoryOpen && (() => {
        const ActiveWrappedModal = WrappedModalLazy ?? WrappedStoryModal;
        return (
        <ErrorBoundary variant="modal" featureName="ReFourX Wrapped" onClose={onCloseWrappedStory}>
          <Suspense fallback={<ModalSuspenseFallback label="Memuat ReFourX Wrapped..." />}>
            <ActiveWrappedModal
              open={wrappedStoryOpen}
              listenerName={userProfile?.name || preferences.listenerName || `Pendengar ${BRAND.name}`}
              userAvatarUrl={userProfile?.avatarUrl ?? null}
              recentTracks={recentlyPlayed}
              onClose={onCloseWrappedStory}
              onPlayTrack={(t) => {
                void player.playTrack(t);
              }}
              onOpenSongClipStory={(t, wrappedBadge) => {
                onCloseWrappedStory();
                onSetStoryComposerState({
                  open: true,
                  track: t || player.currentTrack || recentlyPlayed[0] || null,
                  wrappedBadge,
                });
              }}
              onShareToSocial={(payload) => {
                onSetPendingDmMomentText(`${payload.title}: ${payload.subtitle}`);
                onCloseWrappedStory();
                onSelectTab('social');
                onShowToast('Kartu ReFourX Wrapped siap dibagikan di ReFourX Sosial & DM!');
              }}
            />
          </Suspense>
        </ErrorBoundary>
        );
      })()}

      {storyComposerState.open && (
        <ErrorBoundary
          variant="modal"
          featureName="Song-Clip Story Composer"
          onClose={() => onSetStoryComposerState({ open: false, track: null, wrappedBadge: null })}
        >
          <Suspense fallback={null}>
            <SongClipStoryComposerModal
              open={storyComposerState.open}
              initialTrack={storyComposerState.track}
              initialWrappedBadge={storyComposerState.wrappedBadge ?? null}
              recentTracks={recentlyPlayed}
              authorName={userProfile?.name || preferences.listenerName || 'Pendengar ReFourX'}
              authorAvatarUrl={userProfile?.avatarUrl ?? null}
              isPlaying={player.isPlaying}
              onPreviewTrackClip={(track, startSec) => {
                if (player.currentTrack?.id === track.id) {
                  player.seekTo(startSec);
                  if (!player.isPlaying) player.togglePlayPause();
                } else {
                  void player.playTrack(track).then(() => {
                    window.setTimeout(() => player.seekTo(startSec), 450);
                  });
                }
              }}
              onTogglePlayPause={player.togglePlayPause}
              onStoryPosted={() => {
                onRefreshStories();
                onSetStoryComposerState({ open: false, track: null, wrappedBadge: null });
                onSelectTab('social');
                onShowToast('Story cuplikan lagu berhasil diposting ke ReFourX Sosial!');
              }}
              onClose={() => onSetStoryComposerState({ open: false, track: null, wrappedBadge: null })}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {storyViewerState.open && klyxStories.length > 0 && (
        <ErrorBoundary
          variant="modal"
          featureName="Story Viewer"
          onClose={() => onSetStoryViewerState({ open: false, index: 0 })}
        >
          <Suspense fallback={null}>
            <StoryViewerModal
              open={storyViewerState.open}
              stories={klyxStories}
              initialIndex={storyViewerState.index}
              viewerName={userProfile?.name || preferences.listenerName || 'Pendengar ReFourX'}
              onClose={() => onSetStoryViewerState({ open: false, index: 0 })}
              onPlayStoryClip={(track, startSec) => {
                if (player.currentTrack?.id === track.id) {
                  player.seekTo(startSec);
                  if (!player.isPlaying) player.togglePlayPause();
                } else {
                  void player.playTrack(track).then(() => {
                    window.setTimeout(() => player.seekTo(startSec), 450);
                  });
                }
              }}
              onPlayFullTrack={(track) => {
                onSetStoryViewerState({ open: false, index: 0 });
                void player.playTrack(track);
              }}
              onReact={onReactStory}
              onReply={onReplyStory}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {birthdayOpen && (
        <ErrorBoundary variant="modal" featureName="Perayaan Ulang Tahun" onClose={onCloseBirthday}>
          <Suspense fallback={null}>
            <BirthdayCelebrationModal
              open={birthdayOpen}
              listenerName={userProfile?.name || preferences.listenerName || `Pendengar ${BRAND.name}`}
              birthDate={preferences.birthDate}
              recentTracks={recentlyPlayed}
              onClose={onCloseBirthday}
              onPlayTrack={(t) => {
                void player.playTrack(t);
              }}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {moodCompassOpen && (
        <ErrorBoundary variant="modal" featureName="Mood Compass" onClose={onCloseMoodCompass}>
          <Suspense fallback={null}>
            <MoodCompassModal
              open={moodCompassOpen}
              catalog={[...recentlyPlayed, ...playlists.flatMap((pl) => pl.tracks)]}
              onClose={onCloseMoodCompass}
              onPlayQueue={(tracks, flowLabel) => {
                if (tracks.length > 0) {
                  void player.playTrack(tracks[0], tracks);
                  if (flowLabel) onShowToast(`${flowLabel} dimulai (${tracks.length} lagu).`);
                }
              }}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {timeCapsuleOpen && (
        <ErrorBoundary variant="modal" featureName="Time Capsule" onClose={onCloseTimeCapsule}>
          <Suspense fallback={null}>
            <TimeCapsuleModal
              open={timeCapsuleOpen}
              currentTrack={player.currentTrack}
              onClose={onCloseTimeCapsule}
              onPlayTrack={(t) => void player.playTrack(t)}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {soundcheckOpen && (
        <ErrorBoundary variant="modal" featureName="Soundcheck" onClose={onCloseSoundcheck}>
          <Suspense fallback={null}>
            <SoundcheckModal
              open={soundcheckOpen}
              safeListeningEnabled={preferences.safeListeningEnabled !== false}
              onToggleSafeListening={() =>
                onUpdatePreferences({
                  safeListeningEnabled: preferences.safeListeningEnabled === false,
                })
              }
              listeningMinutesToday={Math.round(
                recentlyPlayed.reduce((acc, t) => acc + (t.duration || 180), 0) / 60
              )}
              onClose={onCloseSoundcheck}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {commandPaletteOpen && (
        <ErrorBoundary variant="modal" featureName="Command Palette" onClose={onCloseCommandPalette}>
          <Suspense fallback={null}>
            <CommandPalette
              open={commandPaletteOpen}
              onClose={onCloseCommandPalette}
              actions={commandActions}
              searchableTracks={[
                ...recentlyPlayed,
                ...playlists.flatMap((pl) => pl.tracks),
                ...shelves.flatMap((s) => s.tracks),
              ]}
              searchablePlaylists={playlists.map((pl) => ({
                id: pl.id,
                name: pl.name,
                trackCount: pl.tracks.length,
              }))}
              eqPresets={EQ_PRESETS.map((preset) => ({
                id: preset.id,
                label: preset.name,
                subtitle: preset.description,
              }))}
              onPlayTrack={(t) => void player.playTrack(t)}
              onSelectPlaylist={(playlistId) => {
                const target = playlists.find((pl) => pl.id === playlistId);
                onSelectTab('playlists');
                if (target && target.tracks.length > 0) {
                  void player.playTrack(target.tracks[0], target.tracks);
                  onShowToast(`Memutar playlist "${target.name}"`);
                }
              }}
              onApplyEqPreset={(presetId) => {
                player.setEqEnabled(true);
                player.applyEqPreset(presetId as Exclude<EqPresetId, 'custom'>);
                const found = EQ_PRESETS.find((p) => p.id === presetId);
                onShowToast(`Preset EQ "${found?.name || presetId}" diaktifkan.`);
              }}
              onSearchCatalog={onSearchCatalog}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {drivingOpen && (
        <ErrorBoundary variant="modal" featureName="Mode Berkendara" onClose={onCloseDriving}>
          <Suspense fallback={null}>
            <DrivingModeModal
              open={drivingOpen}
              track={player.currentTrack}
              isPlaying={player.isPlaying}
              currentTime={player.currentTime}
              duration={player.duration}
              isLiked={Boolean(player.currentTrack && likedIds.has(player.currentTrack.id))}
              onClose={onCloseDriving}
              onTogglePlay={player.togglePlayPause}
              onNext={player.nextTrack}
              onPrev={player.prevTrack}
              onToggleLike={player.currentTrack ? () => onToggleLike(player.currentTrack!) : undefined}
              voiceXActive={
                voiceStatus === 'listening' || voiceStatus === 'processing' || voiceStatus === 'speaking'
              }
              handsFreeXEnabled={handsFreeVoice}
              voiceXFeedback={voiceFeedbackText || voiceTranscript || voiceErrorText}
              onTriggerVoiceX={onTriggerVoiceX}
              onToggleHandsFreeX={onToggleHandsFreeX}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {studioOpen && (() => {
        const ActiveStudioModal = StudioModalLazy ?? KlyxStudioModal;
        return (
        <ErrorBoundary variant="modal" featureName={BRAND.features.studio} onClose={onCloseStudio}>
          <Suspense fallback={<ModalSuspenseFallback label={`Memuat ${BRAND.features.studio}...`} />}>
            <ActiveStudioModal
              open={studioOpen}
              trackTitle={player.currentTrack?.title || `${BRAND.name} Audio`}
              artist={player.currentTrack?.artist || `Pendengar ${BRAND.name}`}
              currentTrack={player.currentTrack}
              availableTracks={[
                ...recentlyPlayed,
                ...playlists.flatMap((pl) => pl.tracks),
                ...shelves.flatMap((s) => s.tracks),
              ]}
              defaultLyrics={
                studioCustomLyrics ||
                player.lyrics?.synced?.slice(0, 4).map((l) => l.text) || [
                  'Dengarkan musik tanpa batas',
                  'Dengan ruang gelap hangat ReFourX',
                ]
              }
              playback={{
                isPlaying: player.isPlaying,
                duration: player.duration,
                syncedLyrics: player.lyrics?.synced ?? [],
                getPlaybackTime: player.getPlaybackTime,
                seekTo: player.seekTo,
                togglePlayPause: player.togglePlayPause,
                getAnalyserNode: player.getAnalyserNode,
                getAudioCaptureStream: player.getAudioCaptureStream,
                getActiveAudioUrl: player.getActiveAudioUrl,
                getActiveChannel: player.getActiveChannel,
              }}
              onOpenCam={onOpenCam}
              onClose={onCloseStudio}
            />
          </Suspense>
        </ErrorBoundary>
        );
      })()}

      {boosterOpen && (
        <ErrorBoundary variant="modal" featureName="Volume Booster" onClose={onCloseBooster}>
          <Suspense fallback={null}>
            <VolumeBoosterModal
              open={boosterOpen}
              onClose={onCloseBooster}
              boostPercent={player.boostPercent}
              onChangeBoostPercent={player.setBoostPercent}
              limiterActive={player.boostLimiterActive}
              unsupportedReason={player.boostUnsupportedReason}
              onSwitchToBoostableSource={() => void player.switchToBoostableSource()}
              currentTrackId={player.currentTrack?.id ?? null}
              currentTrackTitle={player.currentTrack?.title ?? null}
              perTrackSavedPercent={player.perTrackBoostPercent}
              onToggleSavePerTrack={(save) => void player.toggleSavePerTrackBoost(save)}
              boostRemember={preferences.boostRemember ?? false}
              onToggleBoostRemember={() =>
                onUpdatePreferences({ boostRemember: !(preferences.boostRemember ?? false) })
              }
              preferBoostableSource={preferences.boostPreferBoostableSource ?? false}
              onTogglePreferBoostableSource={() =>
                onUpdatePreferences({
                  boostPreferBoostableSource: !(preferences.boostPreferBoostableSource ?? false),
                })
              }
              highBoostConfirmed={highBoostConfirmed}
              onConfirmHighBoost={onConfirmHighBoost}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {camOpen && (() => {
        const ActiveCamModal = CamModalLazy ?? KlyxCamModal;
        return (
        <ErrorBoundary variant="modal" featureName={BRAND.features.cam} onClose={onCloseCam}>
          <Suspense fallback={<ModalSuspenseFallback label={`Memuat ${BRAND.features.cam}...`} />}>
            <ActiveCamModal
              open={camOpen}
              onClose={onCloseCam}
              player={player}
              fallbackTrack={recentlyPlayed[0] || BUILTIN_STUDIO_TRACKS[0] || null}
            />
          </Suspense>
        </ErrorBoundary>
        );
      })()}

      {profileOpen && (
        <ErrorBoundary variant="modal" featureName="Profil & Akun" onClose={onCloseProfile}>
          <Suspense fallback={<ModalSuspenseFallback label="Memuat Profil..." />}>
            <ProfileModal
              open={profileOpen}
              onClose={onCloseProfile}
              preferences={preferences}
              onUpdatePreferences={onUpdatePreferences}
              recentTracks={recentlyPlayed}
              isGuestMode={isGuestMode}
              onOpenFrontDoor={onOpenFrontDoor}
              onSignOutComplete={onSignOutComplete}
              userProfile={userProfile}
              onUserProfileChange={onUserProfileChange}
              onOpenWrappedStory={onOpenWrappedStory}
              onOpenTimeCapsule={onOpenTimeCapsule}
              onOpenSettings={onOpenSettings}
              onSimulateBirthday={onSimulateBirthday}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {settingsOpen && (
        <ErrorBoundary variant="modal" featureName="Pengaturan" onClose={onCloseSettings}>
          <Suspense fallback={<ModalSuspenseFallback label="Memuat Pengaturan..." />}>
            <SettingsModal
              open={settingsOpen}
              onClose={onCloseSettings}
              preferences={preferences}
              onUpdatePreferences={onUpdatePreferences}
              extraDataSaver={extraDataSaver}
              onToggleExtraDataSaver={onToggleExtraDataSaver}
              offlineUsedBytes={offlineUsedBytes}
              sessionBytes={totalSessionBytes}
              onClearApiCache={onClearApiCache}
              onClearSearchHistory={onClearSearchHistory}
              onReplayIntro={onReplayIntro}
              onReplayOnboarding={onReplayOnboarding}
              onOpenWhatsNew={onOpenWhatsNew}
              onOpenSourceStatus={onOpenSourceStatus}
              onOpenEq={onOpenEq}
              onOpenBooster={onOpenBooster}
              onOpenProfile={onOpenProfile}
              onSimulateBirthday={onSimulateBirthday}
              boostPercent={player.boostPercent}
              initialFocusSection={settingsFocusSection}
              onShowToast={onShowToast}
              onToggleUltraBatterySaver={onToggleUltraBatterySaver}
              playbackDiagnostics={{
                activeEngineKind: player.activeEngineKind,
                queueParityInSync: player.queueParityInSync,
                consecutiveNativeFailures: player.consecutiveNativeFailures,
                lastStateGuard: player.lastStateGuard,
                failedTracks: player.failedTracks,
              }}
            />
          </Suspense>
        </ErrorBoundary>
      )}
    </>
  );
}
