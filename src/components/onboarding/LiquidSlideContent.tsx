import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { ReFourXMark } from '../KlyxLogo';
import type { LiquidOnboardingSlide } from './onboardingSlides';

export interface SlideParallaxRefs {
  heroEl: HTMLDivElement | null;
  copyEl: HTMLDivElement | null;
}

interface LiquidSlideContentProps {
  slide: LiquidOnboardingSlide;
  slideIndex: number;
  totalSlides: number;
  isActive: boolean;
  isOverlay?: boolean;
  reducedMotion?: boolean;
  onSkip: (event?: React.MouseEvent<HTMLButtonElement>) => void;
  onSelectSlide: (index: number) => void;
  onFinishToLogin: (event?: React.MouseEvent<HTMLButtonElement>) => void;
  registerParallaxRefs?: (refs: SlideParallaxRefs) => void;
}

const FEATHERED_VIDEO_MASK =
  'radial-gradient(ellipse 68% 68% at 50% 50%, black 42%, transparent 98%)';

const SEAMLESS_EDGE_MASK =
  'radial-gradient(ellipse 62% 62% at 50% 50%, #000 32%, rgba(0, 0, 0, 0.85) 55%, transparent 94%)';

/**
 * Editorial full-bleed slide renderer for LiquidOnboarding.
 * - Zero floating pill badges, zero hard circular cutouts, zero emoji.
 * - Video edges dissolve invisibly into the matched slide canvas via multi-stop radial feathering
 *   (and subtle multiply blending + brightness-matched scrim on the light studio Leo AI slide).
 * - Preloads active and next overlay videos (`preload="auto"`) so wave swipes never flash blank.
 * - Adapts across Mobile Portrait (<768px), Short Landscape (max-height: 540px),
 *   Tablet (768px–1023px), Laptop/Desktop (>=1024px), and Ultrawide (>=1536px).
 */
