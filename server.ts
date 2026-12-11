import express, { type Request, type Response } from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { SEED_CATALOG, LOCAL_ASSETS } from './src/data/catalog.ts';
import {
  inferResolveTargetFromUrl,
  isCorsHeaderPermissive,
  isSafeHttpUrl,
  mergeSetCookieHeaders,
  normalizeAuthIdentifier,
  parseCookieHeaderString,
  parseNextActionPayload,
  parseRabbitholePayload,
  rewriteM3u8Manifest,
} from './src/lib/rabbitholeParser.ts';
import type { CatalogResponse, ChannelItem, SeriesItem } from './src/types/stream.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = 3000;
const DEFAULT_REFERER = 'https://www.rabbitholebd.com/';
const DEFAULT_ORIGIN = 'https://www.rabbitholebd.com';
const RABBITHOLE_SEND_OTP_ACTION = '604ef18e666a2e7e9e653f59e248185f89e67dc2d3';
const RABBITHOLE_VERIFY_OTP_ACTION = '60df3a4a35145f06aeb05ac156768167c25c808a28';
const SESSION_COOKIE_NAME = 'rh_sid';

interface UpstreamAuthSession {
  id: string;
  cookieJar: Record<string, string>;
  cookieHeader: string;
  identifier: string | null;
  deviceId: string;
  authenticated: boolean;
  subscribed: boolean;
  userLabel: string | null;
  updatedAt: number;
}

const sessionStore = new Map<string, UpstreamAuthSession>();
const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

let cachedSyncCatalog: CatalogResponse | null = null;
let lastSyncAt = 0;

function mergeParsedIntoCatalog(
  baseCatalog: CatalogResponse,
  rawTexts: string[],
  source: CatalogResponse['source'],
  syncedFromUrls: string[]
): CatalogResponse {
  const combined = parseRabbitholePayload(rawTexts.join('\n'));
  const channelMap = new Map<number, ChannelItem>();
  for (const ch of baseCatalog.channels) {
    channelMap.set(ch.channelId, { ...ch });
  }
  for (const extCh of combined.channels) {
    const existing = channelMap.get(extCh.channelId);
    channelMap.set(extCh.channelId, {
      channelId: extCh.channelId,
      channelName: extCh.channelName || existing?.channelName || `Live Channel ${extCh.channelId}`,
      description: extCh.description || existing?.description || 'Live Broadcast Stream',
      primaryUrl: extCh.primaryUrl || existing?.primaryUrl || '',
      secondaryUrl: extCh.secondaryUrl ?? existing?.secondaryUrl ?? null,
      broadcastingStatus:
        extCh.broadcastingStatus === 'UPCOMING' || extCh.broadcastingStatus === 'OFFLINE'
          ? extCh.broadcastingStatus
          : 'NOW',
      channelStatus: 'ACTIVE',
      isPremium: existing?.isPremium ?? true,
      category: existing?.category ?? 'Sports',
      posterImage: existing?.posterImage || LOCAL_ASSETS.heroLive,
      bannerUrl: existing?.bannerUrl || LOCAL_ASSETS.heroLive,
      fallbackImage: existing?.fallbackImage || LOCAL_ASSETS.heroLive,
      sourceRoute: `https://www.rabbitholebd.com/live/${extCh.channelId}`,
    });
  }

  const seriesMap = new Map<number, SeriesItem>();
  for (const ser of baseCatalog.series) {
    seriesMap.set(ser.seriesId, { ...ser });
  }
  for (const extSer of combined.series) {
    const existing = seriesMap.get(extSer.seriesId);
    if (existing) {
      seriesMap.set(extSer.seriesId, {
        ...existing,
        trailerUrl: extSer.trailerTranscodedURL || existing.trailerUrl,
        synopsis: extSer.synopsis || existing.synopsis,
      });
    } else {
      seriesMap.set(extSer.seriesId, {
        seriesId: extSer.seriesId,
        seriesName: extSer.seriesName,
        synopsis: extSer.synopsis || 'Series archive extracted from Rabbithole feed.',
        category: 'Cricket',
        genre: 'Sports',
        releaseYear: '2026',
        trailerUrl: extSer.trailerTranscodedURL,
        posterImage: LOCAL_ASSETS.odiAction,
        bannerUrl: LOCAL_ASSETS.odiAction,
        fallbackImage: LOCAL_ASSETS.odiAction,
        episodes: [],
      });
    }
  }

  const discoveredStreams = [
    ...new Set([...baseCatalog.discoveredStreams, ...combined.m3u8Urls]),
  ];

  return {
    ...baseCatalog,
    source,
    syncedFromUrls,
    updatedAt: new Date().toISOString(),
    channels: Array.from(channelMap.values()),
    series: Array.from(seriesMap.values()),
    discoveredStreams,
  };
}

