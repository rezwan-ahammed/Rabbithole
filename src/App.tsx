import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Bookmark, Check, Play, Plus, Radio, Tv } from 'lucide-react';
import { SEED_CATALOG, VOD_STREAM_125_TRAILER } from './data/catalog.ts';
import { filterItemsByQuery, inferResolveTargetFromUrl } from './lib/rabbitholeParser.ts';
import type {
  CatalogResponse,
  CatalogSection,
  ChannelItem,
  HeroSlide,
  NavTab,
  PlayableSelection,
  SeriesItem,
  VodItem,
} from './types/stream.ts';
import { Navbar } from './components/Navbar.tsx';
import { HeroCarousel } from './components/HeroCarousel.tsx';
import { CatalogSectionRow } from './components/CatalogSectionRow.tsx';
import { WatchStage } from './components/WatchStage.tsx';
import { StreamLoaderView } from './components/StreamLoaderView.tsx';
import { SeriesModal } from './components/SeriesModal.tsx';
import { AuthModal, type AuthSessionState } from './components/AuthModal.tsx';
import { MediaPoster } from './components/MediaPoster.tsx';
import { Footer } from './components/Footer.tsx';

interface SavedListItem {
  id: string;
  title: string;
  subtitle: string;
  posterImage: string;
  fallbackImage: string;
  streamUrl: string;
  isLive: boolean;
  seriesId?: number;
  channelId?: number;
  vodId?: number;
}

const MY_LIST_STORAGE_KEY = 'rabbithole_stream_my_list_v1';

