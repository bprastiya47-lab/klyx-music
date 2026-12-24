import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { NavTab, Track } from '../types/music';
import type { AppPreferences, VideoModePreference } from '../utils/appPreferences';
import {
  ARTIST_DEPTH_EXIT_MS,
  getTabTransitionDirection,
  isReducedMotionPreferred,
  PRISM_DECK_DURATION_MS,
  REDUCED_MOTION_CROSSFADE_MS,
  type TabTransitionDirection,
} from '../components/transitions/RefourxPageTransition';

export function useAppNavigation() {
  const [activeTab, setActiveTabState] = useState<NavTab>(() =>
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'home'
  );
  const [exitingTab, setExitingTab] = useState<NavTab | null>(null);
  const [tabDirection, setTabDirection] = useState<TabTransitionDirection>('forward');
  const [isTabTransitioning, setIsTabTransitioning] = useState(false);
  const [tabTransitionEpoch, setTabTransitionEpoch] = useState(0);
  const activeTabRef = useRef<NavTab>(activeTab);
  const tabTimerRef = useRef<number | null>(null);

  const finishTabTransition = useCallback(() => {
    if (tabTimerRef.current !== null) {
      window.clearTimeout(tabTimerRef.current);
      tabTimerRef.current = null;
    }
    setIsTabTransitioning(false);
    setExitingTab(null);
  }, []);

  const setActiveTab = useCallback((nextOrUpdater: NavTab | ((prev: NavTab) => NavTab)) => {
    const prev = activeTabRef.current;
    const next =
      typeof nextOrUpdater === 'function' ? nextOrUpdater(prev) : nextOrUpdater;
    if (next === prev) return;

    activeTabRef.current = next;
    setTabDirection(getTabTransitionDirection(prev, next));
    setExitingTab(prev);
    setIsTabTransitioning(true);
    setTabTransitionEpoch((e) => e + 1);
    setActiveTabState(next);

    if (typeof window !== 'undefined') {
      if (tabTimerRef.current !== null) {
        window.clearTimeout(tabTimerRef.current);
      }
      const duration = isReducedMotionPreferred()
        ? REDUCED_MOTION_CROSSFADE_MS + 25
        : PRISM_DECK_DURATION_MS + 40;
      tabTimerRef.current = window.setTimeout(() => {
        tabTimerRef.current = null;
        setIsTabTransitioning(false);
        setExitingTab(null);
      }, duration);
    }
  }, []);

  const [islandExpanded, setIslandExpanded] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [eqOpen, setEqOpen] = useState(false);
  const [boosterOpen, setBoosterOpen] = useState(false);
  const [camOpen, setCamOpen] = useState(false);
  const [listenOpen, setListenOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [drivingOpen, setDrivingOpen] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const [moodCompassOpen, setMoodCompassOpen] = useState(false);
  const [timeCapsuleOpen, setTimeCapsuleOpen] = useState(false);
  const [soundcheckOpen, setSoundcheckOpen] = useState(false);
  const [wrappedStoryOpen, setWrappedStoryOpen] = useState(false);
  const [birthdayOpen, setBirthdayOpen] = useState(false);
  const [selectedArtistName, setSelectedArtistNameState] = useState<string | null>(null);
  const [artistExiting, setArtistExiting] = useState(false);
  const artistExitTimerRef = useRef<number | null>(null);
  const [settingsFocusSection, setSettingsFocusSection] = useState<'diagnostics' | null>(null);

  const setSelectedArtistName = useCallback((name: string | null) => {
    if (artistExitTimerRef.current !== null) {
      window.clearTimeout(artistExitTimerRef.current);
      artistExitTimerRef.current = null;
    }
    setArtistExiting(false);
    setSelectedArtistNameState(name);
  }, []);

  const closeArtistWithTransition = useCallback((onAfterClose?: () => void) => {
    if (artistExitTimerRef.current !== null) {
      window.clearTimeout(artistExitTimerRef.current);
      artistExitTimerRef.current = null;
    }
    if (typeof window === 'undefined') {
      setArtistExiting(false);
      setSelectedArtistNameState(null);
      onAfterClose?.();
      return;
    }
    setArtistExiting(true);
    const ms = isReducedMotionPreferred() ? REDUCED_MOTION_CROSSFADE_MS : ARTIST_DEPTH_EXIT_MS;
    artistExitTimerRef.current = window.setTimeout(() => {
      artistExitTimerRef.current = null;
      setArtistExiting(false);
      setSelectedArtistNameState(null);
      onAfterClose?.();
    }, ms);
  }, []);

  useEffect(() => {
    return () => {
      if (tabTimerRef.current !== null) window.clearTimeout(tabTimerRef.current);
      if (artistExitTimerRef.current !== null) window.clearTimeout(artistExitTimerRef.current);
    };
  }, []);

  return {
    activeTab,
    setActiveTab,
    exitingTab,
    tabDirection,
    isTabTransitioning,
    tabTransitionEpoch,
    finishTabTransition,
    islandExpanded,
    setIslandExpanded,
    queueOpen,
    setQueueOpen,
    eqOpen,
    setEqOpen,
    boosterOpen,
    setBoosterOpen,
    camOpen,
    setCamOpen,
    listenOpen,
    setListenOpen,
    profileOpen,
    setProfileOpen,
    settingsOpen,
    setSettingsOpen,
    commandPaletteOpen,
    setCommandPaletteOpen,
    drivingOpen,
    setDrivingOpen,
    studioOpen,
    setStudioOpen,
    moodCompassOpen,
    setMoodCompassOpen,
    timeCapsuleOpen,
    setTimeCapsuleOpen,
    soundcheckOpen,
    setSoundcheckOpen,
    wrappedStoryOpen,
    setWrappedStoryOpen,
    birthdayOpen,
    setBirthdayOpen,
    selectedArtistName,
    setSelectedArtistName,
    artistExiting,
    closeArtistWithTransition,
    settingsFocusSection,
    setSettingsFocusSection,
  };
}

export interface GlobalAppShortcutsOptions {
  profileOpen: boolean;
  setProfileOpen: (open: boolean) => void;
  settingsOpen: boolean;
  setSettingsOpen: (open: boolean) => void;
  setSettingsFocusSection: (sec: 'diagnostics' | null) => void;
  listenOpen: boolean;
  setListenOpen: (open: boolean) => void;
  contextTrack: Track | null;
  setContextTrack: (t: Track | null) => void;
  eqOpen: boolean;
  setEqOpen: (open: boolean) => void;
  queueOpen: boolean;
  setQueueOpen: (open: boolean) => void;
  islandExpanded: boolean;
  setIslandExpanded: (open: boolean) => void;
  setCommandPaletteOpen: (updater: (prev: boolean) => boolean) => void;
  setActiveTab: (tab: NavTab) => void;
  searchInputRef: RefObject<HTMLInputElement | null>;
  currentTrack: Track | null;
  currentTime: number;
  duration: number;
  togglePlayPause: () => void | Promise<void>;
  nextTrack: () => void | Promise<void>;
  prevTrack: () => void | Promise<void>;
  seekTo: (sec: number) => void;
  getVideoMode: () => VideoModePreference;
  onUpdatePreferences: (patch: Partial<AppPreferences>) => void;
  showToast: (msg: string) => void;
}

/**
 * Global desktop keyboard shortcuts:
 * - Ctrl/Cmd+K: Command Palette
 * - Escape: close active modal/drawer cleanly
 * - `/`: focus search bar
 * - Space, ArrowLeft/Right (±5s), Shift+Arrow (prev/next), V (video mode cycle)
 */
export function useGlobalAppShortcuts(opts: GlobalAppShortcutsOptions): void {
  const {
    profileOpen,
    setProfileOpen,
    settingsOpen,
    setSettingsOpen,
    setSettingsFocusSection,
    listenOpen,
    setListenOpen,
    contextTrack,
    setContextTrack,
    eqOpen,
    setEqOpen,
    queueOpen,
    setQueueOpen,
    islandExpanded,
    setIslandExpanded,
    setCommandPaletteOpen,
    setActiveTab,
    searchInputRef,
    currentTrack,
    currentTime,
    duration,
    togglePlayPause,
    nextTrack,
    prevTrack,
    seekTo,
    getVideoMode,
    onUpdatePreferences,
    showToast,
  } = opts;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
        return;
      }

      if (e.key === 'Escape') {
        if (profileOpen) {
          setProfileOpen(false);
        } else if (settingsOpen) {
          setSettingsOpen(false);
          setSettingsFocusSection(null);
        } else if (listenOpen) {
          setListenOpen(false);
        } else if (contextTrack) {
          setContextTrack(null);
        } else if (eqOpen) {
          setEqOpen(false);
        } else if (queueOpen) {
          setQueueOpen(false);
        } else if (islandExpanded) {
          setIslandExpanded(false);
        }
        return;
      }

      const isTyping =
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        (e.target instanceof HTMLElement && e.target.isContentEditable);

      if (e.key === '/' && !isTyping && !profileOpen && !settingsOpen && !listenOpen && !eqOpen) {
        e.preventDefault();
        setIslandExpanded(false);
        setActiveTab('search');
        window.setTimeout(() => searchInputRef.current?.focus(), 60);
        return;
      }

      if (isTyping || listenOpen || profileOpen || settingsOpen || !currentTrack) return;

      if (e.code === 'Space' && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        void togglePlayPause();
      } else if (e.key === 'ArrowRight' && e.shiftKey) {
        e.preventDefault();
        void nextTrack();
      } else if (e.key === 'ArrowLeft' && e.shiftKey) {
        e.preventDefault();
        void prevTrack();
      } else if (e.key === 'ArrowRight' && !e.altKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        seekTo(Math.min(duration || currentTime + 5, currentTime + 5));
      } else if (e.key === 'ArrowLeft' && !e.altKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        seekTo(Math.max(0, currentTime - 5));
      } else if (e.key.toLowerCase() === 'v' && !e.altKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        const cur = getVideoMode();
        const next = cur === 'auto' ? 'now-playing' : cur === 'now-playing' ? 'hidden' : 'auto';
        onUpdatePreferences({ videoMode: next });
        const label =
          next === 'auto'
            ? 'Otomatis'
            : next === 'now-playing'
              ? 'Hanya di Now Playing'
              : 'Sembunyikan';
        showToast(`Mode Video: ${label}`);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    contextTrack,
    currentTime,
    currentTrack,
    duration,
    eqOpen,
    getVideoMode,
    islandExpanded,
    listenOpen,
    nextTrack,
    onUpdatePreferences,
    prevTrack,
    profileOpen,
    queueOpen,
    searchInputRef,
    seekTo,
    setActiveTab,
    setCommandPaletteOpen,
    setContextTrack,
    setEqOpen,
    setIslandExpanded,
    setListenOpen,
    setProfileOpen,
    setQueueOpen,
    setSettingsFocusSection,
    setSettingsOpen,
    settingsOpen,
    showToast,
    togglePlayPause,
  ]);
}