export const LiquidSlideContent: React.FC<LiquidSlideContentProps> = ({
  slide,
  slideIndex,
  totalSlides,
  isActive,
  isOverlay = false,
  reducedMotion = false,
  onSkip,
  onSelectSlide,
  onFinishToLogin,
  registerParallaxRefs,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const heroRef = useRef<HTMLDivElement | null>(null);
  const copyRef = useRef<HTMLDivElement | null>(null);

  const [videoReady, setVideoReady] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);

  useEffect(() => {
    setVideoReady(false);
    setVideoFailed(false);
  }, [slide.videoSrc]);

  useEffect(() => {
    registerParallaxRefs?.({
      heroEl: heroRef.current,
      copyEl: copyRef.current,
    });
  }, [registerParallaxRefs, slide.id]);

  // Keep looping video smooth whenever slide is mounted; gracefully fall back if autoplay blocked
  useEffect(() => {
    const video = videoRef.current;
    if (!video || videoFailed || reducedMotion) return;
    try {
      video.defaultMuted = true;
      video.muted = true;
      const playPromise = video.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          // Autoplay blocked by power-saver mode; ambient gradient fallback stays visible
        });
      }
    } catch {
      setVideoFailed(true);
    }
  }, [slide.videoSrc, isActive, videoFailed, reducedMotion]);

  const isLastSlide = slideIndex === totalSlides - 1;
  const isLight = slide.isLight;
  const shouldEagerPreload = isActive || isOverlay;
  const activeVideoMask = isLight ? SEAMLESS_EDGE_MASK : SEAMLESS_EDGE_MASK || FEATHERED_VIDEO_MASK;

  return (
    <div
      data-testid={isOverlay ? 'liquid-onboarding-overlay-slide' : 'liquid-onboarding-active-slide'}
      data-slide-id={slide.id}
      data-slide-index={slideIndex}
      style={{
        backgroundColor: slide.bgHex,
        backgroundImage: slide.bgGradient,
        color: slide.textHex,
      }}
      className="relative w-full h-[100dvh] flex flex-col justify-between overflow-hidden select-none"
    >
      {/* Subtle architectural ambient glow behind video stage */}
      {slide.ambientGlow && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{ background: slide.ambientGlow }}
        />
      )}

      {/* Header: minimal adaptive ReFourX mark left + borderless hairline "Lewati" right */}
      <header className="rfx-onboarding-header relative z-20 w-full max-w-[1280px] mx-auto flex items-center justify-between gap-4 pl-[max(1.25rem,env(safe-area-inset-left))] pr-[max(1.25rem,env(safe-area-inset-right))] sm:px-8 lg:px-12 pt-[max(1.125rem,env(safe-area-inset-top))] pb-2">
        <div className="flex items-center gap-2.5 shrink-0">
          <ReFourXMark size={22} withTile={false} monochrome={isLight} />
          <span
            className="font-sans font-semibold text-[14px] tracking-[0.14em] uppercase whitespace-nowrap"
            style={{ color: slide.textHex }}
          >
            ReFourX
          </span>
        </div>

        <button
          type="button"
          data-onboarding-interactive="true"
          data-testid={isOverlay ? undefined : 'liquid-onboarding-skip'}
          tabIndex={isOverlay ? -1 : 0}
          onClick={(e) => {
            e.stopPropagation();
            onSkip(e);
          }}
          style={{ color: slide.textHex }}
          className={`rfx-no-drag min-h-[44px] px-2 inline-flex items-center text-[13px] font-medium tracking-[0.01em] opacity-70 hover:opacity-100 border-b border-transparent hover:border-current transition-opacity duration-200 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 rounded-sm ${
            isLight ? 'focus-visible:ring-[#101318]/40' : 'focus-visible:ring-white/45'
          }`}
        >
          Lewati
        </button>
      </header>

      {/* Main Stage: Mobile Portrait (video top, copy bottom) / Landscape (2-col) / Desktop (>=1024px: 42% copy left, 58% cinematic video right) */}
      <div className="rfx-onboarding-stage relative z-10 flex-1 min-h-0 w-full max-w-[1280px] mx-auto flex flex-col lg:flex-row items-center justify-center lg:justify-between gap-4 sm:gap-6 lg:gap-10 pl-[max(1.5rem,env(safe-area-inset-left))] pr-[max(1.5rem,env(safe-area-inset-right))] sm:px-10 lg:px-12 py-2">
        {/* Seamless Feathered Video Stage (Top on Mobile Portrait, Right 58% on Desktop) */}
        <div className="rfx-onboarding-visual order-1 lg:order-2 w-full lg:w-[58%] flex items-center justify-center shrink-0">
          <div
            ref={heroRef}
            style={{
              willChange: 'transform, opacity',
              maskImage: activeVideoMask,
              WebkitMaskImage: activeVideoMask,
            }}
            className="rfx-onboarding-video-frame relative w-full max-w-[540px] lg:max-w-none lg:w-[clamp(420px,52vw,720px)] h-[clamp(240px,42dvh,380px)] md:h-[clamp(300px,44dvh,420px)] lg:h-[clamp(360px,60dvh,560px)] flex items-center justify-center overflow-hidden"
          >
            {/* Ambient Matched Gradient Fallback (visible while buffering, on reduced-motion, or if autoplay blocked) */}
            <div
              aria-hidden={videoReady && !videoFailed && !reducedMotion}
              style={{ background: slide.fallbackGradient }}
              className={`absolute inset-0 transition-opacity duration-500 ${
                videoReady && !videoFailed && !reducedMotion ? 'opacity-0' : 'opacity-100'
              }`}
            />

            {/* Full-bleed Feathered Looping Video — zero circular border, zero box/halo seam */}
            {!videoFailed && !reducedMotion && (
              shouldEagerPreload ? (
                <video
                  ref={videoRef}
                  src={slide.videoSrc}
                  autoPlay
                  loop
                  muted
                  playsInline
                  preload="auto"
                  aria-hidden="true"
                  onLoadedData={() => setVideoReady(true)}
                  onCanPlay={() => setVideoReady(true)}
                  onError={() => setVideoFailed(true)}
                  style={{
                    mixBlendMode: slide.videoBlendMode ?? 'normal',
                    filter: isLight ? 'contrast(1.03) saturate(1.04)' : undefined,
                  }}
                  className={`relative z-10 w-full h-full object-cover pointer-events-none transition-opacity duration-500 ${
                    videoReady ? 'opacity-100' : 'opacity-0'
                  }`}
                />
              ) : (
                <video
                  ref={videoRef}
                  src={slide.videoSrc}
                  autoPlay
                  loop
                  muted
                  playsInline
                  preload="metadata"
                  aria-hidden="true"
                  onLoadedData={() => setVideoReady(true)}
                  onCanPlay={() => setVideoReady(true)}
                  onError={() => setVideoFailed(true)}
                  style={{
                    mixBlendMode: slide.videoBlendMode ?? 'normal',
                  }}
                  className={`relative z-10 w-full h-full object-cover pointer-events-none transition-opacity duration-500 ${
                    videoReady ? 'opacity-100' : 'opacity-0'
                  }`}
                />
              )
            )}

            {/* Multi-stop directional dissolve matching exact video perimeter into slide canvas */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-20"
              style={{
                background: isLight
                  ? `radial-gradient(ellipse 58% 58% at 50% 50%, transparent 36%, rgba(221, 220, 213, 0.58) 68%, ${slide.bgHex} 96%)`
                  : `radial-gradient(ellipse 60% 58% at 50% 50%, transparent 40%, ${slide.bgHex} 96%)`,
              }}
            />
          </div>
        </div>

        {/* Calm Editorial Typography Column (Bottom on Mobile Portrait, Left 42% on Desktop) */}
        <div
          ref={copyRef}
          style={{ willChange: 'transform, opacity' }}
          className="rfx-onboarding-copy order-2 lg:order-1 w-full lg:w-[42%] max-w-[520px] lg:max-w-none text-left space-y-3.5 sm:space-y-4 lg:space-y-5 pr-8 sm:pr-10 lg:pr-4 pb-2 lg:pb-0"
        >
          <p
            className="font-mono uppercase text-[11px] tracking-[0.18em] opacity-55 tabular-nums"
            style={{ color: slide.textHex }}
          >
            {slide.eyebrow}
          </p>

          <h1
            className="rfx-onboarding-title font-sans font-semibold tracking-[-0.035em] leading-[1.06]"
            style={{
              color: slide.textHex,
              textWrap: 'balance',
              fontSize: 'clamp(1.65rem, 3.8vw, 3.4rem)',
            }}
          >
            {slide.title}
          </h1>

          <p
            className="font-sans text-[14.5px] sm:text-[15.5px] lg:text-[16.5px] leading-[1.6] max-w-[40ch]"
            style={{ color: slide.mutedTextHex }}
          >
            {slide.subtitle}
          </p>

          {isLastSlide && slide.ctaLabel && (
            <div className="pt-2 sm:pt-3">
              <button
                type="button"
                data-onboarding-interactive="true"
                data-testid={isOverlay ? undefined : 'liquid-onboarding-cta'}
                tabIndex={isOverlay ? -1 : 0}
                onClick={(e) => {
                  e.stopPropagation();
                  onFinishToLogin(e);
                }}
                className="group h-12 min-h-[48px] px-7 rounded-full bg-[#F5F7FA] hover:bg-white text-[#080A0D] font-sans font-medium text-[14.5px] tracking-[-0.01em] inline-flex items-center justify-center gap-2.5 active:scale-[0.985] transition-all duration-200 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[#050608]"
              >
                <span>{slide.ctaLabel}</span>
                <ArrowRight
                  className="w-4 h-4 transition-transform duration-200 ease-out group-hover:translate-x-[3px]"
                  aria-hidden="true"
                />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Footer: 4-dot morphing pill indicator bottom-left + subtle swipe hint */}
      <footer className="rfx-onboarding-footer relative z-20 w-full max-w-[1280px] mx-auto flex items-center justify-between gap-4 pl-[max(1.5rem,env(safe-area-inset-left))] pr-[max(3.5rem,env(safe-area-inset-right))] sm:px-10 lg:px-12 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-2">
        <div
          className="flex items-center gap-1"
          role="tablist"
          aria-label="Langkah onboarding"
        >
          {Array.from({ length: totalSlides }).map((_, idx) => {
            const active = idx === slideIndex;
            const dotBg = active
              ? isLight
                ? 'bg-[#101318]'
                : 'bg-[#F5F7FA]'
              : isLight
                ? 'bg-[#101318]/22 hover:bg-[#101318]/42'
                : 'bg-white/22 hover:bg-white/44';

            return (
              <button
                key={idx}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={`Slide ${idx + 1} dari ${totalSlides}`}
                data-onboarding-interactive="true"
                tabIndex={isOverlay ? -1 : 0}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectSlide(idx);
                }}
                className="min-h-[36px] min-w-[20px] px-1 inline-flex items-center justify-center cursor-pointer focus-visible:outline-none"
              >
                <span
                  className={`block h-[6px] rounded-full transition-all duration-300 ease-out ${
                    active ? 'w-6' : 'w-[6px]'
                  } ${dotBg}`}
                />
              </button>
            );
          })}
        </div>

        {!isLastSlide && (
          <p
            className="text-[12px] sm:text-[13px] font-medium tracking-[0.005em] whitespace-nowrap truncate opacity-75"
            style={{ color: slide.mutedTextHex }}
          >
            Geser dari kanan untuk lanjut
          </p>
        )}
      </footer>
    </div>
  );
};
