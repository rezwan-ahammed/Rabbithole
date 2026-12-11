export interface ExtractedChannel {
  channelId: number;
  channelName: string;
  description: string;
  primaryUrl: string;
  secondaryUrl: string | null;
  broadcastingStatus: string;
  channelStatus: string;
  posterImage?: string;
  bannerUrl?: string;
}

export interface ExtractedSeries {
  seriesId: number;
  seriesName: string;
  synopsis?: string;
  trailerTranscodedURL?: string;
  posterImage?: string;
  bannerUrl?: string;
}

export interface ExtractedVod {
  vodId: number;
  vodName: string;
  synopsis?: string;
  seriesId?: number;
  transcodedUrl?: string;
  posterImage?: string;
  bannerUrl?: string;
}

export interface ParsedExtractionResult {
  m3u8Urls: string[];
  pageUrls: string[];
  channels: ExtractedChannel[];
  series: ExtractedSeries[];
  vods: ExtractedVod[];
  imageUrls: string[];
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  '127.0.0.1',
  '0.0.0.0',
  '::1',
  '[::1]',
  'metadata.google.internal',
  '169.254.169.254',
]);

function isPrivateOrLoopbackIPv4(hostname: string): boolean {
  const parts = hostname.split('.');
  if (parts.length !== 4 || parts.some((p) => !/^\d{1,3}$/.test(p))) {
    return false;
  }
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return false;
  }
  const [a, b] = nums;
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  return false;
}

export function isSafeHttpUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return false;
  }
  const host = parsed.hostname.toLowerCase();
  if (!host || BLOCKED_HOSTNAMES.has(host)) return false;
  if (host.endsWith('.local') || host.endsWith('.internal')) return false;
  if (host.startsWith('[')) {
    const cleanV6 = host.slice(1, -1);
    if (cleanV6 === '::1' || cleanV6.startsWith('fe80:') || cleanV6.startsWith('fc') || cleanV6.startsWith('fd')) {
      return false;
    }
  }
  if (isPrivateOrLoopbackIPv4(host)) return false;
  return true;
}

export function buildProxyStreamUrl(targetUrl: string, prefix = '/api/stream-proxy?url='): string {
  if (!isSafeHttpUrl(targetUrl)) return '';
  return `${prefix}${encodeURIComponent(targetUrl.trim())}`;
}

