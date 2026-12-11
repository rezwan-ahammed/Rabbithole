import { useState } from 'react';
import {
  CheckCircle2,
  FileCode2,
  Globe,
  Link2,
  Play,
  Radio,
  RefreshCw,
} from 'lucide-react';
import type { CatalogResponse, ChannelItem } from '../types/stream.ts';
import type { ParsedExtractionResult } from '../lib/rabbitholeParser.ts';

interface StreamLoaderViewProps {
  catalog: CatalogResponse;
  onCatalogUpdated: (nextCatalog: CatalogResponse) => void;
  onPlayStreamUrl: (url: string, title: string, isLive?: boolean) => void;
  onPlayChannel: (channel: ChannelItem) => void;
}

const SAMPLE_RSC_SNIPPET = `23:01:02 load https://www.rabbitholebd.com/live/38
self.__next_f.push([1,"{\\"channelId\\":38,\\"channelName\\":\\"Bangladesh VS South Africa | LIVE\\",\\"description\\":\\"Series: Bangladesh tour of South Africa 2026\\",\\"primaryUrl\\":\\"https://rro-mnc.mydex.tv/bpk-tv/202/default/index.m3u8\\",\\"broadcastingStatus\\":\\"NOW\\"}"])
self.__next_f.push([1,"{\\"seriesId\\":125,\\"seriesName\\":\\"Bangladesh tour of South Africa, 2017\\",\\"trailerTranscodedURL\\":\\"https://rro-mnc.mydex.tv/bpk-vod/rro-mnc/default/series-trailerTranscodedURL-125-1788955073131/series-trailerTranscodedURL-125-1788955073131/index.m3u8\\"}"])`;