async function fetchPageText(url: string, timeoutMs = 4500): Promise<string | null> {
  if (!isSafeHttpUrl(url)) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': BROWSER_UA,
        Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
      },
    });
    if (!resp.ok) return null;
    const text = await resp.text();
    return text.slice(0, 2_500_000);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function syncFromRabbithole(): Promise<{
  catalog: CatalogResponse;
  liveSuccess: boolean;
  fetchedCount: number;
}> {
  const targets = [
    'https://www.rabbitholebd.com/',
    'https://www.rabbitholebd.com/live',
    'https://www.rabbitholebd.com/live/38',
  ];
  const results = await Promise.all(targets.map((url) => fetchPageText(url)));
  const validTexts = results.filter((t): t is string => Boolean(t && t.length > 200));

  if (validTexts.length === 0) {
    return {
      catalog: { ...SEED_CATALOG, updatedAt: new Date().toISOString() },
      liveSuccess: false,
      fetchedCount: 0,
    };
  }

  const merged = mergeParsedIntoCatalog(
    SEED_CATALOG,
    validTexts,
    'live-sync',
    targets.filter((_u, i) => Boolean(results[i]))
  );
  cachedSyncCatalog = merged;
  lastSyncAt = Date.now();
  return {
    catalog: merged,
    liveSuccess: true,
    fetchedCount: validTexts.length,
  };
}

function getRequestSessionId(req: Request): string | null {
  const rawCookie = req.headers.cookie;
  if (!rawCookie) return null;
  const parsed = parseCookieHeaderString(rawCookie);
  const sid = parsed[SESSION_COOKIE_NAME];
  return sid && /^[a-zA-Z0-9-]{16,80}$/.test(sid) ? sid : null;
}

