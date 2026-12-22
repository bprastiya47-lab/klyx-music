import type { WrappedStats2026, WrappedVisualModelId } from '../../utils/wrappedStats';

export interface WrappedSlidePalette {
  bg: string;
  fg: string;
  accent: string;
  secondary: string;
  isLight: boolean;
  name: string;
}

const KINETIC_SWISS_PALETTES: ReadonlyArray<WrappedSlidePalette> = [
  { bg: '#C4F135', fg: '#0B0F0C', accent: '#0B0F0C', secondary: '#F3F2EC', isLight: true, name: 'Electric Lime' },
  { bg: '#F3F2EC', fg: '#0B0F0C', accent: '#0B0F0C', secondary: '#FF4F17', isLight: true, name: 'Archival Paper' },
  { bg: '#0B0F0C', fg: '#F3F2EC', accent: '#C4F135', secondary: '#FF4F17', isLight: false, name: 'Pitch Obsidian' },
  { bg: '#FF4F17', fg: '#0B0F0C', accent: '#F3F2EC', secondary: '#0B0F0C', isLight: false, name: 'Signal Vermilion' },
  { bg: '#0F2418', fg: '#F3F2EC', accent: '#C4F135', secondary: '#E8E5D8', isLight: false, name: 'Deep Forest' },
];

// Hi-Fi Analog Mastering Studio palette (Matte Graphite × Tungsten Amber × Studio Lime — zero neon cyberpunk glow)
const CYBER_VINYL_PALETTES: ReadonlyArray<WrappedSlidePalette> = [
  { bg: '#101211', fg: '#F3F1EB', accent: '#E8A838', secondary: '#C4F135', isLight: false, name: 'Matte Carbon' },
  { bg: '#151716', fg: '#F3F1EB', accent: '#C4F135', secondary: '#E8A838', isLight: false, name: 'Brushed Slate' },
  { bg: '#0C0E0D', fg: '#F3F1EB', accent: '#E8A838', secondary: '#D6D2C7', isLight: false, name: 'Turntable Plinth' },
  { bg: '#181A19', fg: '#F3F1EB', accent: '#C4F135', secondary: '#E8A838', isLight: false, name: 'Console Grey' },
  { bg: '#0B0D0C', fg: '#F3F1EB', accent: '#E8A838', secondary: '#C4F135', isLight: false, name: 'Master Tape' },
];

// Archival Broadsheet & Editorial Monograph palette
const EDITORIAL_ZINE_PALETTES: ReadonlyArray<WrappedSlidePalette> = [
  { bg: '#F4EFE4', fg: '#141413', accent: '#C8322B', secondary: '#141413', isLight: true, name: 'Newsprint' },
  { bg: '#141413', fg: '#F4EFE4', accent: '#C8322B', secondary: '#E8E2D4', isLight: false, name: 'Charcoal Ink' },
  { bg: '#EAE3D4', fg: '#141413', accent: '#C8322B', secondary: '#141413', isLight: true, name: 'Cotton Rag' },
  { bg: '#C8322B', fg: '#F4EFE4', accent: '#141413', secondary: '#F4EFE4', isLight: false, name: 'Vermilion Ink' },
  { bg: '#191614', fg: '#F4EFE4', accent: '#C8322B', secondary: '#F4EFE4', isLight: false, name: 'Press Black' },
];

export function getWrapped2026SlidePalette(
  slideIndex: number,
  modelId: WrappedVisualModelId = 'kinetic-swiss',
  stats?: Pick<WrappedStats2026, 'auraPrimaryHex' | 'auraSecondaryHex'>
): WrappedSlidePalette {
  const idx = ((slideIndex % 5) + 5) % 5;
  if (modelId === 'cyber-vinyl') {
    return CYBER_VINYL_PALETTES[idx];
  }
  if (modelId === 'editorial-zine') {
    return EDITORIAL_ZINE_PALETTES[idx];
  }
  if (modelId === 'aurora-aura') {
    const primary = stats?.auraPrimaryHex || '#C4F135';
    const secondary = stats?.auraSecondaryHex || '#D6D2C7';
    const bgs = ['#0B0D0C', '#0E1110', '#0A0C0B', '#111312', '#0B0E0D'];
    return {
      bg: bgs[idx],
      fg: '#F3F2EC',
      accent: primary,
      secondary,
      isLight: false,
      name: 'Gallery Darkroom',
    };
  }
  return KINETIC_SWISS_PALETTES[idx];
}
