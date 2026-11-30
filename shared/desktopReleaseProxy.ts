/**
 * Shared Web-Standard GitHub Release proxy for the Windows Desktop Portable .exe.
 * Runs identically in Cloudflare Pages Functions and Node.js 22 local dev.
 *
 * Security: Repository slug is strictly read from server-side config (never from user input),
 * and redirect targets are restricted to official GitHub release asset HTTPS hosts.
 * Supports both Public repos (zero config) and Private repos (via optional GITHUB_TOKEN env var).
 */

export const DEFAULT_GITHUB_REPO = 'f1n1shed199x-glitch/music-conv';
export const RELEASE_TAG = 'desktop-latest';
export const ASSET_FILE_NAME = 'LeDie-Archive-Windows-Portable.exe';
const USER_AGENT = 'LeDieArchive/1.0.0 (CloudflarePages; desktop-release-proxy)';

export function resolveSafeRepo(configuredRepo?: string): string {
  const candidate = (configuredRepo || '').trim();
  if (/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(candidate)) {
    return candidate;
  }
  return DEFAULT_GITHUB_REPO;
}

function isAllowedGithubDownloadUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    const allowed =
      host === 'github.com' ||
      host === 'api.github.com' ||
      host === 'objects.githubusercontent.com' ||
      host === 'release-assets.githubusercontent.com' ||
      host.endsWith('.githubusercontent.com');
    return allowed ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export interface DesktopReleaseInfo {
  available: boolean;
  repo: string;
  fileName: string;
  sizeBytes: number | null;
  updatedAt: string | null;
  downloadPath: string;
  githubReleaseUrl: string;
  assetApiUrl?: string | null;
}

function buildGithubApiHeaders(githubToken?: string, accept = 'application/vnd.github+json') {
  const headers: Record<string, string> = {
    Accept: accept,
    'User-Agent': USER_AGENT,
  };
  const token = (githubToken || '').trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export async function fetchDesktopReleaseInfo(
  configuredRepo?: string,
  githubToken?: string
): Promise<DesktopReleaseInfo> {
  const repo = resolveSafeRepo(configuredRepo);
  const githubReleaseUrl = `https://github.com/${repo}/releases/tag/${RELEASE_TAG}`;
  const fallback: DesktopReleaseInfo = {
    available: false,
    repo,
    fileName: ASSET_FILE_NAME,
    sizeBytes: null,
    updatedAt: null,
    downloadPath: '/api/desktop/download',
    githubReleaseUrl,
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const apiUrl = `https://api.github.com/repos/${repo}/releases/tags/${RELEASE_TAG}`;
    const res = await fetch(apiUrl, {
      headers: buildGithubApiHeaders(githubToken),
      signal: controller.signal,
    });
    if (!res.ok) return fallback;

    const data = (await res.json()) as {
      published_at?: string;
      assets?: Array<{
        id?: number;
        url?: string;
        name?: string;
        size?: number;
        updated_at?: string;
      }>;
    };
    const assets = Array.isArray(data?.assets) ? data.assets : [];
    const matched = assets.find((a) => a.name === ASSET_FILE_NAME);
    if (!matched) return fallback;

    return {
      available: true,
      repo,
      fileName: ASSET_FILE_NAME,
      sizeBytes: typeof matched.size === 'number' ? matched.size : null,
      updatedAt: matched.updated_at || data.published_at || null,
      downloadPath: '/api/desktop/download',
      githubReleaseUrl,
      assetApiUrl: typeof matched.url === 'string' ? matched.url : null,
    };
  } catch {
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchDesktopInstallerStream(
  configuredRepo?: string,
  githubToken?: string
): Promise<Response> {
  const repo = resolveSafeRepo(configuredRepo);
  const token = (githubToken || '').trim();

  // For private repos with GITHUB_TOKEN, use GitHub Asset API endpoint first
  let currentUrl = `https://github.com/${repo}/releases/download/${RELEASE_TAG}/${ASSET_FILE_NAME}`;
  if (token) {
    const info = await fetchDesktopReleaseInfo(repo, token);
    if (info.assetApiUrl) {
      currentUrl = info.assetApiUrl;
    }
  }

  for (let hops = 0; hops < 5; hops++) {
    const safeUrl = isAllowedGithubDownloadUrl(currentUrl);
    if (!safeUrl) {
      throw new Error('BLOCKED_RELEASE_HOST');
    }

    const parsed = new URL(safeUrl);
    // Only send Authorization header to api.github.com, never leak it to S3/CDN redirect targets
    const headers: Record<string, string> = {
      'User-Agent': USER_AGENT,
      Accept: 'application/octet-stream',
    };
    if (token && parsed.hostname.toLowerCase() === 'api.github.com') {
      headers.Authorization = `Bearer ${token}`;
    }

    const resp = await fetch(safeUrl, {
      headers,
      redirect: 'manual',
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
}