export default function App() {
  const [catalog, setCatalog] = useState<CatalogResponse>(SEED_CATALOG);
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeWatch, setActiveWatch] = useState<PlayableSelection | null>(null);
  const [inspectedSeries, setInspectedSeries] = useState<SeriesItem | null>(null);
  const [seeAllSection, setSeeAllSection] = useState<CatalogSection | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authSession, setAuthSession] = useState<AuthSessionState>({
    authenticated: false,
    subscribed: false,
    identifier: null,
    userLabel: null,
  });
  const [myList, setMyList] = useState<SavedListItem[]>(() => {
    try {
      const raw = localStorage.getItem(MY_LIST_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(MY_LIST_STORAGE_KEY, JSON.stringify(myList));
    } catch {
      // Ignore storage quota errors
    }
  }, [myList]);

  useEffect(() => {
    let active = true;
    fetch('/api/catalog')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: CatalogResponse | null) => {
        if (active && data && Array.isArray(data.channels)) {
          setCatalog(data);
        }
      })
      .catch(() => {
        // Keep seeded snapshot catalog
      });

    fetch('/api/auth/status', { credentials: 'same-origin' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: AuthSessionState | null) => {
        if (active && data) {
          setAuthSession(data);
        }
      })
      .catch(() => {
        // Ignore session status fetch errors
      });
    return () => {
      active = false;
    };
  }, []);

  const allVods = useMemo(() => {
    const map = new Map<number, VodItem>();
    for (const sec of catalog.sections) {
      for (const item of sec.items) {
        if (!map.has(item.vodId)) {
          map.set(item.vodId, item);
        }
      }
    }
    for (const ser of catalog.series) {
      for (const ep of ser.episodes) {
        if (!map.has(ep.vodId)) {
          map.set(ep.vodId, ep);
        }
      }
    }
    return Array.from(map.values());
  }, [catalog]);

  const isInMyList = (id: string) => myList.some((entry) => entry.id === id);

  const toggleSavedEntry = (entry: SavedListItem) => {
    setMyList((prev) => {
      const exists = prev.some((item) => item.id === entry.id);
      if (exists) {
        return prev.filter((item) => item.id !== entry.id);
      }
      return [entry, ...prev];
    });
  };

  const openChannelPlayer = (channel: ChannelItem) => {
    setSeeAllSection(null);
    const isFreeSeriesFeed = channel.channelId === 39 || channel.primaryUrl.includes('series-trailerTranscodedURL-125');
    setActiveWatch({
      kind: 'channel',
      id: `channel-${channel.channelId}`,
      title: channel.channelName,
      subtitle: `Channel ${channel.channelId} · ${channel.broadcastingStatus}`,
      metaLine: channel.description,
      synopsis: channel.description,
      streamUrl: channel.primaryUrl,
      fallbackStreamUrl: channel.secondaryUrl || VOD_STREAM_125_TRAILER,
      posterImage: channel.posterImage,
      fallbackImage: channel.fallbackImage,
      isLive: !isFreeSeriesFeed,
      channelId: channel.channelId,
      resolveTarget: isFreeSeriesFeed
        ? { playerContentId: 125, playerContentType: 'series', trailer: 1 }
        : { playerContentId: channel.channelId, playerContentType: 'live', trailer: 0 },
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openVodPlayer = (vod: VodItem) => {
    setInspectedSeries(null);
    setSeeAllSection(null);
    const isSa2017 = vod.seriesId === 125 || vod.vodId === 12501;
    setActiveWatch({
      kind: 'vod',
      id: `vod-${vod.vodId}`,
      title: vod.vodName,
      subtitle: vod.seriesName || vod.category,
      metaLine: [vod.scoreSummary, vod.matchDate || vod.releaseYear, vod.genre]
        .filter(Boolean)
        .join(' · '),
      synopsis: vod.synopsis,
      streamUrl: vod.streamUrl || vod.trailerUrl || VOD_STREAM_125_TRAILER,
      fallbackStreamUrl: VOD_STREAM_125_TRAILER,
      posterImage: vod.posterImage,
      fallbackImage: vod.fallbackImage,
      isLive: false,
      seriesId: vod.seriesId,
      vodId: vod.vodId,
      resolveTarget: isSa2017
        ? { playerContentId: 125, playerContentType: 'series', trailer: 1 }
        : { playerContentId: vod.vodId, playerContentType: 'vod', trailer: 0 },
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openSeriesPlayer = (series: SeriesItem) => {
    setInspectedSeries(null);
    setSeeAllSection(null);
    const firstEp = series.episodes[0];
    setActiveWatch({
      kind: 'series',
      id: `series-${series.seriesId}`,
      title: series.seriesName,
      subtitle: `${series.category} · ${series.releaseYear}`,
      metaLine: `${series.genre} · ${series.episodes.length} Episodes`,
      synopsis: series.synopsis,
      streamUrl: series.trailerUrl || firstEp?.streamUrl || VOD_STREAM_125_TRAILER,
      fallbackStreamUrl: VOD_STREAM_125_TRAILER,
      posterImage: series.posterImage,
      fallbackImage: series.fallbackImage,
      isLive: false,
      seriesId: series.seriesId,
      vodId: firstEp?.vodId,
      resolveTarget: {
        playerContentId: series.seriesId,
        playerContentType: 'series',
        trailer: 1,
      },
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openCustomStreamPlayer = (url: string, title = 'Custom Loaded Stream', isLive = true) => {
    const inferredTarget = inferResolveTargetFromUrl(url);
    const effectiveIsLive = inferredTarget
      ? inferredTarget.playerContentType === 'live'
      : isLive && !/bpk-vod|series-trailer/i.test(url);

    setActiveWatch({
      kind: 'custom',
      id: `custom-${url}`,
      title,
      subtitle: effectiveIsLive ? 'Live HLS Stream' : 'On-Demand HLS Stream',
      metaLine: 'Loaded via Rabbithole Stream Engine',
      synopsis: 'Playing directly from extracted or user-loaded stream URL.',
      streamUrl: url,
      fallbackStreamUrl: VOD_STREAM_125_TRAILER,
      posterImage: catalog.channels[0]?.posterImage || '',
      fallbackImage: catalog.channels[0]?.fallbackImage || '',
      isLive: effectiveIsLive,
      resolveTarget: inferredTarget,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePlaySlide = (slide: HeroSlide) => {
    if (slide.contentType === 'CHANNEL') {
      const ch = catalog.channels.find((c) => c.channelId === slide.targetId) || catalog.channels[0];
      if (ch) {
        openChannelPlayer(ch);
        return;
      }
    }
    const series = catalog.series.find((s) => s.seriesId === slide.targetId);
    if (series) {
      openSeriesPlayer(series);
      return;
    }
    openCustomStreamPlayer(slide.streamUrl || VOD_STREAM_125_TRAILER, slide.title, slide.isLive);
  };

  const handleInspectSlide = (slide: HeroSlide) => {
    if (slide.contentType === 'CHANNEL') {
      const ch = catalog.channels.find((c) => c.channelId === slide.targetId);
      if (ch) {
        openChannelPlayer(ch);
        return;
      }
    }
    const series = catalog.series.find((s) => s.seriesId === slide.targetId);
    if (series) {
      setInspectedSeries(series);
      return;
    }
    handlePlaySlide(slide);
  };

  const activeSeriesForPlayer = useMemo(() => {
    if (!activeWatch?.seriesId) return undefined;
    return catalog.series.find((s) => s.seriesId === activeWatch.seriesId);
  }, [activeWatch, catalog.series]);

  const searchResults = useMemo(() => {
    if (!searchQuery.trim()) return [];
    return filterItemsByQuery(allVods, searchQuery, 'all');
  }, [allVods, searchQuery]);

  const sportsItems = useMemo(
    () => filterItemsByQuery(allVods, searchQuery, 'sports'),
    [allVods, searchQuery]
  );

  const dramaItems = useMemo(
    () => filterItemsByQuery(allVods, searchQuery, 'drama'),
    [allVods, searchQuery]
  );

  const handleSelectTab = (tab: NavTab) => {
    setActiveTab(tab);
    setSeeAllSection(null);
    if (tab !== 'home') {
      setSearchQuery('');
    }
  };

  const renderVodGrid = (title: string, subtitle: string, items: VodItem[], showBack = false) => (
    <section className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div>
          {showBack && (
            <button
              type="button"
              onClick={() => setSeeAllSection(null)}
              className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[#f45e11] hover:text-[#f7671d]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to Home</span>
            </button>
          )}
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
            {title}
          </h1>
          <p className="mt-1 text-sm text-slate-400">{subtitle}</p>
        </div>
        <span className="font-mono text-xs text-slate-400 tabular-nums">
          {items.length} Titles
        </span>
      </div>

      {items.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-[#161b38] p-10 text-center">
          <p className="text-sm text-slate-300">No matching matches or series found.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {items.map((item) => {
            const key = `vod-${item.vodId}`;
            const saved = isInMyList(key);
            return (
              <article
                key={item.vodId}
                className="group overflow-hidden rounded-xl border border-slate-800 bg-[#161b38] transition-all hover:border-[#f45e11]/70"
              >
                <div className="relative aspect-[16/10] overflow-hidden bg-[#0d0f25]">
                  <MediaPoster
                    src={item.posterImage}
                    fallbackSrc={item.fallbackImage}
                    alt={item.vodName}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                  <button
                    type="button"
                    onClick={() => openVodPlayer(item)}
                    aria-label={`Play ${item.vodName}`}
                    className="absolute inset-0 flex items-center justify-center bg-[#0d0f25]/40 opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100"
                  >
                    <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#f45e11] text-white shadow-lg">
                      <Play className="ml-0.5 h-5 w-5 fill-current" />
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      toggleSavedEntry({
                        id: key,
                        title: item.vodName,
                        subtitle: item.seriesName || item.category,
                        posterImage: item.posterImage,
                        fallbackImage: item.fallbackImage,
                        streamUrl: item.streamUrl || VOD_STREAM_125_TRAILER,
                        isLive: false,
                        seriesId: item.seriesId,
                        vodId: item.vodId,
                      })
                    }
                    aria-label={saved ? 'Remove from My List' : 'Add to My List'}
                    className="absolute top-2.5 right-2.5 z-10 flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700/80 bg-[#0d0f25]/85 text-slate-200 hover:border-[#f45e11]"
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
                  onClick={() => openVodPlayer(item)}
                  className="block w-full p-4 text-left"
                >
                  <h2 className="line-clamp-1 font-display text-sm font-semibold text-white group-hover:text-[#f45e11]">
                    {item.shortTitle}
                  </h2>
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
      )}
    </section>
  );

  return (
    <div className="flex min-h-screen flex-col bg-[#0d0f25] text-white">
      <Navbar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        searchQuery={searchQuery}
        onSearchChange={(q) => setSearchQuery(q)}
        onWatchLive={() => {
          if (catalog.channels[0]) {
            openChannelPlayer(catalog.channels[0]);
          }
        }}
        onOpenAuth={() => setAuthModalOpen(true)}
        authSession={authSession}
        myListCount={myList.length}
      />

      <main className="flex-1">
        {/* Active HLS Player Stage */}
        {activeWatch && (
          <WatchStage
            selection={activeWatch}
            channels={catalog.channels}
            relatedSeries={activeSeriesForPlayer}
            discoveredStreams={catalog.discoveredStreams}
            authSession={authSession}
            onOpenAuth={() => setAuthModalOpen(true)}
            onClose={() => setActiveWatch(null)}
            onSelectChannel={openChannelPlayer}
            onSelectVod={openVodPlayer}
            onLoadCustomStream={(url, title) => openCustomStreamPlayer(url, title, true)}
            isInMyList={isInMyList}
            onToggleMyList={() =>
              toggleSavedEntry({
                id: activeWatch.id,
                title: activeWatch.title,
                subtitle: activeWatch.subtitle,
                posterImage: activeWatch.posterImage,
                fallbackImage: activeWatch.fallbackImage,
                streamUrl: activeWatch.streamUrl,
                isLive: activeWatch.isLive,
                seriesId: activeWatch.seriesId,
                channelId: activeWatch.channelId,
                vodId: activeWatch.vodId,
              })
            }
          />
        )}

        {/* Search Results View */}
        {searchQuery.trim().length > 0 ? (
          renderVodGrid(
            `Search Results for "${searchQuery.trim()}"`,
            'Matching live broadcasts, cricket series, and original drama.',
            searchResults
          )
        ) : seeAllSection ? (
          renderVodGrid(seeAllSection.title, seeAllSection.subtitle, seeAllSection.items, true)
        ) : activeTab === 'loader' ? (
          <StreamLoaderView
            catalog={catalog}
            onCatalogUpdated={setCatalog}
            onPlayStreamUrl={openCustomStreamPlayer}
            onPlayChannel={openChannelPlayer}
          />
        ) : activeTab === 'live' ? (
          <section className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800 pb-5">
              <div>
                <p className="text-xs font-semibold tracking-wider text-[#ff5a5f] uppercase">
                  Live Sports &amp; TV Channels
                </p>
                <h1 className="mt-1 font-display text-2xl font-extrabold text-white sm:text-3xl">
                  Watch Live Cricket Broadcasts
                </h1>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('loader')}
                className="rounded-lg border border-slate-700 bg-[#161b38] px-4 py-2 text-xs font-semibold text-white hover:border-[#f45e11]"
              >
                Load External Stream URL
              </button>
            </div>

            <div className="grid gap-6 md:grid-cols-2">
              {catalog.channels.map((ch) => (
                <article
                  key={ch.channelId}
                  className="group overflow-hidden rounded-xl border border-slate-800 bg-[#161b38] transition-all hover:border-[#f45e11]"
                >
                  <div className="relative aspect-video overflow-hidden bg-[#0d0f25]">
                    <MediaPoster
                      src={ch.bannerUrl}
                      fallbackSrc={ch.fallbackImage}
                      alt={ch.channelName}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0d0f25] via-transparent to-transparent" />
                    <div className="absolute top-3 left-3 flex items-center gap-1.5 rounded bg-[#0d0f25]/85 px-2.5 py-1 text-xs font-bold text-[#ff5a5f]">
                      <span className="h-2 w-2 rounded-full bg-[#e71f28]" />
                      <span>LIVE · CH {ch.channelId}</span>
                    </div>
                  </div>
                  <div className="space-y-3 p-5">
                    <div>
                      <h2 className="font-display text-lg font-bold text-white">
                        {ch.channelName}
                      </h2>
                      <p className="mt-1 text-sm text-slate-300">{ch.description}</p>
                      <p className="mt-2 break-all font-mono text-xs text-slate-400">
                        {ch.primaryUrl}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openChannelPlayer(ch)}
                      className="inline-flex items-center gap-2 rounded-lg bg-[#f45e11] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#f7671d]"
                    >
                      <Play className="h-4 w-4 fill-current" />
                      <span>Watch Live Stream</span>
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        ) : activeTab === 'sports' ? (
          renderVodGrid(
            'Cricket & Sports Archive',
            'International tours, Test sessions, ODI highlights, and T20 league action.',
            sportsItems
          )
        ) : activeTab === 'drama' ? (
          renderVodGrid(
            'Original Drama & Series',
            'Bangla thriller anthologies, drama series, and featured episodes.',
            dramaItems
          )
        ) : activeTab === 'mylist' ? (
          <section className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
            <div className="border-b border-slate-800 pb-5">
              <h1 className="font-display text-2xl font-extrabold text-white sm:text-3xl">
                My Saved Matches &amp; Channels
              </h1>
              <p className="mt-1 text-sm text-slate-400">
                Quick-access watchlist stored in your browser.
              </p>
            </div>
            {myList.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-slate-800 bg-[#161b38] px-6 py-12 text-center">
                <Bookmark className="h-8 w-8 text-slate-500" />
                <p className="mt-3 text-sm font-medium text-slate-300">
                  Your watchlist is empty. Click the + button on any match or live channel to save
                  it here.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
                {myList.map((saved) => (
                  <article
                    key={saved.id}
                    className="overflow-hidden rounded-xl border border-slate-800 bg-[#161b38]"
                  >
                    <div className="relative aspect-video bg-[#0d0f25]">
                      <MediaPoster
                        src={saved.posterImage}
                        fallbackSrc={saved.fallbackImage}
                        alt={saved.title}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="space-y-3 p-4">
                      <div>
                        <h2 className="line-clamp-1 font-display text-sm font-semibold text-white">
                          {saved.title}
                        </h2>
                        <p className="mt-0.5 line-clamp-1 text-xs text-slate-400">
                          {saved.subtitle}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (saved.channelId) {
                              const matchedChannel = catalog.channels.find(
                                (c) => c.channelId === saved.channelId
                              );
                              if (matchedChannel) {
                                openChannelPlayer(matchedChannel);
                                return;
                              }
                            }
                            if (saved.vodId) {
                              const matchedVod = allVods.find((v) => v.vodId === saved.vodId);
                              if (matchedVod) {
                                openVodPlayer(matchedVod);
                                return;
                              }
                            }
                            openCustomStreamPlayer(saved.streamUrl, saved.title, saved.isLive);
                          }}
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#f45e11] px-3 py-2 text-xs font-semibold text-white hover:bg-[#f7671d]"
                        >
                          <Play className="h-3.5 w-3.5 fill-current" />
                          <span>Watch</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleSavedEntry(saved)}
                          className="rounded-lg border border-slate-700 bg-[#0d0f25] px-3 py-2 text-xs font-medium text-slate-300 hover:border-slate-500"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        ) : (
          /* Default Home View */
          <>
            {!activeWatch && (
              <HeroCarousel
                slides={catalog.heroSlides}
                onPlaySlide={handlePlaySlide}
                onInspectSlide={handleInspectSlide}
                isInMyList={isInMyList}
                onToggleMyList={(slide) =>
                  toggleSavedEntry({
                    id: slide.id,
                    title: slide.title,
                    subtitle: slide.subtitle,
                    posterImage: slide.thumbImage,
                    fallbackImage: slide.fallbackImage,
                    streamUrl: slide.streamUrl || VOD_STREAM_125_TRAILER,
                    isLive: slide.isLive,
                  })
                }
              />
            )}

            <div className="mx-auto max-w-7xl space-y-11 px-4 py-8 sm:px-6 lg:px-8">
              {/* Live Channels Strip */}
              <section aria-labelledby="live-channels-heading" className="space-y-4">
                <div className="flex items-end justify-between gap-4">
                  <div>
                    <h2
                      id="live-channels-heading"
                      className="flex items-center gap-2 font-display text-xl font-bold tracking-tight text-white sm:text-2xl"
                    >
                      <Tv className="h-5 w-5 text-[#f45e11]" />
                      <span>Live Channels</span>
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-400 sm:text-sm">
                      Direct Rabbithole broadcast feeds · Click any channel to open the HLS player
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('loader')}
                    className="shrink-0 whitespace-nowrap text-xs font-semibold tracking-wide text-[#f45e11] uppercase hover:text-[#f7671d] sm:text-sm"
                  >
                    Stream Loader
                  </button>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  {catalog.channels.map((ch) => (
                    <button
                      key={ch.channelId}
                      type="button"
                      onClick={() => openChannelPlayer(ch)}
                      className="group flex flex-col gap-3.5 rounded-xl border border-slate-800 bg-[#161b38] p-3 text-left transition-all hover:border-[#f45e11] sm:flex-row sm:items-center sm:gap-4"
                    >
                      <div className="relative aspect-video w-full flex-none overflow-hidden rounded-lg bg-[#0d0f25] sm:aspect-auto sm:h-28 sm:w-48">
                        <MediaPoster
                          src={ch.posterImage}
                          fallbackSrc={ch.fallbackImage}
                          alt={ch.channelName}
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                        <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded bg-[#0d0f25]/90 px-2 py-0.5 text-[10px] font-bold text-[#ff5a5f]">
                          <Radio className="h-3 w-3" />
                          <span>LIVE</span>
                        </span>
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="text-xs font-semibold text-[#f45e11] uppercase">
                          Channel {ch.channelId} · {ch.category}
                        </p>
                        <h3 className="line-clamp-1 font-display text-base font-bold text-white group-hover:text-[#f45e11]">
                          {ch.channelName}
                        </h3>
                        <p className="line-clamp-1 text-xs text-slate-300">{ch.description}</p>
                        <p className="break-all font-mono text-[11px] text-slate-400">
                          {ch.primaryUrl}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </section>

              {/* Catalog Carousels */}
              {catalog.sections.map((section) => (
                <CatalogSectionRow
                  key={section.id}
                  section={section}
                  onPlayItem={openVodPlayer}
                  onSeeAll={(sec) => setSeeAllSection(sec)}
                  isInMyList={isInMyList}
                  onToggleMyList={(item) =>
                    toggleSavedEntry({
                      id: `vod-${item.vodId}`,
                      title: item.vodName,
                      subtitle: item.seriesName || item.category,
                      posterImage: item.posterImage,
                      fallbackImage: item.fallbackImage,
                      streamUrl: item.streamUrl || VOD_STREAM_125_TRAILER,
                      isLive: false,
                      seriesId: item.seriesId,
                      vodId: item.vodId,
                    })
                  }
                />
              ))}
            </div>
          </>
        )}
      </main>

      <SeriesModal
        series={inspectedSeries}
        onClose={() => setInspectedSeries(null)}
        onPlayEpisode={openVodPlayer}
        onPlayTrailer={openSeriesPlayer}
      />

      <AuthModal
        open={authModalOpen}
        session={authSession}
        onClose={() => setAuthModalOpen(false)}
        onSessionUpdated={(next) => setAuthSession(next)}
      />

      <Footer onSelectTab={handleSelectTab} />
    </div>
  );
}
