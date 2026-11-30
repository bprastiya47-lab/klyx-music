/**
 * Standard 5-band TAKT equalizer center frequencies in Hz:
 * 60 Hz (Sub-bass), 230 Hz (Bass), 910 Hz (Mid), 3600 Hz (Upper-mid), 14000 Hz (Treble)
 */
export const TAKT_EQ_CENTER_HZ = [60, 230, 910, 3600, 14000] as const;

/**
 * Maps TAKT's 5-band dB gains (e.g. [-12..+12]) onto an arbitrary device equalizer's
 * N bands (using log-frequency linear interpolation) and converts dB to millibels (1 dB = 100 mB),
 * clamped to the device's [minLevelMb, maxLevelMb] range.
 */
export function mapFiveBandEqToDeviceBands(
  fiveBandDb: readonly number[],
  deviceBandCenterHz: readonly number[],
  minLevelMb: number,
  maxLevelMb: number
): number[] {
  if (deviceBandCenterHz.length === 0) return [];
  const safeBands = TAKT_EQ_CENTER_HZ.map((_, idx) => {
    const val = fiveBandDb[idx];
    return typeof val === 'number' && Number.isFinite(val) ? val : 0;
  });

  const logSrc = TAKT_EQ_CENTER_HZ.map((hz) => Math.log10(hz));

  return deviceBandCenterHz.map((hz) => {
    const safeHz = Number.isFinite(hz) && hz > 0 ? hz : 1000;
    const logTarget = Math.log10(safeHz);

    let interpolatedDb: number;
    if (logTarget <= logSrc[0]) {
      interpolatedDb = safeBands[0];
    } else if (logTarget >= logSrc[logSrc.length - 1]) {
      interpolatedDb = safeBands[safeBands.length - 1];
    } else {
      let hi = 1;
      while (hi < logSrc.length - 1 && logSrc[hi] < logTarget) {
        hi++;
      }
      const lo = hi - 1;
      const t = (logTarget - logSrc[lo]) / (logSrc[hi] - logSrc[lo]);
      interpolatedDb = safeBands[lo] + t * (safeBands[hi] - safeBands[lo]);
    }

    const mb = Math.round(interpolatedDb * 100);
    return Math.max(minLevelMb, Math.min(maxLevelMb, mb));
  });
}
