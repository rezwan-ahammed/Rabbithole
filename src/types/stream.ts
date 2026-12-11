export type NavTab = 'home' | 'live' | 'sports' | 'drama' | 'loader' | 'mylist';

export type PlaybackMode = 'proxy' | 'direct' | 'preview';

export interface ChannelItem {
  channelId: number;
  channelName: string;
  description: string;
  primaryUrl: string;
  secondaryUrl?: string | null;
  broadcastingStatus: 'NOW' | 'UPCOMING' | 'OFFLINE';
  channelStatus: 'ACTIVE' | 'INACTIVE';
  isPremium: boolean;
  category: 'Sports' | 'Entertainment' | 'News';
  posterImage: string;
  bannerUrl: string;
  fallbackImage: string;
  sourceRoute?: string;
}

export interface VodItem {
  vodId: number;
  vodName: string;
  shortTitle: string;
  synopsis: string;
  seriesId?: number;
  seriesName?: string;
  seasonId?: number;
  category: 'Cricket' | 'Drama' | 'Sports';
  genre: string;
  releaseYear: string;
  matchDate?: string;
  scoreSummary?: string;
  durationLabel?: string;
  streamUrl?: string;
  trailerUrl?: string;
  posterImage: string;
  bannerUrl: string;
  fallbackImage: string;
  cardAspect: 'landscape' | 'portrait';
}

export interface SeriesItem {
  seriesId: number;
  seriesName: string;
  synopsis: string;
  category: 'Cricket' | 'Drama' | 'Sports';
  genre: string;
  releaseYear: string;
  trailerUrl?: string;
  posterImage: string;
  bannerUrl: string;
  fallbackImage: string;
  episodes: VodItem[];
}

export interface HeroSlide {
  id: string;
  contentType: 'CHANNEL' | 'SERIES' | 'VOD';
  targetId: number;
  title: string;
  subtitle: string;
  metaLine: string;
  synopsis: string;
  streamUrl?: string;
  bannerImage: string;
  thumbImage: string;
  fallbackImage: string;
  isLive: boolean;
}

export interface CatalogSection {
  id: string;
  title: string;
  subtitle: string;
  layout: 'horizontal' | 'vertical';
  category: 'Cricket' | 'Drama' | 'Sports' | 'Mixed';
  seriesId?: number;
  items: VodItem[];
}

export interface CatalogResponse {
  source: 'live-sync' | 'extracted-snapshot' | 'custom-paste';
  syncedFromUrls: string[];
  updatedAt: string;
  heroSlides: HeroSlide[];
  channels: ChannelItem[];
  series: SeriesItem[];
  sections: CatalogSection[];
  discoveredStreams: string[];
}

export interface PlayableSelection {
  kind: 'channel' | 'vod' | 'series' | 'custom';
  id: string;
  title: string;
  subtitle: string;
  metaLine: string;
  synopsis: string;
  streamUrl: string;
  fallbackStreamUrl?: string;
  posterImage: string;
  fallbackImage: string;
  isLive: boolean;
  seriesId?: number;
  channelId?: number;
  vodId?: number;
  resolveTarget?: {
    playerContentId: number;
    playerContentType: 'live' | 'vod' | 'series';
    trailer: 0 | 1;
  };
}