export function unescapeRscPayload(htmlOrText: string): string {
  const chunks: string[] = [];
  const pushRegex = /self\.__next_f\.push\(\[\s*\d+\s*,\s*"((?:\\.|[^"\\])*)"\s*\]\)/g;
  let match: RegExpExecArray | null;
  while ((match = pushRegex.exec(htmlOrText)) !== null) {
    try {
      const decoded = JSON.parse(`"${match[1]}"`);
      if (typeof decoded === 'string') {
        chunks.push(decoded);
      }
    } catch {
      chunks.push(match[1].replace(/\\"/g, '"').replace(/\\\\/g, '\\'));
    }
  }
  if (chunks.length === 0) {
    return htmlOrText.replace(/\\"/g, '"').replace(/\\\//g, '/');
  }
  return `${htmlOrText}\n${chunks.join('\n')}`;
}

function cleanMatchedUrl(url: string): string {
  return url
    .replace(/[\\"'<>\s]+$/g, '')
    .replace(/\\u0026/g, '&')
    .trim();
}

export function parseRabbitholePayload(rawInput: string): ParsedExtractionResult {
  const normalized = unescapeRscPayload(rawInput || '');

  const m3u8Matches = normalized.match(/https?:\/\/[^\s"'<>\\]+?\.m3u8(?:\?[^\s"'<>\\]*)?/gi) || [];
  const m3u8Urls = [...new Set(m3u8Matches.map(cleanMatchedUrl).filter(isSafeHttpUrl))];

  const pageMatches =
    normalized.match(/https?:\/\/(?:www\.)?rabbitholebd\.com\/[^\s"'<>\\]*/gi) || [];
  const pageUrls = [...new Set(pageMatches.map(cleanMatchedUrl).filter(isSafeHttpUrl))];

  const imageMatches =
    normalized.match(
      /https?:\/\/[^\s"'<>\\]+?\.(?:jpg|jpeg|png|webp)(?:\?[^\s"'<>\\]*)?/gi
    ) || [];
  const imageUrls = [...new Set(imageMatches.map(cleanMatchedUrl).filter(isSafeHttpUrl))];

  const channels: ExtractedChannel[] = [];
  const seenChannelIds = new Set<number>();

  const channelBlockRegex =
    /"channelId"\s*:\s*(\d+)[\s\S]{0,1200}?"channelName"\s*:\s*"([^"]+)"[\s\S]{0,1600}?"primaryUrl"\s*:\s*"([^"]+)"/g;
  let chMatch: RegExpExecArray | null;
  while ((chMatch = channelBlockRegex.exec(normalized)) !== null) {
    const channelId = Number(chMatch[1]);
    const channelName = chMatch[2].trim();
    const primaryUrl = cleanMatchedUrl(chMatch[3]);
    if (!seenChannelIds.has(channelId) && isSafeHttpUrl(primaryUrl)) {
      seenChannelIds.add(channelId);
      const snippet = normalized.slice(Math.max(0, chMatch.index - 200), chMatch.index + 1600);
      const descMatch = snippet.match(/"description"\s*:\s*"([^"]*)"/);
      const statusMatch = snippet.match(/"broadcastingStatus"\s*:\s*"([^"]*)"/);
      const posterMatch = snippet.match(/"posterImage"\s*:\s*"([^"]*)"/);
      const bannerMatch = snippet.match(/"(?:bannerURL|landscapeImage)"\s*:\s*"([^"]*)"/);

      channels.push({
        channelId,
        channelName,
        description: descMatch ? descMatch[1].trim() : 'Live Sports Broadcast',
        primaryUrl,
        secondaryUrl: null,
        broadcastingStatus: statusMatch ? statusMatch[1] : 'NOW',
        channelStatus: 'ACTIVE',
        posterImage: posterMatch && isSafeHttpUrl(posterMatch[1]) ? posterMatch[1] : undefined,
        bannerUrl: bannerMatch && isSafeHttpUrl(bannerMatch[1]) ? bannerMatch[1] : undefined,
      });
    }
  }

  const series: ExtractedSeries[] = [];
  const seenSeriesIds = new Set<number>();
  const seriesRegex = /"seriesId"\s*:\s*(\d+)[\s\S]{0,400}?"seriesName"\s*:\s*"([^"]+)"/g;
  let serMatch: RegExpExecArray | null;
  while ((serMatch = seriesRegex.exec(normalized)) !== null) {
    const seriesId = Number(serMatch[1]);
    const seriesName = serMatch[2].trim();
    if (!seenSeriesIds.has(seriesId)) {
      seenSeriesIds.add(seriesId);
      const snippet = normalized.slice(serMatch.index, serMatch.index + 1800);
      const trailerMatch = snippet.match(/"trailerTranscodedURL"\s*:\s*"([^"]+)"/);
      const synopsisMatch = snippet.match(/"synopsis"\s*:\s*"([^"]*)"/);
      const bannerMatch = snippet.match(/"bannerURL"\s*:\s*"([^"]+)"/);
      const posterMatch = snippet.match(/"posterImage"\s*:\s*"([^"]+)"/);
      series.push({
        seriesId,
        seriesName,
        synopsis: synopsisMatch ? synopsisMatch[1].trim() : undefined,
        trailerTranscodedURL:
          trailerMatch && isSafeHttpUrl(trailerMatch[1]) ? cleanMatchedUrl(trailerMatch[1]) : undefined,
        bannerUrl: bannerMatch && isSafeHttpUrl(bannerMatch[1]) ? cleanMatchedUrl(bannerMatch[1]) : undefined,
        posterImage: posterMatch && isSafeHttpUrl(posterMatch[1]) ? cleanMatchedUrl(posterMatch[1]) : undefined,
      });
    }
  }

  const vods: ExtractedVod[] = [];
  const seenVodIds = new Set<number>();
  const vodRegex = /"vodId"\s*:\s*(\d+)[\s\S]{0,400}?"vodName"\s*:\s*"([^"]+)"/g;
  let vMatch: RegExpExecArray | null;
  while ((vMatch = vodRegex.exec(normalized)) !== null) {
    const vodId = Number(vMatch[1]);
    const vodName = vMatch[2].trim();
    if (!seenVodIds.has(vodId)) {
      seenVodIds.add(vodId);
      const snippet = normalized.slice(vMatch.index, vMatch.index + 1600);
      const urlMatch = snippet.match(/"(?:transcodedURL|vodTranscodedURL|vodUrl|primaryUrl)"\s*:\s*"([^"]+\.m3u8[^"]*)"/);
      const synopsisMatch = snippet.match(/"synopsis"\s*:\s*"([^"]*)"/);
      const posterMatch = snippet.match(/"posterImage"\s*:\s*"([^"]+)"/);
      const bannerMatch = snippet.match(/"bannerURL"\s*:\s*"([^"]+)"/);
      vods.push({
        vodId,
        vodName,
        synopsis: synopsisMatch ? synopsisMatch[1].trim() : undefined,
        transcodedUrl: urlMatch && isSafeHttpUrl(urlMatch[1]) ? cleanMatchedUrl(urlMatch[1]) : undefined,
        posterImage: posterMatch && isSafeHttpUrl(posterMatch[1]) ? cleanMatchedUrl(posterMatch[1]) : undefined,
        bannerUrl: bannerMatch && isSafeHttpUrl(bannerMatch[1]) ? cleanMatchedUrl(bannerMatch[1]) : undefined,
      });
    }
  }

  return {
    m3u8Urls,
    pageUrls,
    channels,
    series,
    vods,
    imageUrls,
  };
}

