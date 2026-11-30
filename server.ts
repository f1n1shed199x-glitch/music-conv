import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import { fileURLToPath } from 'url';
import {
  edgeGetAlbumDetails,
  edgeLookupLyrics,
  edgeSearchAlbums,
  edgeSearchSongs,
  fetchAllowedAudioStream,
  MAX_AUDIO_PROXY_BYTES,
  sanitizeAudioUrl,
} from './shared/musicEdgeEngine';
import {
  ASSET_FILE_NAME,
  fetchDesktopInstallerStream,
  fetchDesktopReleaseInfo,
} from './shared/desktopReleaseProxy';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.disable('x-powered-by');

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', mode: 'cloudflare-pages-compatible' });
  });

  app.get('/api/music/search', async (req: Request, res: Response) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const trackCount = Math.max(0, Math.min(99, Number(req.query.trackCount) || 0));
    const result = await edgeSearchAlbums(q, trackCount);
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json(result);
  });

  app.get('/api/music/release', async (req: Request, res: Response) => {
    const source = req.query.source;
    const id = typeof req.query.id === 'string' ? req.query.id.trim() : '';
    if (source !== 'itunes' && source !== 'musicbrainz') {
      res.status(400).json({ error: '无效的数据源' });
      return;
    }
    const album = await edgeGetAlbumDetails(source, id);
    if (!album) {
      res.status(404).json({ error: '未找到该专辑详细曲目' });
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=600');
    res.json({ album });
  });

  app.get('/api/music/search-songs', async (req: Request, res: Response) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const result = await edgeSearchSongs(q);
    res.setHeader('Cache-Control', 'public, max-age=180');
    res.json(result);
  });

  app.get('/api/music/lyrics', async (req: Request, res: Response) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const candidates = await edgeLookupLyrics(q);
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json({ candidates });
  });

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

  app.get('/api/desktop/info', async (_req: Request, res: Response) => {
    const info = await fetchDesktopReleaseInfo(process.env.GITHUB_REPO, process.env.GITHUB_TOKEN);
    res.setHeader('Cache-Control', 'public, max-age=180');
    res.json({
      available: info.available,
      repo: info.repo,
      fileName: info.fileName,
      sizeBytes: info.sizeBytes,
      updatedAt: info.updatedAt,
      downloadPath: info.downloadPath,
      githubReleaseUrl: info.githubReleaseUrl,
    });
  });

  app.get('/api/desktop/download', async (_req: Request, res: Response) => {
    try {
      const upstream = await fetchDesktopInstallerStream(
        process.env.GITHUB_REPO,
        process.env.GITHUB_TOKEN
      );
      if (upstream.status === 404) {
        res.status(404).json({
          error:
            'Windows 桌面版安装包尚未生成，请先在 GitHub 仓库的 Actions 页面运行一次“Build Windows Desktop App (.exe)”构建任务。',
        });
        return;
      }
      if (!upstream.ok || !upstream.body) {
        res.status(502).json({ error: '暂时无法拉取 Windows 桌面版安装包，请稍后重试。' });
        return;
      }

      res.setHeader('Content-Type', 'application/vnd.microsoft.portable-executable');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${ASSET_FILE_NAME}"; filename*=UTF-8''${encodeURIComponent(
          '乐碟珍藏-Windows桌面版.exe'
        )}`
      );
      const len = upstream.headers.get('content-length');
      if (len) res.setHeader('Content-Length', len);
      res.setHeader('Cache-Control', 'public, max-age=300');

      const nodeStream = Readable.fromWeb(
        upstream.body as unknown as import('stream/web').ReadableStream
      );
      await pipeline(nodeStream, res);
    } catch {
      if (!res.headersSent) {
        res.status(502).json({ error: '下载服务暂时不可用，请稍后重试。' });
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
