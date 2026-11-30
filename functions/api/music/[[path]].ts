/**
 * Cloudflare Pages Function — automatically deployed from /functions/api/music/[[path]].ts.
 *
 * Allows users in regions where archive.org / wikimedia.org are blocked to search,
 * preview, and download audio seamlessly without a VPN/proxy, while keeping all heavy
 * audio decoding and FLAC / WAV / 320k MP3 encoding 100% inside the user's browser.
 */
import {
  edgeGetAlbumDetails,
  edgeLookupLyrics,
  edgeSearchAlbums,
  edgeSearchSongs,
  fetchAllowedAudioStream,
  MAX_AUDIO_PROXY_BYTES,
  sanitizeAudioUrl,
} from '../../../shared/musicEdgeEngine';

interface PagesContext {
  request: Request;
  params: {
    path?: string | string[];
  };
}

function jsonResponse(payload: unknown, status = 200, maxAgeSec = 300): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': status === 200 ? `public, max-age=${maxAgeSec}` : 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

async function handleAudioProxy(url: URL): Promise<Response> {
  const safe = sanitizeAudioUrl(url.searchParams.get('url'));
  if (!safe) {
    return jsonResponse({ error: '无效或不受支持的音频来源地址' }, 400);
  }

  try {
    const upstream = await fetchAllowedAudioStream(safe);
    if (!upstream.ok || !upstream.body) {
      return jsonResponse({ error: '暂无法读取该在线音轨，请换一条资源重试' }, 502);
    }

    const contentLength = Number(upstream.headers.get('content-length') || 0);
    if (contentLength > MAX_AUDIO_PROXY_BYTES) {
      return jsonResponse({ error: '音频文件过大（超过 45MB 限制）' }, 413);
    }

    const headers = new Headers();
    headers.set('Content-Type', upstream.headers.get('content-type') || 'audio/mpeg');
    if (contentLength > 0) {
      headers.set('Content-Length', String(contentLength));
    }
    headers.set('Cache-Control', 'public, max-age=600');
    headers.set('X-Content-Type-Options', 'nosniff');

    // Zero-copy edge stream directly to browser (no Worker RAM buffering)
    return new Response(upstream.body, { status: 200, headers });
  } catch {
    return jsonResponse({ error: '获取在线音频失败，请稍后重试' }, 502);
  }
}

export async function onRequestGet(context: PagesContext): Promise<Response> {
  const url = new URL(context.request.url);
  const rawPath = context.params?.path;
  const route = Array.isArray(rawPath) ? rawPath.join('/') : rawPath || '';

  if (route === 'search') {
    const q = (url.searchParams.get('q') || '').trim();
    const trackCount = Math.max(0, Math.min(99, Number(url.searchParams.get('trackCount')) || 0));
    const result = await edgeSearchAlbums(q, trackCount);
    return jsonResponse(result, 200, 300);
  }

  if (route === 'release') {
    const source = url.searchParams.get('source');
    const id = (url.searchParams.get('id') || '').trim();
    if (source !== 'itunes' && source !== 'musicbrainz') {
      return jsonResponse({ error: '无效的数据源' }, 400);
    }
    const album = await edgeGetAlbumDetails(source, id);
    if (!album) {
      return jsonResponse({ error: '未找到该专辑详细曲目' }, 404);
    }
    return jsonResponse({ album }, 200, 600);
  }

  if (route === 'search-songs') {
    const q = (url.searchParams.get('q') || '').trim();
    const result = await edgeSearchSongs(q);
    return jsonResponse(result, 200, 180);
  }

  if (route === 'lyrics') {
    const q = (url.searchParams.get('q') || '').trim();
    const candidates = await edgeLookupLyrics(q);
    return jsonResponse({ candidates }, 200, 300);
  }

  if (route === 'audio-proxy') {
    return handleAudioProxy(url);
  }

  return jsonResponse({ error: 'Not found' }, 404);
}