export function rewriteM3u8Manifest(
  manifestText: string,
  baseManifestUrl: string,
  proxyPrefix = '/api/stream-proxy?url='
): string {
  let baseParsed: URL | null = null;
  try {
    baseParsed = new URL(baseManifestUrl);
  } catch {
    baseParsed = null;
  }

  const forwardedTokenParams = ['hdnts', 'Policy', 'Signature', 'Key-Pair-Id'];

  const resolveAndWrap = (uri: string): string => {
    const trimmed = uri.trim();
    if (!trimmed) return trimmed;
    try {
      const resolvedUrl = new URL(trimmed, baseManifestUrl);
      if (baseParsed) {
        for (const key of forwardedTokenParams) {
          const val = baseParsed.searchParams.get(key);
          if (val && !resolvedUrl.searchParams.has(key)) {
            resolvedUrl.searchParams.set(key, val);
          }
        }
      }
      const finalUrl = resolvedUrl.toString();
      if (!isSafeHttpUrl(finalUrl)) return trimmed;
      return `${proxyPrefix}${encodeURIComponent(finalUrl)}`;
    } catch {
      return trimmed;
    }
  };

  return manifestText
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith('#')) {
        return line.replace(/URI="([^"]+)"/g, (_m, uriValue: string) => {
          return `URI="${resolveAndWrap(uriValue)}"`;
        });
      }
      return resolveAndWrap(trimmed);
    })
    .join('\n');
}

