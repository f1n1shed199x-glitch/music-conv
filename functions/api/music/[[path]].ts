/**
 * Lightweight zero-dependency Cloudflare Pages Function.
 * Automatically deployed by Cloudflare Pages from /functions/api/music/[[path]].ts.
 *
 * Only handles two tiny CORS-restricted edge helpers (all search, metadata,
 * audio decoding, and FLAC/WAV/MP3 encoding run 100% in the browser):
 *  - GET /api/music/lyrics?q=...      -> Full-text fuzzy lyric lookup via NetEase
 *  - GET /api/music/audio-proxy?url=  -> Strict allowlist HTTPS audio stream fallback
 */

interface PagesContext {
  request: Request;
  params: {
    path?: string | string[];
  };
}

const MAX_AUDIO_PROXY_BYTES = 45 * 1024 * 1024;
const USER_AGENT = 'LeDieArchive/1.0.0 (CloudflarePages; senior-audio-archiver)';

function sanitizeAudioUrl(rawUrl: string | null): string | null {
  if (!rawUrl || !rawUrl.trim()) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    const allowed =
      host === 'archive.org' ||
      host.endsWith('.archive.org') ||
      host === 'upload.wikimedia.org' ||
      host === 'api.audius.co' ||
      host.endsWith('.audius.co') ||
      host.endsWith('.audius.org') ||
      host === 'cdn.freesound.org' ||
      host === 'prod-1.storage.jamendo.com' ||
      host.endsWith('.jamendo.com');
    return allowed ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
  });
}

async function handleLyricsLookup(url: URL): Promise<Response> {
  const query = (url.searchParams.get('q') || '').trim().slice(0, 120);
  if (!query || query.length < 3) {
    return jsonResponse({ candidates: [] });
  }

  try {
    const upstreamUrl = `https://music.163.com/api/search/get?type=1006&limit=5&s=${encodeURIComponent(
      query
    )}`;
    const upstream = await fetch(upstreamUrl, {
      headers: {
        Accept: 'application/json',
        'User-Agent': USER_AGENT,
        Referer: 'https://music.163.com/',
      },
    });

    if (!upstream.ok) {
      return jsonResponse({ candidates: [] });
    }

    const data = (await upstream.json()) as {
      result?: {
        songs?: Array<{
          name?: string;
          artists?: Array<{ name?: string }>;
          lyrics?: { txt?: string };
        }>;
      };
    };

    const songs = Array.isArray(data?.result?.songs) ? data.result.songs : [];
    const candidates = songs
      .filter((s) => typeof s.name === 'string' && s.name.trim().length > 0)
      .slice(0, 4)
      .map((s) => {
        const title = String(s.name).trim();
        const artist = Array.isArray(s.artists)
          ? s.artists
              .map((a) => (typeof a?.name === 'string' ? a.name.trim() : ''))
              .filter(Boolean)
              .slice(0, 2)
              .join(' / ')
          : '';
        const rawTxt = typeof s.lyrics?.txt === 'string' ? s.lyrics.txt : '';
        const matchedLine = rawTxt
          .split(/\r?\n/)
          .map((l) => l.replace(/\[[^\]]*\]/g, '').trim())
          .find((l) => l.length >= 4 && !/^(作词|作曲|编曲|演唱|制作)/.test(l));
        return {
          title,
          artist,
          matchedSnippet: (matchedLine || '').slice(0, 32),
          searchQuery: artist ? `${artist} ${title}` : title,
        };
      });

    return jsonResponse({ candidates });
  } catch {
    return jsonResponse({ candidates: [] });
  }
}

async function handleAudioProxy(url: URL): Promise<Response> {
  const initialSafe = sanitizeAudioUrl(url.searchParams.get('url'));
  if (!initialSafe) {
    return jsonResponse({ error: '无效或不受支持的音频来源地址' }, 400);
  }

  let currentUrl = initialSafe;
  try {
    for (let hops = 0; hops < 5; hops++) {
      const safe = sanitizeAudioUrl(currentUrl);
      if (!safe) {
        return jsonResponse({ error: '音频重定向地址不在安全白名单中' }, 403);
      }

      const upstream = await fetch(safe, {
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'audio/*, application/ogg, application/octet-stream;q=0.9',
        },
        redirect: 'manual',
      });

      if (upstream.status >= 300 && upstream.status < 400) {
        const location = upstream.headers.get('location');
        if (!location) {
          return jsonResponse({ error: '音频重定向无效' }, 502);
        }
        currentUrl = new URL(location, safe).toString();
        continue;
      }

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

      return new Response(upstream.body, {
        status: 200,
        headers,
      });
    }

    return jsonResponse({ error: '音频跳转次数过多' }, 502);
  } catch {
    return jsonResponse({ error: '获取在线音频失败，请稍后重试' }, 502);
  }
}

export async function onRequestGet(context: PagesContext): Promise<Response> {
  const url = new URL(context.request.url);
  const rawPath = context.params?.path;
  const route = Array.isArray(rawPath) ? rawPath.join('/') : rawPath || '';

  if (route === 'lyrics') {
    return handleLyricsLookup(url);
  }
  if (route === 'audio-proxy') {
    return handleAudioProxy(url);
  }
  return jsonResponse({ error: 'Not found' }, 404);
}
