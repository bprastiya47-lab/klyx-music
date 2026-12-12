import { diagLog } from '../lib/diag';

export const PLAYBACK_LOCK_CHANNEL = 'refourx_playback_lock';

export interface MultiTabPlaybackMessage {
  type: 'PLAY_CLAIMED';
  tabId: string;
  trackTitle?: string;
  ts: number;
}

export interface MultiTabPlaybackGuard {
  tabId: string;
  claimPlayback: (trackTitle?: string) => void;
  dispose: () => void;
}

function isValidClaimMessage(data: unknown): data is MultiTabPlaybackMessage {
  if (!data || typeof data !== 'object') return false;
  const candidate = data as Record<string, unknown>;
  return (
    candidate.type === 'PLAY_CLAIMED' &&
    typeof candidate.tabId === 'string' &&
    candidate.tabId.length > 0 &&
    typeof candidate.ts === 'number'
  );
}

/**
 * Coordinates audio playback across multiple browser tabs via BroadcastChannel
 * so only one ReFourX tab plays audio at a time.
 */
export function createMultiTabPlaybackGuard(
  onYieldToOtherTab: (msg: MultiTabPlaybackMessage) => void,
  opts?: {
    channelName?: string;
    tabId?: string;
    channelFactory?: (name: string) => BroadcastChannel;
  }
): MultiTabPlaybackGuard {
  const tabId =
    opts?.tabId ||
    `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const channelName = opts?.channelName || PLAYBACK_LOCK_CHANNEL;
  let channel: BroadcastChannel | null = null;
  let disposed = false;

  try {
    if (opts?.channelFactory) {
      channel = opts.channelFactory(channelName);
    } else if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(channelName);
    }
  } catch (err) {
    diagLog(
      'multiTabGuard',
      'warn',
      'BROADCAST_CHANNEL_UNAVAILABLE',
      err instanceof Error ? err.message : String(err)
    );
    channel = null;
  }

  if (channel) {
    const handleMessage = (event: MessageEvent<unknown>) => {
      if (disposed) return;
      const payload = event?.data;
      if (!isValidClaimMessage(payload)) return;
      if (payload.tabId === tabId) return;
      diagLog('multiTabGuard', 'info', 'YIELD_TO_OTHER_TAB', payload.tabId);
      onYieldToOtherTab(payload);
    };
    channel.addEventListener('message', handleMessage);

    return {
      tabId,
      claimPlayback(trackTitle?: string) {
        if (disposed || !channel) return;
        const message: MultiTabPlaybackMessage = {
          type: 'PLAY_CLAIMED',
          tabId,
          trackTitle: trackTitle ? trackTitle.slice(0, 100) : undefined,
          ts: Date.now(),
        };
        try {
          channel.postMessage(message);
        } catch (err) {
          diagLog(
            'multiTabGuard',
            'warn',
            'BROADCAST_POST_FAILED',
            err instanceof Error ? err.message : String(err)
          );
        }
      },
      dispose() {
        disposed = true;
        if (!channel) return;
        try {
          channel.removeEventListener('message', handleMessage);
          channel.close();
        } catch {
          // Ignore channel close errors
        }
        channel = null;
      },
    };
  }

  return {
    tabId,
    claimPlayback() {
      // No-op when BroadcastChannel is unsupported in the current runtime
    },
    dispose() {
      disposed = true;
    },
  };
}