export function StreamLoaderView({
  catalog,
  onCatalogUpdated,
  onPlayStreamUrl,
  onPlayChannel,
}: StreamLoaderViewProps) {
  const [syncing, setSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState<string>('');
  const [sourceUrl, setSourceUrl] = useState('https://www.rabbitholebd.com/live/38');
  const [rawContent, setRawContent] = useState('');
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState('');
  const [parsedResult, setParsedResult] = useState<ParsedExtractionResult | null>(null);

  const handleSyncLive = async () => {
    setSyncing(true);
    setSyncStatus('');
    try {
      const resp = await fetch('/api/sync-rabbithole', { method: 'POST' });
      const data = await resp.json();
      if (data?.catalog) {
        onCatalogUpdated(data.catalog);
        setSyncStatus(
          data.liveSuccess
            ? `Synced ${data.fetchedCount} live Rabbithole pages (${data.catalog.discoveredStreams.length} stream URLs ready).`
            : 'Live upstream unreachable; loaded curated snapshot streams.'
        );
      }
    } catch {
      setSyncStatus('Could not reach sync endpoint.');
    } finally {
      setSyncing(false);
    }
  };

  const handleParseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setParsing(true);
    setParseError('');
    try {
      const resp = await fetch('/api/parse-source', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceUrl: sourceUrl.trim(),
          rawContent: rawContent.trim(),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setParseError(data?.error || 'Failed to parse source.');
      } else {
        setParsedResult(data.extracted);
        if (data.directStreamUrl && /\.m3u8|\.mp4/i.test(sourceUrl.trim()) && !rawContent.trim()) {
          onPlayStreamUrl(data.directStreamUrl, 'Direct Loaded Stream', true);
        }
      }
    } catch {
      setParseError('Network error while extracting stream URLs.');
    } finally {
      setParsing(false);
    }
  };

  return (
    <section className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-800 pb-6 md:flex-row md:items-end">
        <div>
          <p className="text-xs font-semibold tracking-wider text-[#f45e11] uppercase">
            Dynamic Feed &amp; Stream Extractor
          </p>
          <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
            Load Matches &amp; Live Streams
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-300">
            Sync live schedules directly from Rabbithole pages, paste a channel URL or{' '}
            <span className="font-mono text-slate-200">.m3u8</span> playlist, or paste raw HTML /
            browser network logs to extract playable streams immediately.
          </p>
        </div>

        <button
          type="button"
          onClick={handleSyncLive}
          disabled={syncing}
          className="inline-flex items-center gap-2 rounded-lg bg-[#f45e11] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#f7671d] disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
          <span>{syncing ? 'Syncing Live Feed...' : 'Sync Rabbithole Live Feed'}</span>
        </button>
      </div>

      {syncStatus && (
        <div className="flex items-center gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
          <CheckCircle2 className="h-4 w-4 flex-none text-emerald-400" />
          <span>{syncStatus}</span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Form Column */}
        <form
          onSubmit={handleParseSubmit}
          className="space-y-5 rounded-xl border border-slate-800 bg-[#161b38] p-5 sm:p-6 lg:col-span-7"
        >
          <div>
            <label
              htmlFor="source-url-input"
              className="mb-1.5 flex items-center gap-2 text-sm font-semibold text-white"
            >
              <Globe className="h-4 w-4 text-[#f45e11]" />
              <span>Rabbithole Page URL or Direct .m3u8 Stream Link</span>
            </label>
            <input
              id="source-url-input"
              type="url"
              value={sourceUrl}
              onChange={(e) => setSourceUrl(e.target.value)}
              placeholder="https://www.rabbitholebd.com/live/38 or https://.../index.m3u8"
              className="w-full rounded-lg border border-slate-700 bg-[#0d0f25] px-3.5 py-2.5 font-mono text-xs text-white placeholder-slate-500 focus:border-[#f45e11] focus:outline-none sm:text-sm"
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="raw-html-input"
                className="flex items-center gap-2 text-sm font-semibold text-white"
              >
                <FileCode2 className="h-4 w-4 text-[#f45e11]" />
                <span>Paste Page HTML or Browser Request Log (Optional)</span>
              </label>
              <button
                type="button"
                onClick={() => setRawContent(SAMPLE_RSC_SNIPPET)}
                className="text-xs font-semibold text-[#f45e11] hover:text-[#f7671d]"
              >
                Load Sample Snippet
              </button>
            </div>
            <textarea
              id="raw-html-input"
              rows={6}
              value={rawContent}
              onChange={(e) => setRawContent(e.target.value)}
              placeholder="Paste HTML source (self.__next_f.push) or Via/Chrome request logs to extract channel streams and VOD trailers..."
              className="w-full rounded-lg border border-slate-700 bg-[#0d0f25] p-3.5 font-mono text-xs text-slate-200 placeholder-slate-500 focus:border-[#f45e11] focus:outline-none"
            />
          </div>

          {parseError && (
            <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
              {parseError}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={parsing}
              className="inline-flex items-center gap-2 rounded-lg bg-[#f45e11] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#f7671d] disabled:opacity-60"
            >
              <Link2 className="h-4 w-4" />
              <span>{parsing ? 'Extracting...' : 'Extract & Load Streams'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setRawContent('');
                setParsedResult(null);
                setParseError('');
              }}
              className="rounded-lg border border-slate-700 bg-[#0d0f25] px-4 py-2.5 text-sm font-medium text-slate-300 hover:border-slate-500 hover:text-white"
            >
              Clear
            </button>
          </div>
        </form>

        {/* Extracted & Active Streams Column */}
        <div className="space-y-5 lg:col-span-5">
          {parsedResult && (
            <div className="rounded-xl border border-[#f45e11]/40 bg-[#161b38] p-5">
              <h2 className="font-display text-base font-bold text-white">
                Extracted Results ({parsedResult.m3u8Urls.length} Streams ·{' '}
                {parsedResult.channels.length} Channels)
              </h2>
              <div className="mt-3 space-y-2.5">
                {parsedResult.channels.map((ch) => (
                  <div
                    key={ch.channelId}
                    className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#0d0f25] p-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-white">{ch.channelName}</p>
                      <p className="break-all font-mono text-[11px] text-slate-400">
                        {ch.primaryUrl}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onPlayStreamUrl(ch.primaryUrl, ch.channelName, true)}
                      className="inline-flex flex-none items-center gap-1 rounded-lg bg-[#f45e11] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#f7671d]"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      <span>Watch</span>
                    </button>
                  </div>
                ))}

                {parsedResult.m3u8Urls.map((url) => (
                  <div
                    key={url}
                    className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#0d0f25] p-3"
                  >
                    <span className="break-all font-mono text-xs text-slate-200">{url}</span>
                    <button
                      type="button"
                      onClick={() =>
                        onPlayStreamUrl(url, 'Extracted HLS Stream', url.includes('bpk-tv'))
                      }
                      className="inline-flex flex-none items-center gap-1 rounded-lg bg-[#f45e11] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#f7671d]"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      <span>Play</span>
                    </button>
                  </div>
                ))}

                {parsedResult.m3u8Urls.length === 0 && parsedResult.channels.length === 0 && (
                  <p className="text-xs text-slate-400">
                    No .m3u8 stream URLs found in that input. Found {parsedResult.pageUrls.length}{' '}
                    page URLs.
                  </p>
                )}
              </div>
            </div>
          )}

          <div className="rounded-xl border border-slate-800 bg-[#161b38] p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-2 font-display text-base font-bold text-white">
                <Radio className="h-4 w-4 text-[#e71f28]" />
                <span>Active Catalog Streams</span>
              </h2>
              <span className="font-mono text-xs text-slate-400">
                {catalog.source === 'live-sync' ? 'Live Synced' : 'Snapshot Loaded'}
              </span>
            </div>

            <div className="space-y-2.5">
              {catalog.channels.map((ch) => (
                <div
                  key={ch.channelId}
                  className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#0d0f25] p-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-white">{ch.channelName}</p>
                    <p className="break-all font-mono text-[11px] text-slate-400">{ch.primaryUrl}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onPlayChannel(ch)}
                    className="inline-flex flex-none items-center gap-1 rounded-lg bg-[#f45e11] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#f7671d]"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span>Watch</span>
                  </button>
                </div>
              ))}

              {catalog.discoveredStreams.map((url) => {
                const matchingChannel = catalog.channels.find((c) => c.primaryUrl === url);
                return (
                  <div
                    key={url}
                    className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#0d0f25] p-3"
                  >
                    <span className="break-all font-mono text-[11px] text-slate-300">{url}</span>
                    <button
                      type="button"
                      onClick={() => {
                        if (matchingChannel) {
                          onPlayChannel(matchingChannel);
                          return;
                        }
                        onPlayStreamUrl(
                          url,
                          url.includes('bpk-tv')
                            ? 'Channel 38 Live Feed'
                            : 'SA Tour 2017 HLS Trailer',
                          url.includes('bpk-tv')
                        );
                      }}
                      className="flex-none text-xs font-semibold text-[#f45e11] hover:text-[#f7671d]"
                    >
                      Play Feed
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
