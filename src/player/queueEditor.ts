import type { Track } from '../types/music';

export interface QueueEditorSnapshot {
  items: Track[];
  currentIndex: number;
}

const MAX_UNDO_STACK = 20;

/**
 * Full-featured Queue Editor state machine with 20-level Undo/Redo,
 * drag-reorder / keyboard move, bulk delete, dedupe, shuffle-remaining,
 * play-next, add-to-end, and recoverable history.
 */
export class QueueEditorController {
  private items: Track[] = [];
  private currentIndex = -1;
  private undoStack: QueueEditorSnapshot[] = [];
  private redoStack: QueueEditorSnapshot[] = [];
  private removedHistory: Track[] = [];

  constructor(initialItems: Track[] = [], initialIndex = -1) {
    this.items = [...initialItems];
    this.currentIndex =
      initialItems.length === 0
        ? -1
        : Math.max(0, Math.min(initialIndex, initialItems.length - 1));
  }

  public getSnapshot(): QueueEditorSnapshot {
    return {
      items: [...this.items],
      currentIndex: this.currentIndex,
    };
  }

  public getRemovedHistory(): Track[] {
    return [...this.removedHistory];
  }

  public canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  public canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  private pushUndo(): void {
    this.undoStack.push({ items: [...this.items], currentIndex: this.currentIndex });
    if (this.undoStack.length > MAX_UNDO_STACK) {
      this.undoStack.shift();
    }
    this.redoStack = [];
  }

  public moveItem(fromIndex: number, toIndex: number): boolean {
    if (
      fromIndex < 0 ||
      fromIndex >= this.items.length ||
      toIndex < 0 ||
      toIndex >= this.items.length ||
      fromIndex === toIndex
    ) {
      return false;
    }
    this.pushUndo();
    const [moved] = this.items.splice(fromIndex, 1);
    this.items.splice(toIndex, 0, moved);

    if (this.currentIndex === fromIndex) {
      this.currentIndex = toIndex;
    } else if (fromIndex < this.currentIndex && toIndex >= this.currentIndex) {
      this.currentIndex -= 1;
    } else if (fromIndex > this.currentIndex && toIndex <= this.currentIndex) {
      this.currentIndex += 1;
    }
    return true;
  }

  public playNext(track: Track): void {
    this.pushUndo();
    const existingIdx = this.items.findIndex((t) => t.id === track.id);
    if (existingIdx >= 0 && existingIdx !== this.currentIndex) {
      this.items.splice(existingIdx, 1);
      if (existingIdx < this.currentIndex) this.currentIndex -= 1;
    }
    const insertAt = this.currentIndex < 0 ? 0 : Math.min(this.items.length, this.currentIndex + 1);
    this.items.splice(insertAt, 0, track);
    if (this.currentIndex < 0) this.currentIndex = 0;
  }

  public addToEnd(track: Track): void {
    this.pushUndo();
    this.items.push(track);
    if (this.currentIndex < 0) this.currentIndex = 0;
  }

  public removeMany(ids: Iterable<string>): number {
    const idSet = new Set(ids);
    if (idSet.size === 0 || this.items.length === 0) return 0;

    const currentId = this.currentIndex >= 0 ? this.items[this.currentIndex]?.id : null;
    const removed: Track[] = [];
    const remaining: Track[] = [];
    let removedBeforeCurrent = 0;

    this.items.forEach((item, idx) => {
      if (idSet.has(item.id)) {
        removed.push(item);
        if (idx < this.currentIndex) removedBeforeCurrent += 1;
      } else {
        remaining.push(item);
      }
    });

    if (removed.length === 0) return 0;
    this.pushUndo();
    this.items = remaining;
    this.removedHistory = [...removed, ...this.removedHistory].slice(0, 50);

    if (this.items.length === 0) {
      this.currentIndex = -1;
    } else if (currentId && !idSet.has(currentId)) {
      this.currentIndex = Math.max(0, this.currentIndex - removedBeforeCurrent);
    } else {
      this.currentIndex = Math.min(Math.max(0, this.currentIndex - removedBeforeCurrent), this.items.length - 1);
    }
    return removed.length;
  }

  public dedupe(): number {
    if (this.items.length <= 1) return 0;
    const seen = new Set<string>();
    const kept: Track[] = [];
    const currentId = this.currentIndex >= 0 ? this.items[this.currentIndex]?.id : null;
    let removedCount = 0;

    for (const item of this.items) {
      const key = item.videoId ? `vid:${item.videoId}` : `id:${item.id}`;
      if (seen.has(key)) {
        removedCount += 1;
        continue;
      }
      seen.add(key);
      kept.push(item);
    }

    if (removedCount === 0) return 0;
    this.pushUndo();
    this.items = kept;
    if (currentId) {
      const idx = this.items.findIndex((t) => t.id === currentId);
      this.currentIndex = idx >= 0 ? idx : Math.min(this.currentIndex, this.items.length - 1);
    }
    return removedCount;
  }

  public shuffleRemaining(rng: () => number = Math.random): boolean {
    const start = Math.max(0, this.currentIndex + 1);
    if (this.items.length - start <= 1) return false;
    this.pushUndo();
    for (let i = this.items.length - 1; i > start; i--) {
      const j = start + Math.floor(rng() * (i - start + 1));
      [this.items[i], this.items[j]] = [this.items[j], this.items[i]];
    }
    return true;
  }

  public clearKeepCurrent(): number {
    if (this.items.length === 0) return 0;
    if (this.currentIndex < 0 || this.currentIndex >= this.items.length) {
      return this.clearAll();
    }
    if (this.items.length <= 1) return 0;
    const current = this.items[this.currentIndex];
    const removed = this.items.filter((_, idx) => idx !== this.currentIndex);
    this.pushUndo();
    this.removedHistory = [...removed, ...this.removedHistory].slice(0, 50);
    this.items = [current];
    this.currentIndex = 0;
    return removed.length;
  }

  public clearAll(): number {
    if (this.items.length === 0) return 0;
    const removed = [...this.items];
    this.pushUndo();
    this.removedHistory = [...removed, ...this.removedHistory].slice(0, 50);
    this.items = [];
    this.currentIndex = -1;
    return removed.length;
  }

  public undo(): boolean {
    const prev = this.undoStack.pop();
    if (!prev) return false;
    this.redoStack.push({ items: [...this.items], currentIndex: this.currentIndex });
    this.items = prev.items;
    this.currentIndex = prev.currentIndex;
    return true;
  }

  public redo(): boolean {
    const next = this.redoStack.pop();
    if (!next) return false;
    this.undoStack.push({ items: [...this.items], currentIndex: this.currentIndex });
    this.items = next.items;
    this.currentIndex = next.currentIndex;
    return true;
  }

  public restoreFromHistory(historyIndex: number): Track | null {
    if (historyIndex < 0 || historyIndex >= this.removedHistory.length) return null;
    const [track] = this.removedHistory.splice(historyIndex, 1);
    this.addToEnd(track);
    return track;
  }
}
