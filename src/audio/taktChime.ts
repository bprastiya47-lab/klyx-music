/**
 * TAKT v4.0 "OMEGA" Procedural Signature Audio Jingle (~0.9s).
 * Warm analog sub-bass pulse (65.41 Hz C2) + crystalline harmonic triad (C5-E5-G5-B5).
 * Zero asset bytes, 0ms load, respects user mute & introSoundEnabled preference.
 */

export function playTaktIntroChime(options?: { enabled?: boolean; volume?: number }): boolean {
  if (options?.enabled === false) return false;
  if (typeof window === 'undefined') return false;

  const prefersReduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (prefersReduced) return false;

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return false;

  try {
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      // Auto-unlock only when allowed by browser autoplay policy; never throw
      ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime + 0.02;
    const masterGain = ctx.createGain();
    const vol = Math.max(0.05, Math.min(0.4, options?.volume ?? 0.22));
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.exponentialRampToValueAtTime(vol, now + 0.04);
    masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.92);
    masterGain.connect(ctx.destination);

    // 1. Warm analog sub-bass pulse (C2 -> C2 gentle warmth)
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(65.41, now);
    subOsc.frequency.exponentialRampToValueAtTime(61.74, now + 0.45);
    subGain.gain.setValueAtTime(0.65, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
    subOsc.connect(subGain);
    subGain.connect(masterGain);
    subOsc.start(now);
    subOsc.stop(now + 0.55);

    // 2. Crystalline harmonic maj7 arpeggio triad (C5, E5, G5, B5)
    const notes = [523.25, 659.25, 783.99, 987.77];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const start = now + 0.06 + idx * 0.055;
      osc.type = idx === 3 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, start);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(0.24 / (idx * 0.25 + 1), start + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 0.65);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(start);
      osc.stop(start + 0.68);
    });

    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 1100);
    return true;
  } catch {
    return false;
  }
}
