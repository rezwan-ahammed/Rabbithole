import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  isSafeHttpUrl,
  parseRabbitholePayload,
  rewriteM3u8Manifest,
  filterItemsByQuery,
  buildProxyStreamUrl,
  parseNextActionPayload,
  mergeSetCookieHeaders,
  normalizeAuthIdentifier,
  inferResolveTargetFromUrl,
  isCorsHeaderPermissive,
} from './rabbitholeParser.ts';

describe('isSafeHttpUrl', () => {
  it('allows public https and http stream URLs', () => {
    assert.equal(isSafeHttpUrl('https://rro-mnc.mydex.tv/bpk-tv/202/default/index.m3u8'), true);
    assert.equal(isSafeHttpUrl('https://www.rabbitholebd.com/live/38'), true);
  });

  it('blocks localhost, metadata IPs, private LAN ranges, and unsafe schemes', () => {
    assert.equal(isSafeHttpUrl('http://localhost:3000/api/catalog'), false);
    assert.equal(isSafeHttpUrl('http://127.0.0.1/admin'), false);
    assert.equal(isSafeHttpUrl('http://169.254.169.254/latest/meta-data/'), false);
    assert.equal(isSafeHttpUrl('http://192.168.1.10/stream.m3u8'), false);
    assert.equal(isSafeHttpUrl('http://10.0.0.5/stream.m3u8'), false);
    assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
    assert.equal(isSafeHttpUrl('file:///etc/passwd'), false);
  });
});

describe('parseRabbitholePayload', () => {
  it('extracts channels, series trailers, and m3u8 URLs from Next.js RSC HTML chunks', () => {
    const sampleHtml = `
      <script>self.__next_f.push([1,"{\\"channelId\\":38,\\"channelName\\":\\"Bangladesh VS South Africa | LIVE \\",\\"description\\":\\"Series: Bangladesh tour of South Africa 2026\\",\\"primaryUrl\\":\\"https://rro-mnc.mydex.tv/bpk-tv/202/default/index.m3u8\\",\\"broadcastingStatus\\":\\"NOW\\"}"])</script>
      <script>self.__next_f.push([1,"{\\"seriesId\\":125,\\"seriesName\\":\\"Bangladesh tour of South Africa, 2017\\",\\"trailerTranscodedURL\\":\\"https://rro-mnc.mydex.tv/bpk-vod/rro-mnc/default/series-trailerTranscodedURL-125/index.m3u8\\"}"])</script>
    `;

    const result = parseRabbitholePayload(sampleHtml);
    assert.equal(result.channels.length, 1);
    assert.equal(result.channels[0].channelId, 38);
    assert.equal(
      result.channels[0].primaryUrl,
      'https://rro-mnc.mydex.tv/bpk-tv/202/default/index.m3u8'
    );
    assert.equal(result.series.length, 1);
    assert.equal(result.series[0].seriesId, 125);
    assert.equal(result.m3u8Urls.length, 2);
  });

  it('extracts rabbithole URLs from browser network log dumps', () => {
    const logDump = `
      23:01:02 load
      https://www.rabbitholebd.com/live/38?_rsc=1p-R_iEY6bj0jY31
      23:01:02 load
      https://www.rabbitholebd.com/subscription
    `;
    const result = parseRabbitholePayload(logDump);
    assert.equal(result.pageUrls.length, 2);
    assert.ok(result.pageUrls[0].includes('rabbitholebd.com/live/38'));
  });
});

describe('rewriteM3u8Manifest', () => {
  it('rewrites relative segments, variant playlists, and EXT-X-KEY URIs through proxy', () => {
    const manifest = [
      '#EXTM3U',
      '#EXT-X-VERSION:3',
      '#EXT-X-KEY:METHOD=AES-128,URI="keys/enc.key"',
      '#EXT-X-STREAM-INF:BANDWIDTH=1200000,RESOLUTION=1280x720',
      '720p/stream.m3u8?token=abc',
      '#EXTINF:4.000,',
      '/bpk-tv/202/seg-001.ts',
    ].join('\n');

    const rewritten = rewriteM3u8Manifest(
      manifest,
      'https://rro-mnc.mydex.tv/bpk-tv/202/default/index.m3u8'
    );

    assert.ok(
      rewritten.includes(
        'URI="/api/stream-proxy?url=' +
          encodeURIComponent('https://rro-mnc.mydex.tv/bpk-tv/202/default/keys/enc.key') +
          '"'
      )
    );
    assert.ok(
      rewritten.includes(
        '/api/stream-proxy?url=' +
          encodeURIComponent('https://rro-mnc.mydex.tv/bpk-tv/202/default/720p/stream.m3u8?token=abc')
      )
    );
    assert.ok(
      rewritten.includes(
        '/api/stream-proxy?url=' +
          encodeURIComponent('https://rro-mnc.mydex.tv/bpk-tv/202/seg-001.ts')
      )
    );
  });

  it('propagates hdnts signed query tokens onto relative variant playlists and segments', () => {
    const manifest = [
      '#EXTM3U',
      '#EXT-X-STREAM-INF:BANDWIDTH=2140000',
      'video=1890626.m3u8',
      '#EXTINF:4.0,',
      'seg-1.ts',
    ].join('\n');

    const rewritten = rewriteM3u8Manifest(
      manifest,
      'https://rro-mnc.mydex.tv/bpk-vod/default/index.m3u8?hdnts=st=100~exp=200~hmac=abc'
    );

    assert.ok(
      rewritten.includes(
        encodeURIComponent(
          'https://rro-mnc.mydex.tv/bpk-vod/default/video=1890626.m3u8?hdnts=st%3D100%7Eexp%3D200%7Ehmac%3Dabc'
        )
      )
    );
    assert.ok(
      rewritten.includes(
        encodeURIComponent(
          'https://rro-mnc.mydex.tv/bpk-vod/default/seg-1.ts?hdnts=st%3D100%7Eexp%3D200%7Ehmac%3Dabc'
        )
      )
    );
  });

  it('returns empty string for unsafe proxy targets', () => {
    assert.equal(buildProxyStreamUrl('http://127.0.0.1/test.m3u8'), '');
  });
});