export function filterItemsByQuery<T extends { title?: string; vodName?: string; channelName?: string; seriesName?: string; genre?: string; category?: string }>(
  items: T[],
  query: string,
  categoryFilter = 'all'
): T[] {
  const q = query.trim().toLowerCase();
  const cat = categoryFilter.trim().toLowerCase();

  return items.filter((item) => {
    const itemCat = (item.category || '').toLowerCase();
    const itemGenre = (item.genre || '').toLowerCase();
    const matchesCategory =
      cat === 'all' ||
      itemCat === cat ||
      (cat === 'sports' && (itemCat === 'cricket' || itemCat === 'sports' || itemGenre.includes('sport'))) ||
      (cat === 'drama' && (itemCat === 'drama' || itemGenre.includes('drama') || itemGenre.includes('thriller')));

    if (!matchesCategory) return false;
    if (!q) return true;

    const haystack = [
      item.title,
      item.vodName,
      item.channelName,
      item.seriesName,
      item.genre,
      item.category,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();

    return haystack.includes(q);
  });
}

export interface NextActionResult {
  state: 'idle' | 'success' | 'error';
  message: string;
  identifier: string | null;
  isNewUser?: boolean;
  fieldError?: string;
}

export function parseNextActionPayload(rscText: string): NextActionResult {
  if (!rscText || typeof rscText !== 'string') {
    return { state: 'error', message: 'Empty response from upstream server.', identifier: null };
  }
  const lines = rscText.split(/\r?\n/);
  for (const line of lines) {
    if (!line.startsWith('1:')) continue;
    const body = line.slice(2).trim();
    if (body.startsWith('E{')) {
      return {
        state: 'error',
        message: 'Upstream server rejected the request format.',
        identifier: null,
      };
    }
    try {
      const parsed = JSON.parse(body) as {
        state?: string;
        message?: string;
        identifier?: string | null;
        is_new_user?: boolean;
        errors?: { fields?: Record<string, string> };
      };
      const fieldError = parsed.errors?.fields
        ? Object.values(parsed.errors.fields).filter(Boolean).join(', ')
        : undefined;
      return {
        state: parsed.state === 'success' ? 'success' : 'error',
        message:
          parsed.message ||
          fieldError ||
          (parsed.state === 'success' ? 'Success' : 'Request failed'),
        identifier: typeof parsed.identifier === 'string' ? parsed.identifier : null,
        isNewUser: Boolean(parsed.is_new_user),
        fieldError,
      };
    } catch {
      // Continue scanning
    }
  }
  return {
    state: 'error',
    message: 'Could not parse Rabbithole action response.',
    identifier: null,
  };
}

export function parseCookieHeaderString(rawCookieHeader: string): Record<string, string> {
  const jar: Record<string, string> = {};
  if (!rawCookieHeader || typeof rawCookieHeader !== 'string') return jar;
  const clean = rawCookieHeader.replace(/[\r\n]/g, '').trim();
  for (const part of clean.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const name = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (name && val) {
      jar[name] = val;
    }
  }
  return jar;
}

export function mergeSetCookieHeaders(
  existingJar: Record<string, string>,
  setCookieHeaders: string[]
): { jar: Record<string, string>; cookieHeader: string } {
  const jar: Record<string, string> = { ...existingJar };
  for (const raw of setCookieHeaders) {
    if (!raw || typeof raw !== 'string') continue;
    const firstPair = raw.replace(/[\r\n]/g, '').split(';')[0] || '';
    const eqIdx = firstPair.indexOf('=');
    if (eqIdx <= 0) continue;
    const name = firstPair.slice(0, eqIdx).trim();
    const val = firstPair.slice(eqIdx + 1).trim();
    if (!name) continue;
    if (!val || /Max-Age=0\b/i.test(raw)) {
      delete jar[name];
    } else {
      jar[name] = val;
    }
  }
  const cookieHeader = Object.entries(jar)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
  return { jar, cookieHeader };
}

export function normalizeAuthIdentifier(
  rawInput: string,
  mode: 'phone' | 'email'
): { ok: true; identifier: string } | { ok: false; error: string } {
  const trimmed = (rawInput || '').replace(/[\r\n]/g, '').trim();
  if (!trimmed) {
    return {
      ok: false,
      error: mode === 'email' ? 'Enter your email address.' : 'Enter your mobile number.',
    };
  }

  if (mode === 'email') {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      return { ok: false, error: 'Enter a valid email address.' };
    }
    return { ok: true, identifier: trimmed.toLowerCase() };
  }

  // Strip spaces, dashes, parentheses for phone normalization
  const compact = trimmed.replace(/[\s()-]/g, '');
  if (/^01\d{9}$/.test(compact)) {
    return { ok: true, identifier: `+880${compact.slice(1)}` };
  }
  if (/^8801\d{9}$/.test(compact)) {
    return { ok: true, identifier: `+${compact}` };
  }
  if (/^\+\d{8,15}$/.test(compact)) {
    return { ok: true, identifier: compact };
  }
  return {
    ok: false,
    error: 'Enter a valid phone number (e.g. 017XXXXXXXX or +88017XXXXXXXX).',
  };
}

export interface InferredResolveTarget {
  playerContentId: number;
  playerContentType: 'live' | 'vod' | 'series';
  trailer: 0 | 1;
}

export function inferResolveTargetFromUrl(rawUrl: string): InferredResolveTarget | undefined {
  if (!rawUrl || typeof rawUrl !== 'string') return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;

  const vodMatch = trimmed.match(/vod-transcodedVodURL-(\d+)/i);
  if (vodMatch) {
    const id = Number(vodMatch[1]);
    if (Number.isFinite(id) && id > 0) {
      return { playerContentId: id, playerContentType: 'vod', trailer: 0 };
    }
  }

  const seriesTrailerMatch = trimmed.match(/series-trailerTranscodedURL-(\d+)/i);
  if (seriesTrailerMatch) {
    const id = Number(seriesTrailerMatch[1]);
    if (Number.isFinite(id) && id > 0) {
      return { playerContentId: id, playerContentType: 'series', trailer: 1 };
    }
  }

  if (/rro-mnc\.mydex\.tv\/bpk-tv\/202\b/i.test(trimmed)) {
    return { playerContentId: 38, playerContentType: 'live', trailer: 0 };
  }

  const liveRouteMatch = trimmed.match(/rabbitholebd\.com\/live\/(\d+)/i);
  if (liveRouteMatch) {
    const id = Number(liveRouteMatch[1]);
    if (Number.isFinite(id) && id > 0) {
      return { playerContentId: id, playerContentType: 'live', trailer: 0 };
    }
  }

  return undefined;
}

export function isCorsHeaderPermissive(
  allowOriginHeader: string | null | undefined,
  requestOrigin?: string
): boolean {
  if (!allowOriginHeader || typeof allowOriginHeader !== 'string') return false;
  const trimmed = allowOriginHeader.trim();
  if (!trimmed) return false;
  if (trimmed === '*') return true;
  if (!requestOrigin) return false;
  const normalize = (val: string) => val.trim().replace(/\/+$/, '').toLowerCase();
  return normalize(trimmed) === normalize(requestOrigin);
}
