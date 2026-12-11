import { Play, X } from 'lucide-react';
import type { SeriesItem, VodItem } from '../types/stream.ts';
import { MediaPoster } from './MediaPoster.tsx';

interface SeriesModalProps {
  series: SeriesItem | null;
  onClose: () => void;
  onPlayEpisode: (episode: VodItem) => void;
  onPlayTrailer: (series: SeriesItem) => void;
}

export function SeriesModal({
  series,
  onClose,
  onPlayEpisode,
  onPlayTrailer,
}: SeriesModalProps) {
  if (!series) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#050714]/85 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="series-modal-title"
    >
      <div className="relative max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-700 bg-[#0d0f25] shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close series details"
          className="absolute top-4 right-4 z-20 flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700 bg-[#0d0f25]/85 text-slate-200 hover:border-[#f45e11] hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="relative h-56 w-full overflow-hidden sm:h-72">
          <MediaPoster
            src={series.bannerUrl}
            fallbackSrc={series.fallbackImage}
            alt={series.seriesName}
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0d0f25] via-[#0d0f25]/45 to-transparent" />
          <div className="absolute right-6 bottom-5 left-6">
            <p className="text-xs font-semibold tracking-wider text-[#f45e11] uppercase">
              {series.category} · {series.genre} · {series.releaseYear}
            </p>
            <h2
              id="series-modal-title"
              className="mt-1 font-display text-2xl font-extrabold text-white sm:text-3xl"
            >
              {series.seriesName}
            </h2>
          </div>
        </div>

        <div className="space-y-6 p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="max-w-xl text-sm leading-relaxed text-slate-300">{series.synopsis}</p>
            <button
              type="button"
              onClick={() => onPlayTrailer(series)}
              className="inline-flex items-center gap-2 rounded-lg bg-[#f45e11] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#f7671d]"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>Play Series Stream</span>
            </button>
          </div>

          {series.episodes.length > 0 && (
            <div className="space-y-3">
              <h3 className="font-display text-sm font-bold tracking-wide text-slate-300 uppercase">
                Matches &amp; Episodes ({series.episodes.length})
              </h3>
              <div className="divide-y divide-slate-800 rounded-xl border border-slate-800 bg-[#161b38]">
                {series.episodes.map((ep, idx) => (
                  <button
                    key={ep.vodId}
                    type="button"
                    onClick={() => onPlayEpisode(ep)}
                    className="flex w-full items-center justify-between gap-4 p-3.5 text-left transition-colors hover:bg-[#1e293b]"
                  >
                    <div className="flex min-w-0 items-center gap-3.5">
                      <span className="font-mono text-xs text-slate-500 tabular-nums">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-white">{ep.shortTitle}</p>
                        <p className="truncate text-xs text-slate-400">
                          {[ep.scoreSummary, ep.matchDate, ep.synopsis].filter(Boolean).join(' · ')}
                        </p>
                      </div>
                    </div>
                    <span className="inline-flex flex-none items-center gap-1 rounded-lg border border-slate-700 bg-[#0d0f25] px-2.5 py-1.5 text-xs font-semibold text-[#f45e11]">
                      <Play className="h-3 w-3 fill-current" />
                      <span>Watch</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
