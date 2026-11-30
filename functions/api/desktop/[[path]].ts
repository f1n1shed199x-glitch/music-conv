/**
 * Cloudflare Pages Function for downloading the Windows Desktop Portable .exe
 * directly from the webpage without needing direct GitHub access or a VPN/proxy.
 *
 * Routes:
 *  - GET /api/desktop/info      -> Release availability & file size JSON
 *  - GET /api/desktop/download  -> Zero-copy edge stream of LeDie-Archive-Windows-Portable.exe
 */
import {
  ASSET_FILE_NAME,
  fetchDesktopInstallerStream,
  fetchDesktopReleaseInfo,
} from '../../../shared/desktopReleaseProxy';

interface PagesContext {
  request: Request;
  env?: {
    GITHUB_REPO?: string;
    GITHUB_TOKEN?: string;
  };
  params: {
    path?: string | string[];
  };
}

function jsonResponse(payload: unknown, status = 200, maxAgeSec = 180): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': status === 200 ? `public, max-age=${maxAgeSec}` : 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export async function onRequestGet(context: PagesContext): Promise<Response> {
  const rawPath = context.params?.path;
  const route = Array.isArray(rawPath) ? rawPath.join('/') : rawPath || '';
  const configuredRepo = context.env?.GITHUB_REPO;
  const githubToken = context.env?.GITHUB_TOKEN;

  if (route === 'info') {
    const info = await fetchDesktopReleaseInfo(configuredRepo, githubToken);
    return jsonResponse(
      {
        available: info.available,
        repo: info.repo,
        fileName: info.fileName,
        sizeBytes: info.sizeBytes,
        updatedAt: info.updatedAt,
        downloadPath: info.downloadPath,
        githubReleaseUrl: info.githubReleaseUrl,
      },
      200,
      180
    );
  }

  if (route === 'download') {
    try {
      const upstream = await fetchDesktopInstallerStream(configuredRepo, githubToken);
      if (upstream.status === 404) {
        return jsonResponse(
          {
            error:
              'Windows 桌面版安装包尚未生成，请先在 GitHub 仓库的 Actions 页面运行一次“Build Windows Desktop App (.exe)”构建任务。',
          },
          404,
          0
        );
      }
      if (!upstream.ok || !upstream.body) {
        return jsonResponse({ error: '暂时无法拉取 Windows 桌面版安装包，请稍后重试。' }, 502, 0);
      }

      const headers = new Headers();
      headers.set('Content-Type', 'application/vnd.microsoft.portable-executable');
      headers.set(
        'Content-Disposition',
        `attachment; filename="${ASSET_FILE_NAME}"; filename*=UTF-8''${encodeURIComponent(
          '乐碟珍藏-Windows桌面版.exe'
        )}`
      );
      const len = upstream.headers.get('content-length');
      if (len) headers.set('Content-Length', len);
      headers.set('Cache-Control', 'public, max-age=300');
      headers.set('X-Content-Type-Options', 'nosniff');

      return new Response(upstream.body, { status: 200, headers });
    } catch {
      return jsonResponse({ error: '下载服务暂时不可用，请稍后重试。' }, 502, 0);
    }
  }

  return jsonResponse({ error: 'Not found' }, 404, 0);
}
