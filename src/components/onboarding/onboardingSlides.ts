export interface LiquidOnboardingSlide {
  id: string;
  stepNumber: string;
  eyebrow: string;
  bgHex: string;
  bgGradient?: string;
  ambientGlow?: string;
  textHex: string;
  mutedTextHex: string;
  accentHex: string;
  isLight: boolean;
  videoSrc: string;
  videoBlendMode?: 'normal' | 'multiply' | 'screen';
  title: string;
  subtitle: string;
  ctaLabel?: string;
  fallbackGradient: string;
}

/**
 * 4-slide Apple/Linear editorial onboarding deck.
 * Every slide background matches its native video backdrop so feathered radial masks
 * dissolve the video edges invisibly into the canvas (zero circular cuts, zero pills, zero emoji).
 */
export const LIQUID_ONBOARDING_SLIDES: readonly LiquidOnboardingSlide[] = [
  {
    id: 'audio',
    stepNumber: '01',
    eyebrow: '01 / AUDIO',
    bgHex: '#070908',
    ambientGlow:
      'radial-gradient(ellipse 56% 52% at 64% 48%, rgba(16, 85, 58, 0.14) 0%, rgba(7, 9, 8, 0) 70%)',
    textHex: '#F4F6F5',
    mutedTextHex: '#8E9993',
    accentHex: '#34D399',
    isLight: false,
    videoSrc: '/assets/onboarding/slide1.mp4',
    videoBlendMode: 'normal',
    title: 'Satu ruang untuk semua ritmemu.',
    subtitle:
      'Putar musik dan atur antrean dalam tampilan gelap yang tenang tanpa distraksi.',
    fallbackGradient:
      'radial-gradient(ellipse 62% 58% at 50% 48%, rgba(16, 85, 58, 0.24) 0%, rgba(12, 22, 18, 0.14) 48%, rgba(7, 9, 8, 0) 78%)',
  },
  {
    id: '3d-studio',
    stepNumber: '02',
    eyebrow: '02 / 3D STUDIO',
    bgHex: '#0E1420',
    ambientGlow:
      'radial-gradient(ellipse 58% 54% at 64% 48%, rgba(56, 88, 152, 0.16) 0%, rgba(14, 20, 32, 0) 72%)',
    textHex: '#F3F6FA',
    mutedTextHex: '#8E9AB0',
    accentHex: '#60A5FA',
    isLight: false,
    videoSrc: '/assets/onboarding/slide2.mp4',
    videoBlendMode: 'normal',
    title: 'Rakit poster 3D dan preset seketika.',
    subtitle:
      'Ubah ide visual menjadi karya siap pakai langsung dari satu studio interaktif.',
    fallbackGradient:
      'radial-gradient(ellipse 62% 58% at 50% 48%, rgba(56, 88, 152, 0.26) 0%, rgba(22, 34, 58, 0.16) 50%, rgba(14, 20, 32, 0) 78%)',
  },
  {
    id: 'leo-ai',
    stepNumber: '03',
    eyebrow: '03 / LEO AI',
    bgHex: '#DDDCD5',
    bgGradient: 'linear-gradient(180deg, #E8E7E1 0%, #DDDCD5 54%, #D7D6CE 100%)',
    ambientGlow:
      'radial-gradient(ellipse 58% 52% at 62% 48%, rgba(255, 255, 255, 0.42) 0%, rgba(221, 220, 213, 0) 72%)',
    textHex: '#101318',
    mutedTextHex: '#555B64',
    accentHex: '#0284C7',
    isLight: true,
    videoSrc: '/assets/onboarding/slide3.mp4',
    videoBlendMode: 'multiply',
    title: 'Cukup bicara, Leo langsung bergerak.',
    subtitle:
      'Kendalikan musik, navigasi, dan asisten pintar dengan perintah suara real-time.',
    fallbackGradient:
      'radial-gradient(ellipse 58% 54% at 50% 48%, rgba(2, 132, 199, 0.16) 0%, rgba(16, 19, 24, 0.06) 50%, rgba(221, 220, 213, 0) 78%)',
  },
  {
    id: 'mulai',
    stepNumber: '04',
    eyebrow: '04 / MULAI',
    bgHex: '#050608',
    ambientGlow:
      'radial-gradient(ellipse 58% 54% at 64% 48%, rgba(88, 118, 220, 0.12) 0%, rgba(5, 6, 8, 0) 70%)',
    textHex: '#F5F7FA',
    mutedTextHex: '#8B939E',
    accentHex: '#F5F7FA',
    isLight: false,
    videoSrc: '/assets/onboarding/slide4.mp4',
    videoBlendMode: 'normal',
    title: 'Masuk ke ruang ReFourX.',
    subtitle:
      'Sinkronkan profil, studio 3D, dan preferensi di semua perangkatmu.',
    ctaLabel: 'Lanjut ke Login',
    fallbackGradient:
      'radial-gradient(ellipse 60% 56% at 50% 48%, rgba(120, 150, 245, 0.20) 0%, rgba(24, 30, 48, 0.14) 50%, rgba(5, 6, 8, 0) 78%)',
  },
] as const;
