import { useRef } from 'react';
import { ChevronLeft, ChevronRight, Play, Plus, Check } from 'lucide-react';
import type { CatalogSection, VodItem } from '../types/stream.ts';
import { MediaPoster } from './MediaPoster.tsx';

interface CatalogSectionRowProps {
  section: CatalogSection;
  onPlayItem: (item: VodItem) => void;
  onSeeAll: (section: CatalogSection) => void;
  isInMyList: (id: string) => boolean;
  onToggleMyList: (item: VodItem) => void;
}

export function CatalogSectionRow({
  section,
  onPlayItem,
  onSeeAll,
  isInMyList,
  onToggleMyList,
}: CatalogSectionRowProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const isVertical = section.layout === 'vertical';

  const scrollByAmount = (direction: 'left' | 'right') => {
    if (!scrollRef.current) return;
    const distance = direction === 'left' ? -560 : 560;
    scrollRef.current.scrollBy({ left: distance, behavior: 'smooth' });
  };

  if (section.items.length === 0) return null;

  return (
    <section className="space-y-4" aria-labelledby={`section-${section.id}`}>
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2
            id={`section-${section.id}`}
            className="font-display text-xl font-bold tracking-tight text-white sm:text-2xl"
          >
            {section.title}
          </h2>
          <p className="mt-0.5 text-xs text-slate-400 sm:text-sm">{section.subtitle}</p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => scrollByAmount('left')}
            className="hidden h-8 w-8 items-center justify-center rounded-lg border border-slate-700/80 bg-[#161b38] text-slate-300 hover:border-slate-500 hover:text-white sm:flex"
            aria-label={`Scroll ${section.title} left`}
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => scrollByAmount('right')}
            className="hidden h-8 w-8 items-center justify-center rounded-lg border border-slate-700/80 bg-[#161b38] text-slate-300 hover:border-slate-500 hover:text-white sm:flex"
            aria-label={`Scroll ${section.title} right`}
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onSeeAll(section)}
            className="text-xs font-semibold tracking-wide text-[#f45e11] uppercase hover:text-[#f7671d] sm:ml-2 sm:text-sm"
          >
            See All
          </button>
        </div>
      </div>

      <div
        ref={scrollRef}
        className="carousel-scroll flex gap-4 overflow-x-auto pb-3"
      >
        {section.items.map((item) => {
          const itemKey = `vod-${item.vodId}`;
          const saved = isInMyList(itemKey);
          return (
            <article
              key={item.vodId}
              className={`group flex-none overflow-hidden rounded-xl border border-slate-800 bg-[#161b38] transition-all hover:border-[#f45e11]/70 ${
                isVertical ? 'w-44 sm:w-52' : 'w-64 sm:w-72'
              }`}
            >
              <div
                className={`relative overflow-hidden bg-[#0d0f25] ${
                  isVertical ? 'aspect-[2/3]' : 'aspect-[16/10]'
                }`}
              >
                <MediaPoster
                  src={item.posterImage}
                  fallbackSrc={item.fallbackImage}
                  alt={item.vodName}
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0d0f25] via-transparent to-transparent opacity-80" />

                <button
                  type="button"
                  onClick={() => onPlayItem(item)}
                  aria-label={`Play ${item.vodName}`}
                  className="absolute inset-0 flex items-center justify-center bg-[#0d0f25]/35 opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100"
                >
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#f45e11] text-white shadow-lg">
                    <Play className="ml-0.5 h-5 w-5 fill-current" />
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleMyList(item)}
                  aria-label={saved ? `Remove ${item.shortTitle} from My List` : `Save ${item.shortTitle}`}
                  className="absolute top-2.5 right-2.5 z-10 flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700/80 bg-[#0d0f25]/85 text-slate-200 transition-colors hover:border-[#f45e11] hover:text-white"
                >
                  {saved ? (
                    <Check className="h-4 w-4 text-[#f45e11]" />
                  ) : (
                    <Plus className="h-4 w-4" />
                  )}
                </button>
              </div>

              <button
                type="button"
                onClick={() => onPlayItem(item)}
                className="block w-full p-3.5 text-left"
              >
                <h3 className="line-clamp-1 font-display text-sm font-semibold text-white group-hover:text-[#f45e11]">
                  {item.shortTitle}
                </h3>
                <p className="mt-1 line-clamp-1 text-xs text-slate-400">
                  {[item.scoreSummary, item.matchDate || item.releaseYear, item.genre]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </button>
            </article>
          );
        })}
      </div>
    </section>
  );
}
