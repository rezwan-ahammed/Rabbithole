import { useState } from 'react';
import { HelpCircle, Radio, X } from 'lucide-react';
import type { NavTab } from '../types/stream.ts';

interface FooterProps {
  onSelectTab: (tab: NavTab) => void;
}

export function Footer({ onSelectTab }: FooterProps) {
  const [guideOpen, setGuideOpen] = useState(false);

  return (
    <>
      <footer className="mt-16 border-t border-slate-800/90 bg-[#090b1d]">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-4 py-10 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded bg-[#f45e11] text-white">
                <Radio className="h-3.5 w-3.5" />
              </span>
              <span className="font-display text-base font-extrabold tracking-tight text-white">
                RABBITHOLE<span className="text-[#f45e11]">.</span>
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Live cricket broadcasting, series highlights &amp; HLS stream loader.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-xs font-medium text-slate-300">
            <button type="button" onClick={() => onSelectTab('home')} className="hover:text-white">
              Home
            </button>
            <button type="button" onClick={() => onSelectTab('live')} className="hover:text-white">
              Live TV
            </button>
            <button type="button" onClick={() => onSelectTab('sports')} className="hover:text-white">
              Cricket
            </button>
            <button type="button" onClick={() => onSelectTab('drama')} className="hover:text-white">
              Drama
            </button>
            <button type="button" onClick={() => onSelectTab('loader')} className="hover:text-white">
              Stream Loader
            </button>
            <button
              type="button"
              onClick={() => setGuideOpen(true)}
              className="inline-flex items-center gap-1 text-[#f45e11] hover:text-[#f7671d]"
            >
              <HelpCircle className="h-3.5 w-3.5" />
              <span>Playback Guide</span>
            </button>
          </div>
        </div>
      </footer>

      {guideOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#050714]/85 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="playback-guide-title"
        >
          <div className="relative w-full max-w-lg rounded-2xl border border-slate-700 bg-[#0d0f25] p-6 shadow-2xl">
            <button
              type="button"
              onClick={() => setGuideOpen(false)}
              aria-label="Close playback guide"
              className="absolute top-4 right-4 flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-[#161b38] text-slate-300 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
            <h2 id="playback-guide-title" className="font-display text-lg font-bold text-white">
              HLS Playback &amp; Stream Loader Guide
            </h2>
            <ul className="mt-4 space-y-3 text-sm text-slate-300">
              <li>
                <strong className="text-white">Proxy HLS:</strong> Fetches{' '}
                <span className="font-mono text-xs">.m3u8</span> playlists and video segments
                through our server proxy with Rabbithole Referer headers to bypass browser CORS.
              </li>
              <li>
                <strong className="text-white">Direct HLS:</strong> Connects straight from your
                browser to the CDN. Use this if the CDN restricts cloud datacenter IPs but allows
                your local network IP.
              </li>
              <li>
                <strong className="text-white">Stream Loader:</strong> Paste any Rabbithole live
                URL, <span className="font-mono text-xs">.m3u8</span> link, or raw HTML/network
                log to extract and play feeds immediately.
              </li>
            </ul>
          </div>
        </div>
      )}
    </>
  );
}
