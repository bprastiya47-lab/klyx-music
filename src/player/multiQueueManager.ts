import type { Track } from '../types/music';
import { readSafeStorage, writeSafeStorage } from '../utils/safeStorage';

const MULTI_QUEUE_STORAGE_KEY = 'refourx_multi_queues_v1';
const MAX_QUEUE_SLOTS = 8;
const MAX_TRACKS_PER_SLOT = 250;

export interface PlayQueueSlot {
  id: string;
  name: string;
  items: Track[];
  currentIndex: number;
  positionSec: number;
  updatedAt: number;
  isDefault?: boolean;
}

export interface MultiQueueState {
  activeSlotId: string;
  slots: PlayQueueSlot[];
}

export function createDefaultMultiQueueState(): MultiQueueState {
  const now = Date.now();
  return {
    activeSlotId: 'slot-main',
    slots: [
      {
        id: 'slot-main',
        name: 'Utama',
        items: [],
        currentIndex: -1,
        positionSec: 0,
        updatedAt: now,
        isDefault: true,
      },
      {
        id: 'slot-work',
        name: 'Kerja / Belajar',
        items: [],
        currentIndex: -1,
        positionSec: 0,
        updatedAt: now,
      },
      {
        id: 'slot-chill',
        name: 'Santai',
        items: [],
        currentIndex: -1,
        positionSec: 0,
        updatedAt: now,
      },
    ],
  };
}

function sanitizeSlot(raw: unknown): PlayQueueSlot | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 64) : '';
  const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim().slice(0, 48) : '';
  if (!id || !name) return null;
  const items = Array.isArray(obj.items)
    ? (obj.items as Track[]).filter((t) => t && typeof t.id === 'string' && typeof t.title === 'string').slice(0, MAX_TRACKS_PER_SLOT)
    : [];
  const rawIdx = typeof obj.currentIndex === 'number' && Number.isFinite(obj.currentIndex) ? Math.floor(obj.currentIndex) : -1;
  const currentIndex = items.length === 0 ? -1 : Math.max(-1, Math.min(items.length - 1, rawIdx));
  const positionSec =
    typeof obj.positionSec === 'number' && Number.isFinite(obj.positionSec) && obj.positionSec >= 0
      ? Number(obj.positionSec.toFixed(2))
      : 0;
  return {
    id,
    name,
    items,
    currentIndex,
    positionSec,
    updatedAt: typeof obj.updatedAt === 'number' ? obj.updatedAt : Date.now(),
    isDefault: Boolean(obj.isDefault),
  };
}

export function loadMultiQueueState(): MultiQueueState {
  try {
    const raw = readSafeStorage(MULTI_QUEUE_STORAGE_KEY);
    if (!raw) return createDefaultMultiQueueState();
    const parsed = JSON.parse(raw) as Partial<MultiQueueState>;
    const rawSlots = Array.isArray(parsed.slots) ? parsed.slots : [];
    const slots = rawSlots.map(sanitizeSlot).filter((s): s is PlayQueueSlot => s !== null);
    if (slots.length === 0) return createDefaultMultiQueueState();
    const activeSlotId =
      typeof parsed.activeSlotId === 'string' && slots.some((s) => s.id === parsed.activeSlotId)
        ? parsed.activeSlotId
        : slots[0].id;
    return { activeSlotId, slots: slots.slice(0, MAX_QUEUE_SLOTS) };
  } catch {
    return createDefaultMultiQueueState();
  }
}

export function saveMultiQueueState(state: MultiQueueState): MultiQueueState {
  const sanitizedSlots = state.slots.slice(0, MAX_QUEUE_SLOTS).map((slot) => ({
    ...slot,
    items: slot.items.slice(0, MAX_TRACKS_PER_SLOT),
    currentIndex:
      slot.items.length === 0
        ? -1
        : Math.max(-1, Math.min(slot.items.length - 1, Math.floor(slot.currentIndex))),
    positionSec: Math.max(0, Number.isFinite(slot.positionSec) ? Number(slot.positionSec.toFixed(2)) : 0),
  }));
  const activeSlotId = sanitizedSlots.some((s) => s.id === state.activeSlotId)
    ? state.activeSlotId
    : (sanitizedSlots[0]?.id ?? 'slot-main');
  const next: MultiQueueState = { activeSlotId, slots: sanitizedSlots };
  writeSafeStorage(MULTI_QUEUE_STORAGE_KEY, JSON.stringify(next));
  return next;
}