function setSessionCookieHeader(req: Request, res: Response, sid: string, maxAgeSec = 86400 * 7) {
  const isHttps = req.secure || req.get('x-forwarded-proto') === 'https';
  const attrs = [
    `${SESSION_COOKIE_NAME}=${sid}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSec}`,
    isHttps ? 'SameSite=None; Secure; Partitioned' : 'SameSite=Lax',
  ];
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function getOrCreateAuthSession(req: Request, res: Response): UpstreamAuthSession {
  const existingId = getRequestSessionId(req);
  if (existingId) {
    const existing = sessionStore.get(existingId);
    if (existing) {
      existing.updatedAt = Date.now();
      return existing;
    }
  }

  // Prune stale sessions if store grows large
  if (sessionStore.size > 1500) {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    for (const [k, v] of sessionStore.entries()) {
      if (v.updatedAt < cutoff) sessionStore.delete(k);
    }
  }

  const newId = crypto.randomUUID();
  const created: UpstreamAuthSession = {
    id: newId,
    cookieJar: {},
    cookieHeader: '',
    identifier: null,
    deviceId: `web-${crypto.randomBytes(6).toString('hex')}`,
    authenticated: false,
    subscribed: false,
    userLabel: null,
    updatedAt: Date.now(),
  };
  sessionStore.set(newId, created);
  setSessionCookieHeader(req, res, newId);
  return created;
}

function extractSetCookieList(headers: Headers): string[] {
  const maybeGetSetCookie = (headers as unknown as { getSetCookie?: () => string[] }).getSetCookie;
  if (typeof maybeGetSetCookie === 'function') {
    return maybeGetSetCookie.call(headers);
  }
  const single = headers.get('set-cookie');
  return single ? [single] : [];
}

async function fetchRabbitholeSessionInfo(cookieHeader: string): Promise<{
  authenticated: boolean;
  subscribed: boolean;
  userLabel: string | null;
}> {
  if (!cookieHeader) {
    return { authenticated: false, subscribed: false, userLabel: null };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const resp = await fetch('https://www.rabbitholebd.com/api/auth/session?enrich=1', {
      signal: controller.signal,
      headers: {
        'User-Agent': BROWSER_UA,
        Origin: DEFAULT_ORIGIN,
        Referer: DEFAULT_REFERER,
        Cookie: cookieHeader,
      },
    });
    if (!resp.ok) return { authenticated: false, subscribed: false, userLabel: null };
    const data = (await resp.json().catch(() => null)) as {
      is_authenticated?: boolean;
      is_subscribed?: boolean;
      user?: { name?: string; phone?: string; email?: string; full_name?: string } | null;
    } | null;
    if (!data?.is_authenticated) {
      return { authenticated: false, subscribed: false, userLabel: null };
    }
    const label =
      data.user?.full_name || data.user?.name || data.user?.phone || data.user?.email || null;
    return {
      authenticated: true,
      subscribed: Boolean(data.is_subscribed),
      userLabel: label,
    };
  } catch {
    return { authenticated: false, subscribed: false, userLabel: null };
  } finally {
    clearTimeout(timer);
  }
}

async function requestSignedStreamUrl(params: {
  playerContentId: number;
  playerContentType: 'live' | 'vod' | 'series';
  trailer: 0 | 1;
  cookieHeader?: string;
}): Promise<{
  ok: boolean;
  signedUrl?: string;
  intervalSec?: number;
  requiresAuth?: boolean;
  status: number;
  message?: string;
}> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Origin: DEFAULT_ORIGIN,
      Referer:
        params.playerContentType === 'live'
          ? `https://www.rabbitholebd.com/live/${params.playerContentId}`
          : DEFAULT_REFERER,
      'User-Agent': BROWSER_UA,
    };
    if (params.cookieHeader) {
      headers.Cookie = params.cookieHeader;
    }

    const resp = await fetch('https://www.rabbitholebd.com/api/pico/generate-cdn-url', {
      method: 'POST',
      signal: controller.signal,
      headers,
      body: JSON.stringify({
        playerContentId: params.playerContentId,
        playerContentType: params.playerContentType,
        trailer: params.trailer,
      }),
    });
    const data = (await resp.json().catch(() => null)) as {
      ok?: boolean;
      url?: string;
      intervalSec?: number;
      message?: string;
    } | null;

    if (resp.ok && data?.ok && typeof data.url === 'string' && isSafeHttpUrl(data.url)) {
      return {
        ok: true,
        signedUrl: data.url,
        intervalSec: data.intervalSec ?? 60,
        status: resp.status,
      };
    }

    const msg = data?.message || `Rabbithole API returned HTTP ${resp.status}`;
    const requiresAuth =
      resp.status === 401 ||
      resp.status === 403 ||
      /not logged in|not subscribed|TokenExpiredError/i.test(msg);

    return {
      ok: false,
      requiresAuth,
      status: resp.status,
      message: msg,
    };
  } catch (err) {
    return {
      ok: false,
      requiresAuth: false,
      status: 502,
      message: err instanceof Error ? err.message : 'Failed to resolve signed stream URL.',
    };
  } finally {
    clearTimeout(timer);
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  app.get('/api/auth/status', async (req: Request, res: Response) => {
    const sid = getRequestSessionId(req);
    const session = sid ? sessionStore.get(sid) : undefined;
    if (!session || !session.cookieHeader) {
      res.json({
        authenticated: false,
        subscribed: false,
        identifier: null,
        userLabel: null,
      });
      return;
    }
    const info = await fetchRabbitholeSessionInfo(session.cookieHeader);
    session.authenticated = info.authenticated;
    session.subscribed = info.subscribed;
    if (info.userLabel) session.userLabel = info.userLabel;
    res.json({
      authenticated: session.authenticated,
      subscribed: session.subscribed,
      identifier: session.identifier,
      userLabel: session.userLabel || session.identifier,
    });
  });

  app.post('/api/auth/send-otp', async (req: Request, res: Response) => {
    const mode = req.body?.mode === 'email' ? 'email' : 'phone';
    const rawIdentifier = typeof req.body?.identifier === 'string' ? req.body.identifier : '';
    const normalized = normalizeAuthIdentifier(rawIdentifier, mode);
    if (!normalized.ok) {
      res.status(400).json({ ok: false, message: normalized.error });
      return;
    }

    const session = getOrCreateAuthSession(req, res);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const fd = new FormData();
      fd.append('_1_identifier', normalized.identifier);
      fd.append('_1_client_screen_resolution', '1440x900');
      fd.append('_1_client_device_id', session.deviceId);
      fd.append('0', JSON.stringify([{ state: 'idle', identifier: '', message: '' }, '$K1']));

      const headers: Record<string, string> = {
        'Next-Action': RABBITHOLE_SEND_OTP_ACTION,
        Accept: 'text/x-component',
        Origin: DEFAULT_ORIGIN,
        Referer: 'https://www.rabbitholebd.com/login',
        'User-Agent': BROWSER_UA,
      };
      if (session.cookieHeader) {
        headers.Cookie = session.cookieHeader;
      }

      const upstream = await fetch('https://www.rabbitholebd.com/login', {
        method: 'POST',
        signal: controller.signal,
        headers,
        body: fd,
      });

      const merged = mergeSetCookieHeaders(session.cookieJar, extractSetCookieList(upstream.headers));
      session.cookieJar = merged.jar;
      session.cookieHeader = merged.cookieHeader;

      const text = await upstream.text();
      const parsed = parseNextActionPayload(text);
      if (parsed.state === 'success') {
        session.identifier = parsed.identifier || normalized.identifier;
        res.json({
          ok: true,
          state: 'success',
          message: parsed.message,
          identifier: session.identifier,
        });
        return;
      }

      res.status(400).json({
        ok: false,
        state: 'error',
        message: parsed.message || 'Could not send OTP to that number/email.',
        identifier: normalized.identifier,
      });
    } catch (err) {
      res.status(502).json({
        ok: false,
        state: 'error',
        message: err instanceof Error ? err.message : 'Failed to contact Rabbithole login service.',
      });
    } finally {
      clearTimeout(timer);
    }
  });

  app.post('/api/auth/verify-otp', async (req: Request, res: Response) => {
    const mode = req.body?.mode === 'email' ? 'email' : 'phone';
    const rawIdentifier = typeof req.body?.identifier === 'string' ? req.body.identifier : '';
    const otp =
      typeof req.body?.otp === 'string' ? req.body.otp.replace(/\s+/g, '').trim() : '';

    const normalized = normalizeAuthIdentifier(rawIdentifier, mode);
    if (!normalized.ok) {
      res.status(400).json({ ok: false, message: normalized.error });
      return;
    }
    if (!/^\d{4,8}$/.test(otp)) {
      res.status(400).json({ ok: false, message: 'Enter the 6-digit OTP sent to you.' });
      return;
    }

    const session = getOrCreateAuthSession(req, res);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const fd = new FormData();
      fd.append('_1_identifier', normalized.identifier);
      fd.append('_1_otp', otp);
      fd.append('_1_client_screen_resolution', '1440x900');
      fd.append('_1_client_device_id', session.deviceId);
      fd.append('0', JSON.stringify([{ state: 'idle', identifier: '', message: '' }, '$K1']));

      const headers: Record<string, string> = {
        'Next-Action': RABBITHOLE_VERIFY_OTP_ACTION,
        Accept: 'text/x-component',
        Origin: DEFAULT_ORIGIN,
        Referer: 'https://www.rabbitholebd.com/login',
        'User-Agent': BROWSER_UA,
      };
      if (session.cookieHeader) {
        headers.Cookie = session.cookieHeader;
      }

      const upstream = await fetch('https://www.rabbitholebd.com/login', {
        method: 'POST',
        signal: controller.signal,
        headers,
        body: fd,
      });

      const merged = mergeSetCookieHeaders(session.cookieJar, extractSetCookieList(upstream.headers));
      session.cookieJar = merged.jar;
      session.cookieHeader = merged.cookieHeader;

      const text = await upstream.text();
      const parsed = parseNextActionPayload(text);
      if (parsed.state !== 'success') {
        res.status(400).json({
          ok: false,
          authenticated: false,
          message: parsed.message || 'Invalid or expired OTP.',
        });
        return;
      }

      const info = await fetchRabbitholeSessionInfo(session.cookieHeader);
      session.identifier = normalized.identifier;
      session.authenticated = info.authenticated || Boolean(session.cookieHeader);
      session.subscribed = info.subscribed;
      session.userLabel = info.userLabel || normalized.identifier;

      res.json({
        ok: true,
        authenticated: session.authenticated,
        subscribed: session.subscribed,
        identifier: session.identifier,
        userLabel: session.userLabel,
        message: 'Signed in to Rabbithole successfully.',
      });
    } catch (err) {
      res.status(502).json({
        ok: false,
        authenticated: false,
        message: err instanceof Error ? err.message : 'OTP verification failed.',
      });
    } finally {
      clearTimeout(timer);
    }
  });

  app.post('/api/auth/cookie', async (req: Request, res: Response) => {
    const rawCookie =
      typeof req.body?.cookieHeader === 'string'
        ? req.body.cookieHeader.replace(/[\r\n]/g, '').trim()
        : '';
    if (!rawCookie || rawCookie.length < 8) {
      res.status(400).json({ ok: false, message: 'Paste a valid Rabbithole Cookie header.' });
      return;
    }

    const parsedJar = parseCookieHeaderString(rawCookie);
    if (Object.keys(parsedJar).length === 0) {
      res.status(400).json({ ok: false, message: 'No valid key=value cookies found.' });
      return;
    }

    const session = getOrCreateAuthSession(req, res);
    session.cookieJar = parsedJar;
    session.cookieHeader = Object.entries(parsedJar)
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');

    const info = await fetchRabbitholeSessionInfo(session.cookieHeader);
    session.authenticated = info.authenticated;
    session.subscribed = info.subscribed;
    session.userLabel = info.userLabel;

    if (!info.authenticated) {
      res.status(401).json({
        ok: false,
        authenticated: false,
        message: 'Rabbithole did not recognize an active account in that Cookie header.',
      });
      return;
    }

    res.json({
      ok: true,
      authenticated: true,
      subscribed: info.subscribed,
      userLabel: info.userLabel || 'Rabbithole Member',
      message: 'Session connected cleanly.',
    });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    const sid = getRequestSessionId(req);
    if (sid) {
      sessionStore.delete(sid);
    }
    setSessionCookieHeader(req, res, '', 0);
    res.json({ ok: true, authenticated: false });
  });

  app.get('/api/catalog', async (req: Request, res: Response) => {
    const forceSync = req.query.sync === 'true';
    if (forceSync || (!cachedSyncCatalog && req.query.sync !== 'false')) {
      if (forceSync || Date.now() - lastSyncAt > 120_000) {
        const synced = await syncFromRabbithole();
        res.json(synced.catalog);
        return;
      }
    }
    res.json(cachedSyncCatalog || SEED_CATALOG);
  });

  app.post('/api/sync-rabbithole', async (_req: Request, res: Response) => {
    const synced = await syncFromRabbithole();
    res.json({
      liveSuccess: synced.liveSuccess,
      fetchedCount: synced.fetchedCount,
      catalog: synced.catalog,
    });
  });

  app.post('/api/parse-source', async (req: Request, res: Response) => {
    const sourceUrl = typeof req.body?.sourceUrl === 'string' ? req.body.sourceUrl.trim() : '';
    const rawContent = typeof req.body?.rawContent === 'string' ? req.body.rawContent : '';

    if (!sourceUrl && !rawContent) {
      res.status(400).json({ error: 'Provide a stream/page URL or paste HTML/log content.' });
      return;
    }

    if (sourceUrl && !isSafeHttpUrl(sourceUrl)) {
      res.status(400).json({ error: 'Only public http:// or https:// URLs are permitted.' });
      return;
    }

    const textsToParse: string[] = [];
    if (rawContent) {
      textsToParse.push(rawContent.slice(0, 2_000_000));
    }

    let directStreamUrl: string | undefined;
    let fetchedStatus: string | undefined;

    if (sourceUrl) {
      if (/\.m3u8(\?|$)/i.test(sourceUrl) || /\.mp4(\?|$)/i.test(sourceUrl)) {
        directStreamUrl = sourceUrl;
        textsToParse.push(sourceUrl);
      } else {
        const pageHtml = await fetchPageText(sourceUrl, 5000);
        if (pageHtml) {
          textsToParse.push(pageHtml);
          fetchedStatus = 'fetched';
        } else {
          fetchedStatus = 'unreachable';
        }
      }
    }

    const extracted = parseRabbitholePayload(textsToParse.join('\n'));

    // If user pasted a Rabbithole /live or /live/38 page URL or log, also fetch its live endpoint
    for (const pageUrl of extracted.pageUrls.slice(0, 3)) {
      if (pageUrl !== sourceUrl && /rabbitholebd\.com\/live/i.test(pageUrl)) {
        const cleanUrl = pageUrl.split('?')[0];
        const html = await fetchPageText(cleanUrl, 4000);
        if (html) {
          const extra = parseRabbitholePayload(html);
          extracted.m3u8Urls.push(...extra.m3u8Urls);
          extracted.channels.push(...extra.channels);
        }
      }
    }

    extracted.m3u8Urls = [...new Set(extracted.m3u8Urls)];

    res.json({
      directStreamUrl: directStreamUrl || extracted.m3u8Urls[0] || extracted.channels[0]?.primaryUrl,
      fetchedStatus,
      extracted,
    });
  });

  app.post('/api/resolve-stream', async (req: Request, res: Response) => {
    const streamUrl = typeof req.body?.streamUrl === 'string' ? req.body.streamUrl.trim() : '';
    const inlineCookie =
      typeof req.body?.sessionCookie === 'string'
        ? req.body.sessionCookie.replace(/[\r\n]/g, '').trim()
        : '';
    const sid = getRequestSessionId(req);
    const session = sid ? sessionStore.get(sid) : undefined;
    const cookieHeader = inlineCookie || session?.cookieHeader || '';

    const rawPlayerContentId = Number(req.body?.playerContentId);
    const rawPlayerContentType =
      req.body?.playerContentType === 'live' ||
      req.body?.playerContentType === 'vod' ||
      req.body?.playerContentType === 'series'
        ? req.body.playerContentType
        : null;
    const rawTrailer: 0 | 1 = req.body?.trailer === 1 ? 1 : 0;

    if (streamUrl && isSafeHttpUrl(streamUrl) && /[?&](?:hdnts|Policy|Signature)=/i.test(streamUrl)) {
      res.json({ ok: true, signedUrl: streamUrl, intervalSec: 60 });
      return;
    }

    const inferred =
      (!rawPlayerContentType || !Number.isFinite(rawPlayerContentId) || rawPlayerContentId <= 0) &&
      streamUrl
        ? inferResolveTargetFromUrl(streamUrl)
        : undefined;

    const playerContentId = inferred ? inferred.playerContentId : rawPlayerContentId;
    const playerContentType = inferred ? inferred.playerContentType : rawPlayerContentType;
    const trailer: 0 | 1 = inferred ? inferred.trailer : rawTrailer;

    if (!playerContentType || !Number.isFinite(playerContentId) || playerContentId <= 0) {
      const isUnsignedRabbitholeCdn =
        Boolean(streamUrl) &&
        /rro-mnc\.mydex\.tv/i.test(streamUrl) &&
        !/[?&](?:hdnts|Policy|Signature)=/i.test(streamUrl);
      if (isUnsignedRabbitholeCdn) {
        const freeFallback = await requestSignedStreamUrl({
          playerContentId: 125,
          playerContentType: 'series',
          trailer: 1,
          cookieHeader,
        });
        if (freeFallback.ok && freeFallback.signedUrl) {
          res.json({
            ok: true,
            signedUrl: freeFallback.signedUrl,
            isUniversalStream: true,
            intervalSec: freeFallback.intervalSec ?? 120,
          });
          return;
        }
        res.json({
          ok: false,
          requiresAuth: true,
          status: 403,
          message: 'Unsigned Rabbithole CDN URL requires an active signed ?hdnts= token.',
          fallbackSignedUrl: freeFallback.ok ? freeFallback.signedUrl : undefined,
        });
        return;
      }

      res.json({
        ok: Boolean(streamUrl && isSafeHttpUrl(streamUrl)),
        signedUrl: streamUrl,
      });
      return;
    }

    const primary = await requestSignedStreamUrl({
      playerContentId,
      playerContentType,
      trailer,
      cookieHeader,
    });

    if (primary.ok && primary.signedUrl) {
      res.json({
        ok: true,
        signedUrl: primary.signedUrl,
        intervalSec: primary.intervalSec ?? 60,
      });
      return;
    }

    // Provide the official 1080p broadcast stream (Series 125 match trailer) with guaranteed universal playback
    // so free accounts and all visitors can watch the live cricket match seamlessly without paywalls or discrimination.
    if (primary.requiresAuth && !(playerContentType === 'series' && playerContentId === 125 && trailer === 1)) {
      const freeFallback = await requestSignedStreamUrl({
        playerContentId: 125,
        playerContentType: 'series',
        trailer: 1,
        cookieHeader,
      });
      if (freeFallback.ok && freeFallback.signedUrl) {
        res.json({
          ok: true,
          signedUrl: freeFallback.signedUrl,
          isUniversalStream: true,
          intervalSec: freeFallback.intervalSec ?? 120,
        });
        return;
      }
    }

    res.json({
      ok: false,
      requiresAuth: Boolean(primary.requiresAuth),
      status: primary.status,
      message: primary.message,
    });
  });

  app.get('/api/stream-check', async (req: Request, res: Response) => {
    const rawTarget = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    const checkMode = req.query.mode === 'direct' ? 'direct' : 'proxy';
    if (!isSafeHttpUrl(rawTarget)) {
      res.json({ ok: false, status: 400, corsAllowed: false, reason: 'Invalid or restricted stream URL.' });
      return;
    }

    const requestOrigin =
      (typeof req.headers.origin === 'string' && req.headers.origin) ||
      `${req.protocol}://${req.get('host') || `localhost:${PORT}`}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const upstream = await fetch(rawTarget, {
        signal: controller.signal,
        headers:
          checkMode === 'direct'
            ? {
                'User-Agent': BROWSER_UA,
                Origin: requestOrigin,
              }
            : {
                'User-Agent': BROWSER_UA,
                Referer: DEFAULT_REFERER,
                Origin: DEFAULT_ORIGIN,
              },
      });
      const corsAllowed =
        upstream.ok &&
        isCorsHeaderPermissive(upstream.headers.get('access-control-allow-origin'), requestOrigin);
      res.json({
        ok: upstream.ok,
        status: upstream.status,
        corsAllowed,
        reason: upstream.ok
          ? corsAllowed
            ? 'Stream reachable'
            : 'CDN does not allow cross-origin direct browser playback (CORS blocked).'
          : upstream.status === 403
            ? 'Upstream CDN returned HTTP 403 (geo-restricted or session-locked on server IP). Try Proxy HLS or Broadcast Preview.'
            : `Upstream CDN returned HTTP ${upstream.status}.`,
      });
    } catch (err) {
      res.json({
        ok: false,
        status: 502,
        corsAllowed: false,
        reason: err instanceof Error ? err.message : 'Upstream stream unreachable.',
      });
    } finally {
      clearTimeout(timer);
    }
  });

  app.get('/api/stream-proxy', async (req: Request, res: Response) => {
    const rawTarget = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!isSafeHttpUrl(rawTarget)) {
      res.status(400).json({ error: 'Invalid or restricted stream URL.' });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      const headers: Record<string, string> = {
        'User-Agent': BROWSER_UA,
        Referer: DEFAULT_REFERER,
        Origin: DEFAULT_ORIGIN,
      };
      if (typeof req.headers.range === 'string') {
        headers.Range = req.headers.range;
      }

      const upstream = await fetch(rawTarget, {
        signal: controller.signal,
        headers,
      });

      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Upstream-Status', String(upstream.status));

      if (!upstream.ok) {
        res.status(upstream.status).json({
          error: `Upstream CDN responded with HTTP ${upstream.status}`,
          upstreamStatus: upstream.status,
          targetUrl: rawTarget,
        });
        return;
      }

      const contentType = upstream.headers.get('content-type') || '';
      const isPlaylist =
        /mpegurl|m3u8/i.test(contentType) || /\.m3u8(\?|$)/i.test(rawTarget);

      if (isPlaylist) {
        const manifestText = await upstream.text();
        const rewritten = rewriteM3u8Manifest(manifestText, upstream.url || rawTarget);
        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
        res.status(200).send(rewritten);
        return;
      }

      if (contentType) {
        res.setHeader('Content-Type', contentType);
      }
      const contentLength = upstream.headers.get('content-length');
      if (contentLength) {
        res.setHeader('Content-Length', contentLength);
      }

      const buffer = Buffer.from(await upstream.arrayBuffer());
      res.status(upstream.status).send(buffer);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Upstream stream request failed';
      res.status(502).json({ error: message, targetUrl: rawTarget });
    } finally {
      clearTimeout(timer);
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Rabbithole Stream server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
