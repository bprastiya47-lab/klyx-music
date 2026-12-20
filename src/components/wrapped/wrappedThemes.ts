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
  { bg: '#F3F2EC', fg: '#0B0F0C', accent: '#C4F135', secondary: '#FF4F17', isLight: true, name: 'Warm Off-White' },
  { bg: '#0B0F0C', fg: '#F3F2EC', accent: '#C4F135', secondary: '#FF4F17', isLight: false, name: 'Pitch Obsidian' },
  { bg: '#FF4F17', fg: '#FFFFFF', accent: '#C4F135', secondary: '#F3F2EC', isLight: false, name: 'Signal Tangerine' },
  { bg: '#0F2418', fg: '#F3F2EC', accent: '#C4F135', secondary: '#E8E5D8', isLight: false, name: 'Deep Forest' },
];

const CYBER_VINYL_PALETTES: ReadonlyArray<WrappedSlidePalette> = [
  { bg: '#070A12', fg: '#F4F7F4', accent: '#22D3EE', secondary: '#C4F135', isLight: false, name: 'Midnight Club' },
  { bg: '#0B1120', fg: '#F4F7F4', accent: '#C4F135', secondary: '#22D3EE', isLight: false, name: 'Synth Slate' },
  { bg: '#090714', fg: '#F4F7F4', accent: '#A855F7', secondary: '#22D3EE', isLight: false, name: 'Club Velvet' },
  { bg: '#140A24', fg: '#FFFFFF', accent: '#22D3EE', secondary: '#C4F135', isLight: false, name: 'Electric Violet' },
  { bg: '#0A0C10', fg: '#F4F7F4', accent: '#F5C451', secondary: '#22D3EE', isLight: false, name: 'Obsidian Gold' },
];

const EDITORIAL_ZINE_PALETTES: ReadonlyArray<WrappedSlidePalette> = [
  { bg: '#F4EFE4', fg: '#111312', accent: '#E63946', secondary: '#111312', isLight: true, name: 'Newsprint' },
  { bg: '#111312', fg: '#F4EFE4', accent: '#E63946', secondary: '#C4F135', isLight: false, name: 'Charcoal Ink' },
  { bg: '#EAE3D4', fg: '#111312', accent: '#E63946', secondary: '#111312', isLight: true, name: 'Analog Paper' },
  { bg: '#E63946', fg: '#F4EFE4', accent: '#111312', secondary: '#F4EFE4', isLight: false, name: 'Vermilion Print' },
  { bg: '#1B1613', fg: '#F4EFE4', accent: '#E63946', secondary: '#F3F0E6', isLight: false, name: 'Espresso Ink' },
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
    const secondary = stats?.auraSecondaryHex || '#22D3EE';
    const bgs = ['#090D0E', '#0B1014', '#0A0B0F', '#0E0B14', '#09100E'];
    return {
      bg: bgs[idx],
      fg: '#F4F7F4',
      accent: primary,
      secondary,
      isLight: false,
      name: 'Sonic Aura 3D',
    };
  }
  return KINETIC_SWISS_PALETTES[idx];
}