export function getActiveQueueSlot(state: MultiQueueState): PlayQueueSlot {
  return state.slots.find((s) => s.id === state.activeSlotId) ?? state.slots[0];
}

/**
 * Persists the currently active slot's live queue items, track index, and playback second.
 */
export function syncActiveSlotSnapshot(
  state: MultiQueueState,
  snapshot: { items: Track[]; currentIndex: number; positionSec: number }
): MultiQueueState {
  const now = Date.now();
  const nextSlots = state.slots.map((slot) =>
    slot.id === state.activeSlotId
      ? {
          ...slot,
          items: snapshot.items.slice(0, MAX_TRACKS_PER_SLOT),
          currentIndex:
            snapshot.items.length === 0
              ? -1
              : Math.max(-1, Math.min(snapshot.items.length - 1, Math.floor(snapshot.currentIndex))),
          positionSec: Math.max(0, Number.isFinite(snapshot.positionSec) ? Number(snapshot.positionSec.toFixed(2)) : 0),
          updatedAt: now,
        }
      : slot
  );
  return { ...state, slots: nextSlots };
}

/**
 * Musicolet-style concurrent queue switch:
 * Saves outgoing slot's exact queue, index, and playback position, then activates target slot
 * and returns its preserved playback state so the player can seamlessly resume.
 */
export function switchQueueSlot(
  state: MultiQueueState,
  targetSlotId: string,
  outgoingSnapshot?: { items: Track[]; currentIndex: number; positionSec: number }
): { nextState: MultiQueueState; targetSlot: PlayQueueSlot } {
  const synced = outgoingSnapshot ? syncActiveSlotSnapshot(state, outgoingSnapshot) : state;
  const target = synced.slots.find((s) => s.id === targetSlotId) ?? getActiveQueueSlot(synced);
  const nextState: MultiQueueState = {
    activeSlotId: target.id,
    slots: synced.slots,
  };
  return { nextState, targetSlot: target };
}

export function createQueueSlot(
  state: MultiQueueState,
  name: string,
  initialItems: Track[] = []
): { nextState: MultiQueueState; createdSlot: PlayQueueSlot | null } {
  if (state.slots.length >= MAX_QUEUE_SLOTS) {
    return { nextState: state, createdSlot: null };
  }
  const cleanName = name.trim().slice(0, 48) || `Antrean ${state.slots.length + 1}`;
  const slot: PlayQueueSlot = {
    id: `slot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    items: initialItems.slice(0, MAX_TRACKS_PER_SLOT),
    currentIndex: initialItems.length > 0 ? 0 : -1,
    positionSec: 0,
    updatedAt: Date.now(),
  };
  const nextState: MultiQueueState = {
    ...state,
    slots: [...state.slots, slot],
  };
  return { nextState, createdSlot: slot };
}

export function renameQueueSlot(
  state: MultiQueueState,
  slotId: string,
  newName: string
): MultiQueueState {
  const cleanName = newName.trim().slice(0, 48);
  if (!cleanName) return state;
  return {
    ...state,
    slots: state.slots.map((slot) =>
      slot.id === slotId ? { ...slot, name: cleanName, updatedAt: Date.now() } : slot
    ),
  };
}

export function deleteQueueSlot(state: MultiQueueState, slotId: string): MultiQueueState {
  if (state.slots.length <= 1) return state;
  const target = state.slots.find((s) => s.id === slotId);
  if (!target || target.isDefault) return state;
  const remaining = state.slots.filter((s) => s.id !== slotId);
  const activeSlotId = state.activeSlotId === slotId ? remaining[0].id : state.activeSlotId;
  return { activeSlotId, slots: remaining };
}