describe('filterItemsByQuery', () => {
  it('filters catalog entries by category and search text', () => {
    const items = [
      { vodName: 'South Africa vs Bangladesh | 3rd ODI', category: 'Cricket', genre: 'Sports' },
      { vodName: 'Aynabaji Original Series', category: 'Drama', genre: 'Thriller' },
    ];
    assert.equal(filterItemsByQuery(items, 'odi', 'sports').length, 1);
    assert.equal(filterItemsByQuery(items, 'aynabaji', 'drama').length, 1);
    assert.equal(filterItemsByQuery(items, 'aynabaji', 'sports').length, 0);
  });
});

describe('Rabbithole auth helpers', () => {
  it('parses Next-Action flight responses cleanly', () => {
    const successPayload =
      '0:{"a":"$@1"}\n1:{"state":"success","message":"OTP sent successfully","identifier":"+8801711000000"}\n';
    const parsed = parseNextActionPayload(successPayload);
    assert.equal(parsed.state, 'success');
    assert.equal(parsed.identifier, '+8801711000000');
    assert.equal(parsed.message, 'OTP sent successfully');

    const errorPayload =
      '1:{"state":"error","message":"Validation failed","identifier":null,"errors":{"fields":{"identifier":"Invalid format"}}}\n';
    const parsedErr = parseNextActionPayload(errorPayload);
    assert.equal(parsedErr.state, 'error');
    assert.equal(parsedErr.fieldError, 'Invalid format');
  });

  it('merges Set-Cookie headers while stripping CRLF and clearing Max-Age=0 cookies', () => {
    const first = mergeSetCookieHeaders({}, [
      'ott_browsing_host=www.rabbitholebd.com; Path=/; HttpOnly',
      'ott_access_token=abc123; Path=/; Secure',
    ]);
    assert.equal(first.jar.ott_access_token, 'abc123');
    assert.ok(first.cookieHeader.includes('ott_access_token=abc123'));

    const updated = mergeSetCookieHeaders(first.jar, [
      'ott_access_token=; Path=/; Max-Age=0',
      'ott_refresh=xyz999; Path=/',
    ]);
    assert.equal(updated.jar.ott_access_token, undefined);
    assert.equal(updated.jar.ott_refresh, 'xyz999');
  });

  it('normalizes Bangladeshi phone numbers and email identifiers', () => {
    assert.deepEqual(normalizeAuthIdentifier('01711-223344', 'phone'), {
      ok: true,
      identifier: '+8801711223344',
    });
    assert.deepEqual(normalizeAuthIdentifier('8801812345678', 'phone'), {
      ok: true,
      identifier: '+8801812345678',
    });
    assert.deepEqual(normalizeAuthIdentifier('User@Example.COM', 'email'), {
      ok: true,
      identifier: 'user@example.com',
    });
    assert.equal(normalizeAuthIdentifier('123', 'phone').ok, false);
    assert.equal(normalizeAuthIdentifier('not-an-email', 'email').ok, false);
  });

  it('infers Rabbithole resolve targets from unsigned CDN and route URLs', () => {
    assert.deepEqual(
      inferResolveTargetFromUrl(
        'https://rro-mnc.mydex.tv/bpk-vod/rro-mnc/default/vod-transcodedVodURL-2093-1794902447223/vod-transcodedVodURL-2093-1794902447223/index.m3u8'
      ),
      { playerContentId: 2093, playerContentType: 'vod', trailer: 0 }
    );
    assert.deepEqual(
      inferResolveTargetFromUrl(
        'https://rro-mnc.mydex.tv/bpk-vod/rro-mnc/default/series-trailerTranscodedURL-125-1788955073131/series-trailerTranscodedURL-125-1788955073131/index.m3u8'
      ),
      { playerContentId: 125, playerContentType: 'series', trailer: 1 }
    );
    assert.deepEqual(
      inferResolveTargetFromUrl('https://rro-mnc.mydex.tv/bpk-tv/202/default/index.m3u8'),
      { playerContentId: 38, playerContentType: 'live', trailer: 0 }
    );
    assert.equal(inferResolveTargetFromUrl('https://example.com/other.m3u8'), undefined);
  });

  it('evaluates Access-Control-Allow-Origin headers accurately for direct HLS CORS', () => {
    assert.equal(isCorsHeaderPermissive('*', 'http://localhost:3000'), true);
    assert.equal(isCorsHeaderPermissive('https://app.example.com/', 'https://app.example.com'), true);
    assert.equal(
      isCorsHeaderPermissive('https://www.rabbitholebd.com', 'http://localhost:3000'),
      false
    );
    assert.equal(isCorsHeaderPermissive(null, 'http://localhost:3000'), false);
    assert.equal(isCorsHeaderPermissive('', 'http://localhost:3000'), false);
  });
});
