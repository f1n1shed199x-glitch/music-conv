import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const MAX_AUDIO_PROXY_BYTES = 45 * 1024 * 1024;
const USER_AGENT = 'LeDieArchive/1.0.0 (LocalDev; senior-audio-archiver)';

function sanitizeAudioUrl(rawUrl: unknown): string | null {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return null;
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

async function fetchAllowedAudioStream(initialUrl: string): Promise<globalThis.Response> {
  let currentUrl = initialUrl;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);

  try {
    for (let hops = 0; hops < 5; hops++) {
      const safeUrl = sanitizeAudioUrl(currentUrl);
      if (!safeUrl) {
        throw new Error('BLOCKED_AUDIO_HOST');
      }

      const resp = await fetch(safeUrl, {
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'audio/*, application/ogg, application/octet-stream;q=0.9',
        },
        redirect: 'manual',
        signal: controller.signal,
      });

      if (resp.status >= 300 && resp.status < 400) {
        const location = resp.headers.get('location');
        if (!location) throw new Error('INVALID_REDIRECT');
        currentUrl = new URL(location, safeUrl).toString();
        continue;
      }
      return resp;
    }
    throw new Error('TOO_MANY_REDIRECTS');
  } finally {
    clearTimeout(timer);
  }
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', mode: 'frontend-first' });
  });

  // Matches Cloudflare Pages Function: GET /api/music/lyrics
  app.get('/api/music/lyrics', async (req: Request, res: Response) => {
    const query = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 120) : '';
    if (!query || query.length < 3) {
      res.json({ candidates: [] });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const upstream = await fetch(
        `https://music.163.com/api/search/get?type=1006&limit=5&s=${encodeURIComponent(query)}`,
        {
          headers: {
            Accept: 'application/json',
            'User-Agent': USER_AGENT,
            Referer: 'https://music.163.com/',
          },
          signal: controller.signal,
        }
      );

      if (!upstream.ok) {
        res.json({ candidates: [] });
        return;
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

      res.setHeader('Cache-Control', 'public, max-age=300');
      res.json({ candidates });
    } catch {
      res.json({ candidates: [] });
    } finally {
      clearTimeout(timer);
    }
  });

  // Matches Cloudflare Pages Function: GET /api/music/audio-proxy
  app.get('/api/music/audio-proxy', async (req: Request, res: Response) => {
    const safeUrl = sanitizeAudioUrl(req.query.url);
    if (!safeUrl) {
      res.status(400).json({ error: '无效或不受支持的音频来源地址' });
      return;
    }

    try {
      const upstream = await fetchAllowedAudioStream(safeUrl);
      if (!upstream.ok || !upstream.body) {
        res.status(502).json({ error: '暂无法读取该在线音轨，请换一条资源重试' });
        return;
      }

      const contentLength = Number(upstream.headers.get('content-length') || 0);
      if (contentLength > MAX_AUDIO_PROXY_BYTES) {
        res.status(413).json({ error: '音频文件过大（超过 45MB 限制）' });
        return;
      }

      res.setHeader('Content-Type', upstream.headers.get('content-type') || 'audio/mpeg');
      if (contentLength > 0) {
        res.setHeader('Content-Length', String(contentLength));
      }
      res.setHeader('Cache-Control', 'public, max-age=600');

      const nodeStream = Readable.fromWeb(
        upstream.body as unknown as import('stream/web').ReadableStream
      );
      await pipeline(nodeStream, res);
    } catch {
      if (!res.headersSent) {
        res.status(502).json({ error: '获取在线音频失败，请稍后重试' });
      }
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
