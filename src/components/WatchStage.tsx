import { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  ArrowLeft,
  Check,
  Copy,
  Film,
  Info,
  KeyRound,
  Link2,
  Pause,
  Play,
  Plus,
  Radio,
  RefreshCw,
  ShieldAlert,
  Sliders,
  X,
} from 'lucide-react';
import type {
  ChannelItem,
  PlayableSelection,
  PlaybackMode,
  SeriesItem,
  VodItem,
} from '../types/stream.ts';
import { buildProxyStreamUrl, isSafeHttpUrl } from '../lib/rabbitholeParser.ts';
import { MediaPoster } from './MediaPoster.tsx';
import type { AuthSessionState } from './AuthModal.tsx';

interface WatchStageProps {
  selection: PlayableSelection;
  channels: ChannelItem[];
  relatedSeries?: SeriesItem;
  discoveredStreams: string[];
  authSession: AuthSessionState;
  onOpenAuth: () => void;
  onClose: () => void;
  onSelectChannel: (channel: ChannelItem) => void;
  onSelectVod: (vod: VodItem) => void;
  onLoadCustomStream: (url: string, title?: string) => void;
  isInMyList: (id: string) => boolean;
  onToggleMyList: () => void;
}

export function WatchStage({
  selection,
  channels,
  relatedSeries,
  discoveredStreams,
  authSession,
  onOpenAuth,
  onClose,
  onSelectChannel,
  onSelectVod,
  onLoadCustomStream,
  isInMyList,
  onToggleMyList,
}: WatchStageProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);

  const [mode, setMode] = useState<PlaybackMode>('proxy');
  const [status, setStatus] = useState<'loading' | 'playing' | 'error' | 'preview'>('loading');
  const [previewPlaying, setPreviewPlaying] = useState(true);
  const [errorTitle, setErrorTitle] = useState<string>('Stream Temporarily Unavailable');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [requiresAuth, setRequiresAuth] = useState<boolean>(false);
  const [levels, setLevels] = useState<{ index: number; label: string }[]>([]);
  const [currentLevel, setCurrentLevel] = useState<number>(-1);
  const [customUrlInput, setCustomUrlInput] = useState('');
  const [customUrlError, setCustomUrlError] = useState('');
  const [showCustomBar, setShowCustomBar] = useState(false);
  const [resolvedUrlDisplay, setResolvedUrlDisplay] = useState(selection.streamUrl);
  const [copied, setCopied] = useState(false);
  const [corsNotice, setCorsNotice] = useState('');

  useEffect(() => {
    setCustomUrlInput('');
    setCustomUrlError('');
    setResolvedUrlDisplay(selection.streamUrl);
    setMode('proxy');
    setErrorMessage('');
    setRequiresAuth(false);
    setCorsNotice('');
  }, [selection.id, selection.streamUrl]);

  useEffect(() => {
    if (mode === 'preview') {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      setStatus('preview');
      setPreviewPlaying(true);
      setErrorMessage('');
      setLevels([]);
      return;
    }

    const video = videoRef.current;
    if (!video) return;

    let cancelled = false;
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    setLevels([]);
    setCurrentLevel(-1);
    setErrorMessage('');
    setRequiresAuth(false);

    const rawUrl = selection.streamUrl;
    if (!rawUrl || !isSafeHttpUrl(rawUrl)) {
      setStatus('error');
      setErrorTitle('Invalid Stream URL');
      setErrorMessage('No valid stream URL configured for this item.');
      return;
    }

    const startHlsPlayback = async () => {
      setStatus('loading');
      let targetStreamUrl = rawUrl;

      // Step 1: Dynamically request a fresh ?hdnts= signed stream URL from Rabbithole
      // whenever the URL is unsigned (even for custom/extracted streams without explicit resolveTarget).
      let preResolvedFallbackUrl: string | undefined;
      if (!/[?&](?:hdnts|Policy|Signature)=/i.test(rawUrl)) {
        try {
          const resolveRes = await fetch('/api/resolve-stream', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({
              ...(selection.resolveTarget || {}),
              streamUrl: rawUrl,
            }),
          });
          const resolved = (await resolveRes.json()) as {
            ok?: boolean;
            signedUrl?: string;
            requiresAuth?: boolean;
            message?: string;
            fallbackSignedUrl?: string;
          };
          if (cancelled) return;

          if (resolved.fallbackSignedUrl) {
            preResolvedFallbackUrl = resolved.fallbackSignedUrl;
          }

          if (resolved.ok && resolved.signedUrl) {
            targetStreamUrl = resolved.signedUrl;
            setResolvedUrlDisplay(resolved.signedUrl);
          } else if (resolved.fallbackSignedUrl) {
            targetStreamUrl = resolved.fallbackSignedUrl;
            setResolvedUrlDisplay(resolved.fallbackSignedUrl);
          } else if (resolved.requiresAuth) {
            setStatus('error');
            setRequiresAuth(true);
            setErrorTitle('Stream Unavailable');
            setErrorMessage(
              'Upstream stream requires an active signed token or custom stream URL.'
            );
            return;
          }
        } catch {
          // Fall through to stream-check
        }
      }

      if (cancelled) return;

      // Step 2: Preflight stream reachability (and CORS header permission when in Direct HLS mode)
      try {
        const checkRes = await fetch(
          `/api/stream-check?url=${encodeURIComponent(targetStreamUrl)}&mode=${mode}`
        );
        const checkData = (await checkRes.json()) as {
          ok?: boolean;
          status?: number;
          corsAllowed?: boolean;
          reason?: string;
        };
        if (cancelled) return;

        if (mode === 'direct') {
          if (!checkData?.ok || !checkData?.corsAllowed) {
            setCorsNotice(
              'Direct browser playback was blocked by the CDN CORS policy on this domain — automatically switched back to Proxy HLS.'
            );
            setMode('proxy');
            return;
          }
        } else if (!checkData?.ok) {
          // If an unsigned/expired Rabbithole CDN link returned 403, try playing the free official HLS fallback
          if (checkData?.status === 403 && /rro-mnc\.mydex\.tv/i.test(targetStreamUrl)) {
            const fallbackUrl =
              preResolvedFallbackUrl ||
              (await fetch('/api/resolve-stream', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify({
                  playerContentId: 125,
                  playerContentType: 'series',
                  trailer: 1,
                }),
              })
                .then((r) => (r.ok ? r.json() : null))
                .then((d: { ok?: boolean; signedUrl?: string } | null) =>
                  d?.ok ? d.signedUrl : undefined
                )
                .catch(() => undefined));

            if (cancelled) return;
            if (fallbackUrl) {
              targetStreamUrl = fallbackUrl;
              setResolvedUrlDisplay(fallbackUrl);
            } else {
              setStatus('error');
              setErrorTitle('Upstream Stream Unavailable');
              setErrorMessage(
                checkData?.reason ||
                  'Upstream CDN returned HTTP 403. Try Proxy HLS or Broadcast Preview.'
              );
              return;
            }
          } else {
            setStatus('error');
            setErrorTitle('Upstream Stream Unavailable');
            setErrorMessage(
              checkData?.reason ||
                'Upstream CDN returned HTTP 403 (missing or expired ?hdnts= token).'
            );
            return;
          }
        }
      } catch {
        if (cancelled) return;
        if (mode === 'direct') {
          setCorsNotice(
            'Direct browser playback could not pass CORS preflight — automatically switched back to Proxy HLS.'
          );
          setMode('proxy');
          return;
        }
        setStatus('error');
        setErrorTitle('Preflight Connection Error');
        setErrorMessage('Could not reach stream preflight endpoint.');
        return;
      }

      if (cancelled) return;

      const effectiveUrl = mode === 'proxy' ? buildProxyStreamUrl(targetStreamUrl) : targetStreamUrl;
      const isMp4 = /\.mp4(\?|$)/i.test(targetStreamUrl);

      if (isMp4) {
        video.src = effectiveUrl;
        video.oncanplay = () => {
          if (!cancelled) setStatus('playing');
        };
        video.onerror = () => {
          if (!cancelled) {
            setStatus('error');
            setErrorTitle('MP4 Playback Failed');
            setErrorMessage('Could not load MP4 stream.');
          }
        };
        void video.play().catch(() => {});
        return;
      }

      if (Hls.isSupported()) {
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: selection.isLive,
          backBufferLength: 30,
        });
        hlsRef.current = hls;

        hls.on(Hls.Events.MANIFEST_PARSED, (_evt, data) => {
          if (cancelled) return;
          const mapped = data.levels.map((lvl, idx) => ({
            index: idx,
            label: lvl.height ? `${lvl.height}p` : `${Math.round((lvl.bitrate || 0) / 1000)} kbps`,
          }));
          setLevels(mapped);
          setStatus('playing');
          void video.play().catch(() => {});
        });

        hls.on(Hls.Events.ERROR, (_evt, data) => {
          if (cancelled || !data.fatal) return;
          const code = data.response?.code;
          if (mode === 'direct' && !code) {
            hls.destroy();
            hlsRef.current = null;
            setCorsNotice(
              'Direct browser playback was blocked by the CDN CORS policy — automatically switched back to Proxy HLS.'
            );
            setMode('proxy');
            return;
          }
          setErrorTitle('HLS Playback Error');
          if (code === 403) {
            setErrorMessage(
              'CDN returned HTTP 403 (token expired or missing ?hdnts= signature). Sign in with Rabbithole OTP or paste a freshly signed .m3u8 URL.'
            );
          } else if (code) {
            setErrorMessage(`Stream server returned HTTP ${code}.`);
          } else {
            setErrorMessage(
              mode === 'direct'
                ? 'Direct browser playback was blocked by CORS. Switch back to Proxy HLS.'
                : 'Could not load HLS segments from upstream.'
            );
          }
          setStatus('error');
        });

        hls.loadSource(effectiveUrl);
        hls.attachMedia(video);
        return;
      }

      if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = effectiveUrl;
        video.onloadedmetadata = () => {
          if (!cancelled) {
            setStatus('playing');
            void video.play().catch(() => {});
          }
        };
        video.onerror = () => {
          if (!cancelled) {
            setStatus('error');
            setErrorTitle('Native HLS Playback Error');
            setErrorMessage('Native HLS playback failed or stream returned HTTP 403.');
          }
        };
        return;
      }

      setStatus('error');
      setErrorTitle('Unsupported Browser');
      setErrorMessage('HLS playback is not supported in this browser.');
    };

    void startHlsPlayback();

    return () => {
      cancelled = true;
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [
    mode,
    selection.id,
    selection.streamUrl,
    selection.isLive,
    selection.resolveTarget,
    authSession.authenticated,
    authSession.subscribed,
  ]);

  const handleQualityChange = (levelIndex: number) => {
    setCurrentLevel(levelIndex);
    if (hlsRef.current) {
      hlsRef.current.currentLevel = levelIndex;
    }
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(resolvedUrlDisplay);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be unavailable
    }
  };

  const handleLoadCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSafeHttpUrl(customUrlInput)) {
      setCustomUrlError('Enter a valid public http:// or https:// .m3u8 or .mp4 URL.');
      return;
    }
    setCustomUrlError('');
    onLoadCustomStream(customUrlInput.trim(), 'Custom Signed HLS Stream');
  };

  const freeChannel = channels.find((c) => !c.isPremium) || channels[1];
  const saved = isInMyList(selection.id);

  return (
    <section
      className="border-b border-slate-800 bg-[#080a1a]"
      aria-label="Active video player stage"
    >
      <div className="mx-auto max-w-7xl px-4 py-5 sm:px-6 lg:px-8">
        {/* Top Stage Controls */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-[#161b38] px-3 py-1.5 text-sm font-medium text-slate-200 hover:border-slate-500 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Browse</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-400">Stream Mode:</span>
            {(['proxy', 'direct', 'preview'] as PlaybackMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setCorsNotice('');
                  setMode(m);
                }}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  mode === m
                    ? 'border-[#f45e11] bg-[#f45e11] text-white'
                    : 'border-slate-700 bg-[#161b38] text-slate-300 hover:border-slate-500 hover:text-white'
                }`}
              >
                {m === 'proxy'
                  ? 'Proxy HLS'
                  : m === 'direct'
                    ? 'Direct HLS'
                    : 'Broadcast Preview'}
              </button>
            ))}

            {levels.length > 0 && mode !== 'preview' && (
              <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#161b38] px-2.5 py-1 text-xs text-slate-200">
                <Sliders className="h-3.5 w-3.5 text-[#f45e11]" />
                <select
                  value={currentLevel}
                  onChange={(e) => handleQualityChange(Number(e.target.value))}
                  aria-label="Stream quality"
                  className="bg-transparent font-mono text-xs text-white focus:outline-none"
                >
                  <option value={-1} className="bg-[#161b38]">
                    Auto
                  </option>
                  {levels.map((lvl) => (
                    <option key={lvl.index} value={lvl.index} className="bg-[#161b38]">
                      {lvl.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Main 16:9 Player Column */}
          <div className="min-w-0 space-y-4 lg:col-span-8">
            <div
              className={`relative w-full overflow-hidden rounded-xl border border-slate-800 bg-black shadow-2xl ${
                status === 'error' && mode !== 'preview' ? 'min-h-[320px]' : 'aspect-video'
              }`}
            >
              {mode === 'preview' ? (
                <div className="relative h-full w-full overflow-hidden bg-[#0d0f25]">
                  <MediaPoster
                    src={selection.posterImage}
                    fallbackSrc={selection.fallbackImage}
                    alt={selection.title}
                    loading="eager"
                    className={`h-full w-full object-cover transition-transform duration-[4000ms] ease-out ${
                      previewPlaying ? 'scale-105' : 'scale-100'
                    }`}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0d0f25] via-[#0d0f25]/25 to-[#0d0f25]/55" />

                  <div className="absolute top-4 left-4 flex items-center gap-2 rounded-lg border border-slate-700/80 bg-[#0d0f25]/90 px-3 py-1.5 text-xs font-bold tracking-wide text-white">
                    <span
                      className={`h-2 w-2 rounded-full ${
                        selection.isLive ? 'bg-[#e71f28]' : 'bg-[#f45e11]'
                      }`}
                    />
                    <span>
                      {selection.isLive ? 'RABBITHOLE · LIVE PREVIEW' : 'RABBITHOLE · VOD PREVIEW'}
                    </span>
                  </div>

                  <div className="absolute right-4 bottom-4 left-4 flex flex-wrap items-end justify-between gap-3 rounded-xl border border-slate-700/80 bg-[#0d0f25]/92 p-3.5 backdrop-blur-sm">
                    <div className="min-w-0">
                      <p className="font-display text-base font-bold text-white sm:text-lg">
                        {selection.title}
                      </p>
                      <p className="mt-0.5 font-mono text-xs text-slate-300">
                        {selection.subtitle} · 1080P BROADCAST STAGE ·{' '}
                        {previewPlaying ? 'PLAYING' : 'PAUSED'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPreviewPlaying((p) => !p)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#f45e11] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#f7671d]"
                      >
                        {previewPlaying ? (
                          <Pause className="h-3.5 w-3.5 fill-current" />
                        ) : (
                          <Play className="h-3.5 w-3.5 fill-current" />
                        )}
                        <span>{previewPlaying ? 'Pause Preview' : 'Resume Preview'}</span>
                      </button>
                      {freeChannel && (
                        <button
                          type="button"
                          onClick={() => onSelectChannel(freeChannel)}
                          className="rounded-lg border border-slate-600 bg-[#161b38] px-3 py-2 text-xs font-semibold text-white hover:border-[#f45e11]"
                        >
                          Watch 1080p Match Feed
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <video
                  ref={videoRef}
                  controls
                  playsInline
                  poster={selection.fallbackImage}
                  className={status === 'error' ? 'hidden' : 'h-full w-full bg-black object-contain'}
                />
              )}

              {status === 'loading' && mode !== 'preview' && (
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#0d0f25]/75 backdrop-blur-xs">
                  <RefreshCw className="h-7 w-7 animate-spin text-[#f45e11]" />
                  <p className="text-sm font-medium text-slate-200">
                    Signing &amp; connecting {mode === 'proxy' ? 'Proxy HLS' : 'Direct HLS'} stream...
                  </p>
                </div>
              )}

              {status === 'error' && mode !== 'preview' && (
                <div className="relative flex min-h-[320px] w-full flex-col items-center justify-center gap-3.5 bg-[#0d0f25]/96 p-5 text-center backdrop-blur-sm sm:min-h-[380px]">
                  <div className="flex h-11 w-11 flex-none items-center justify-center rounded-full border border-[#f45e11]/40 bg-[#f45e11]/15 text-[#f45e11]">
                    <ShieldAlert className="h-5 w-5" />
                  </div>
                  <div className="max-w-xl space-y-1.5">
                    <h3 className="font-display text-base font-bold text-white sm:text-lg">
                      {errorTitle}
                    </h3>
                    <p className="text-xs leading-relaxed text-slate-300 sm:text-sm">
                      {errorMessage}
                    </p>
                    <p className="break-all font-mono text-[11px] text-slate-400">
                      Source: {selection.streamUrl}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {mode !== 'proxy' && (
                      <button
                        type="button"
                        onClick={() => {
                          setCorsNotice('');
                          setMode('proxy');
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#f45e11] px-4 py-2 text-xs font-semibold text-white hover:bg-[#f7671d]"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                        <span>Switch to Proxy HLS</span>
                      </button>
                    )}
                    {freeChannel && (
                      <button
                        type="button"
                        onClick={() => {
                          setCorsNotice('');
                          setMode('proxy');
                          onSelectChannel(freeChannel);
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold ${
                          mode === 'proxy'
                            ? 'bg-[#f45e11] text-white hover:bg-[#f7671d]'
                            : 'border border-slate-600 bg-[#161b38] text-white hover:border-[#f45e11]'
                        }`}
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                        <span>Play 1080p Match Feed</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onOpenAuth}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-[#161b38] px-3.5 py-2 text-xs font-semibold text-white hover:border-[#f45e11]"
                    >
                      <KeyRound className="h-3.5 w-3.5 text-[#f45e11]" />
                      <span>Sign in with Rabbithole</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMode('preview')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0d0f25] px-3.5 py-2 text-xs font-medium text-slate-200 hover:border-slate-500"
                    >
                      <Play className="h-3.5 w-3.5" />
                      <span>Broadcast Preview</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Non-blocking Notice When Direct HLS Auto-Recovered to Proxy HLS Due to CORS */}
            {corsNotice && mode === 'proxy' && status !== 'error' && (
              <div
                role="status"
                className="flex flex-col gap-2.5 rounded-xl border border-slate-700 bg-[#161b38] px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 items-start gap-2.5 sm:flex-1">
                  <Info className="mt-0.5 h-4 w-4 flex-none text-[#f45e11]" />
                  <p className="text-xs leading-relaxed text-slate-200">{corsNotice}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setCorsNotice('')}
                  aria-label="Dismiss CORS fallback notice"
                  className="inline-flex items-center gap-1 self-start rounded-lg border border-slate-700 bg-[#0d0f25] px-2.5 py-1 text-xs font-medium text-slate-300 hover:border-slate-500 hover:text-white sm:self-center"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>Dismiss</span>
                </button>
              </div>
            )}

            {/* Inline Custom / Signed M3U8 URL Loader */}
            {(showCustomBar || status === 'error') && (
              <div className="space-y-3 rounded-xl border border-slate-800 bg-[#161b38] p-3.5">
                <form
                  onSubmit={handleLoadCustom}
                  className="flex flex-col gap-2 sm:flex-row sm:items-center"
                >
                  <label htmlFor="player-custom-url" className="sr-only">
                    Signed M3U8 or MP4 stream URL
                  </label>
                  <input
                    id="player-custom-url"
                    type="url"
                    value={customUrlInput}
                    onChange={(e) => {
                      setCustomUrlInput(e.target.value);
                      if (customUrlError) setCustomUrlError('');
                    }}
                    placeholder="Paste signed https://.../*.m3u8?hdnts=... or .mp4 stream URL"
                    className="flex-1 rounded-lg border border-slate-700 bg-[#0d0f25] px-3 py-2 font-mono text-xs text-white placeholder-slate-500 focus:border-[#f45e11] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-[#f45e11] px-4 py-2 text-xs font-semibold whitespace-nowrap text-white hover:bg-[#f7671d]"
                  >
                    Load Stream
                  </button>
                </form>
                {customUrlError && (
                  <p className="text-xs text-red-300">{customUrlError}</p>
                )}
              </div>
            )}

            {/* Active Stream Metadata & Actions */}
            <div className="rounded-xl border border-slate-800 bg-[#161b38]/80 p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase">
                    {selection.isLive ? (
                      <span className="inline-flex items-center gap-1.5 text-[#ff5a5f]">
                        <span className="h-2 w-2 rounded-full bg-[#e71f28] animate-pulse" />
                        LIVE MATCH BROADCAST (1080P HD)
                      </span>
                    ) : (
                      <span className="text-[#f45e11]">ON-DEMAND HLS</span>
                    )}
                    <span className="text-slate-500">/</span>
                    <span className="text-slate-300">{selection.subtitle}</span>
                  </div>
                  <h2 className="font-display text-xl font-bold text-white sm:text-2xl">
                    {selection.title}
                  </h2>
                  <p className="text-xs text-slate-400">{selection.metaLine}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={onToggleMyList}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0d0f25] px-3 py-2 text-xs font-semibold text-slate-200 hover:border-[#f45e11]"
                  >
                    {saved ? (
                      <Check className="h-3.5 w-3.5 text-[#f45e11]" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )}
                    <span>{saved ? 'Saved in List' : 'Add to List'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleCopyUrl}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0d0f25] px-3 py-2 text-xs font-medium text-slate-300 hover:border-slate-500 hover:text-white"
                  >
                    {copied ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copied ? 'Copied URL' : 'Copy Stream URL'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowCustomBar((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0d0f25] px-3 py-2 text-xs font-medium text-slate-300 hover:border-slate-500 hover:text-white"
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    <span>Swap URL</span>
                  </button>
                </div>
              </div>

              <p className="mt-3 text-sm leading-relaxed text-slate-300">{selection.synopsis}</p>
              <p className="mt-2 break-all font-mono text-[11px] text-slate-400">
                Active Endpoint: {resolvedUrlDisplay}
              </p>
            </div>
          </div>

          {/* Right Switcher Column: Live Channels & Series Episodes */}
          <aside className="min-w-0 space-y-4 lg:col-span-4">
            <div className="rounded-xl border border-slate-800 bg-[#161b38]/85 p-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="flex items-center gap-2 font-display text-sm font-bold tracking-wide text-white uppercase">
                  <Radio className="h-4 w-4 text-[#e71f28]" />
                  <span>Live &amp; Free Feeds (1080p Unlocked)</span>
                </h3>
                <span className="font-mono text-xs text-slate-400 tabular-nums">
                  {channels.length} Feeds
                </span>
              </div>

              <div className="space-y-2.5">
                {channels.map((ch) => {
                  const active = selection.channelId === ch.channelId;
                  return (
                    <button
                      key={ch.channelId}
                      type="button"
                      onClick={() => onSelectChannel(ch)}
                      className={`flex w-full items-center gap-3 rounded-lg border p-2.5 text-left transition-colors ${
                        active
                          ? 'border-[#f45e11] bg-[#f45e11]/12'
                          : 'border-slate-800 bg-[#0d0f25]/80 hover:border-slate-600'
                      }`}
                    >
                      <div className="h-12 w-20 flex-none overflow-hidden rounded-md bg-slate-900">
                        <MediaPoster
                          src={ch.posterImage}
                          fallbackSrc={ch.fallbackImage}
                          alt={ch.channelName}
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase">
                          <span className="text-[#ff5a5f]">CH {ch.channelId}</span>
                          <span className="text-slate-600">·</span>
                          <span className="text-emerald-400">1080p HD · Unlocked</span>
                        </div>
                        <p className="truncate text-sm font-semibold text-white">
                          {ch.channelName}
                        </p>
                        <p className="break-all font-mono text-[10px] text-slate-400">
                          {ch.primaryUrl}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {relatedSeries && relatedSeries.episodes.length > 0 && (
              <div className="rounded-xl border border-slate-800 bg-[#161b38]/85 p-4">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="flex items-center gap-2 font-display text-sm font-bold tracking-wide text-white uppercase">
                    <Film className="h-4 w-4 text-[#f45e11]" />
                    <span className="truncate">{relatedSeries.seriesName}</span>
                  </h3>
                </div>
                <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                  {relatedSeries.episodes.map((ep) => {
                    const isCurrent = selection.vodId === ep.vodId;
                    return (
                      <button
                        key={ep.vodId}
                        type="button"
                        onClick={() => onSelectVod(ep)}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left transition-colors ${
                          isCurrent
                            ? 'border-[#f45e11] bg-[#f45e11]/12 text-white'
                            : 'border-slate-800 bg-[#0d0f25]/70 text-slate-300 hover:border-slate-600 hover:text-white'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold">{ep.shortTitle}</p>
                          <p className="truncate text-[11px] text-slate-400">
                            {ep.scoreSummary || ep.synopsis}
                          </p>
                        </div>
                        <Play className="h-3.5 w-3.5 flex-none text-[#f45e11]" />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {discoveredStreams.length > 0 && (
              <div className="rounded-xl border border-slate-800 bg-[#161b38]/85 p-4">
                <h3 className="mb-2.5 font-display text-xs font-bold tracking-wide text-slate-300 uppercase">
                  Extracted .m3u8 Feeds
                </h3>
                <div className="space-y-1.5">
                  {discoveredStreams.slice(0, 5).map((streamUrl) => (
                    <button
                      key={streamUrl}
                      type="button"
                      onClick={() => onLoadCustomStream(streamUrl, 'Extracted M3U8 Stream')}
                      className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#0d0f25] px-2.5 py-2 text-left font-mono text-[11px] text-slate-300 hover:border-[#f45e11] hover:text-white"
                    >
                      <span className="break-all">{streamUrl}</span>
                      <span className="flex-none font-sans text-[10px] font-semibold text-[#f45e11] uppercase">
                        Load
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </aside>
        </div>
      </div>
    </section>
  );
}
