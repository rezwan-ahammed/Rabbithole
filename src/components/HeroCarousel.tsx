import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Info, Play, Plus, Check } from 'lucide-react';
import type { HeroSlide } from '../types/stream.ts';
import { MediaPoster } from './MediaPoster.tsx';

interface HeroCarouselProps {
  slides: HeroSlide[];
  onPlaySlide: (slide: HeroSlide) => void;
  onInspectSlide: (slide: HeroSlide) => void;
  isInMyList: (id: string) => boolean;
  onToggleMyList: (slide: HeroSlide) => void;
}

export function HeroCarousel({
  slides,
  onPlaySlide,
  onInspectSlide,
  isInMyList,
  onToggleMyList,
}: HeroCarouselProps) {
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (slides.length <= 1) return;
    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % slides.length);
    }, 8000);
    return () => clearInterval(timer);
  }, [slides.length]);

  if (slides.length === 0) return null;

  const current = slides[activeIndex % slides.length];
  const saved = isInMyList(current.id);

  return (
    <section
      className="relative overflow-hidden border-b border-slate-800/80 bg-[#0d0f25]"
      aria-label="Featured live channels and series"
    >
      <div className="relative min-h-[470px] w-full sm:h-[490px] lg:h-[540px]">
        <div className="absolute inset-0">
          <MediaPoster
            src={current.bannerImage}
            fallbackSrc={current.fallbackImage}
            alt={current.title}
            loading="eager"
            className="h-full w-full object-cover object-center transition-opacity duration-500"
          />
        </div>

        {/* Editorial Scrim Overlays for >= 4.5:1 Contrast */}
        <div className="absolute inset-0 bg-gradient-to-r from-[#0d0f25] via-[#0d0f25]/85 to-[#0d0f25]/35" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0d0f25] via-[#0d0f25]/40 to-[#0d0f25]/35" />

        <div className="relative z-10 mx-auto flex min-h-[470px] max-w-7xl flex-col justify-end px-4 pt-8 pb-8 sm:h-full sm:min-h-0 sm:px-6 sm:pt-0 sm:pb-12 lg:px-8">
          <div className="flex flex-col justify-between gap-8 lg:flex-row lg:items-end">
            {/* Hero Foreground Copy */}
            <div className="max-w-2xl space-y-4">
              <div className="flex flex-wrap items-center gap-2.5 text-xs font-semibold tracking-wider uppercase sm:text-sm">
                {current.isLive ? (
                  <span className="inline-flex items-center gap-1.5 text-[#ff5a5f]">
                    <span className="h-2 w-2 rounded-full bg-[#e71f28]" />
                    LIVE NOW
                  </span>
                ) : (
                  <span className="text-[#f45e11]">FEATURED SERIES</span>
                )}
                <span className="text-slate-500">/</span>
                <span className="text-slate-300">{current.subtitle}</span>
              </div>

              <h1 className="font-display text-3xl leading-[1.08] font-extrabold tracking-tight text-white sm:text-5xl">
                {current.title}
              </h1>

              <p className="text-xs font-medium text-slate-300 sm:text-sm">
                {current.metaLine}
              </p>

              <p className="line-clamp-2 max-w-xl text-sm leading-relaxed text-slate-300 sm:text-base">
                {current.synopsis}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onPlaySlide(current)}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#f45e11] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#f7671d]"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>{current.isLive ? 'Watch Live Stream' : 'Play Highlights'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onInspectSlide(current)}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-600/80 bg-[#161b38]/85 px-4 py-2.5 text-sm font-semibold text-slate-100 transition-colors hover:border-slate-400 hover:bg-[#1e293b]"
                >
                  <Info className="h-4 w-4" />
                  <span>Match Details</span>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleMyList(current)}
                  aria-label={saved ? 'Remove from My List' : 'Add to My List'}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0d0f25]/80 px-3.5 py-2.5 text-sm font-medium text-slate-200 transition-colors hover:border-slate-500 hover:text-white"
                >
                  {saved ? <Check className="h-4 w-4 text-[#f45e11]" /> : <Plus className="h-4 w-4" />}
                  <span>{saved ? 'Saved' : 'My List'}</span>
                </button>
              </div>
            </div>

            {/* Slide Switcher Rail */}
            {slides.length > 1 && (
              <div className="flex flex-col items-start gap-2.5 lg:items-end">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setActiveIndex((prev) => (prev - 1 + slides.length) % slides.length)
                    }
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-[#161b38]/85 text-slate-200 hover:border-[#f45e11] hover:text-white"
                    aria-label="Previous slide"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="font-mono text-xs text-slate-300 tabular-nums">
                    0{activeIndex + 1} / 0{slides.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveIndex((prev) => (prev + 1) % slides.length)}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-[#161b38]/85 text-slate-200 hover:border-[#f45e11] hover:text-white"
                    aria-label="Next slide"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex items-center gap-2.5">
                  {slides.map((slide, idx) => {
                    const selected = idx === activeIndex;
                    return (
                      <button
                        key={slide.id}
                        type="button"
                        onClick={() => setActiveIndex(idx)}
                        aria-label={`Show ${slide.title}`}
                        className={`group relative h-14 w-24 overflow-hidden rounded-lg border transition-all sm:h-16 sm:w-28 ${
                          selected
                            ? 'border-[#f45e11] ring-2 ring-[#f45e11]/40'
                            : 'border-slate-700/80 opacity-65 hover:opacity-100'
                        }`}
                      >
                        <MediaPoster
                          src={slide.thumbImage}
                          fallbackSrc={slide.fallbackImage}
                          alt={slide.title}
                          loading="eager"
                          className="h-full w-full object-cover"
                        />
                        <span className="absolute inset-x-0 bottom-0 truncate bg-[#0d0f25]/85 px-1.5 py-0.5 text-[10px] font-medium text-white">
                          {slide.isLive ? 'LIVE' : slide.title}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
