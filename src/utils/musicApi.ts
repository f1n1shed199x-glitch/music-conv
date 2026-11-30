import type {
  AlbumCandidate,
  AlbumMetadata,
  DiscTrackItem,
  LyricMatchCandidate,
  OnlineSongResult,
  OutputAudioFormat,
} from '../types/music';
import {
  edgeGetAlbumDetails,
  edgeSearchAlbums,
  edgeSearchSongs,
  MAX_AUDIO_PROXY_BYTES,
  sanitizeAudioUrl,
} from '../../shared/musicEdgeEngine';
import {
  decodeArrayBufferToStandardBuffer,
  encodeAudioBufferByFormat,
} from './losslessAudio';

export interface SearchAlbumsResponse {
  query: string;
  results: AlbumCandidate[];
  sources: {
    itunes: boolean;
    musicbrainz: boolean;
  };
}

export interface SearchSongsResponse {
  query: string;
  lyricMatch: LyricMatchCandidate | null;
  lyricCandidates: LyricMatchCandidate[];
  results: OnlineSongResult[];
}

/**
 * Calls the same-origin Cloudflare Pages Function (/api/music/*) first so users
 * without a VPN/proxy can search Archive / Wikimedia / Openverse / Audius smoothly.
 * Automatically falls back to direct browser fetch if hosted on a pure static site
 * without Cloudflare Functions.
 */
async function trySameOriginJson<T>(url: string, timeoutMs = 12000): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function searchOnlineAlbums(
  query: string,
  trackCountHint = 0
): Promise<SearchAlbumsResponse> {
  const trimmed = query.trim();
  if (!trimmed) {
    return { query: '', results: [], sources: { itunes: false, musicbrainz: false } };
  }

  const params = new URLSearchParams({ q: trimmed });
  if (trackCountHint > 0) params.set('trackCount', String(trackCountHint));

  const edgeRes = await trySameOriginJson<SearchAlbumsResponse>(
    `/api/music/search?${params.toString()}`
  );
  if (edgeRes && Array.isArray(edgeRes.results)) {
    return edgeRes;
  }

  return (await edgeSearchAlbums(trimmed, trackCountHint)) as SearchAlbumsResponse;
}

export async function fetchOnlineAlbumDetails(
  source: 'itunes' | 'musicbrainz',
  id: string
): Promise<AlbumCandidate> {
  const params = new URLSearchParams({ source, id });
  const edgeRes = await trySameOriginJson<{ album?: AlbumCandidate }>(
    `/api/music/release?${params.toString()}`
  );
  if (edgeRes?.album) {
    return edgeRes.album;
  }

  const direct = await edgeGetAlbumDetails(source, id);
  if (!direct) {
    throw new Error('获取该专辑详细歌单失败，请尝试选择另一个版本');
  }
  return direct as AlbumCandidate;
}

export async function searchOnlineDownloadableSongs(query: string): Promise<SearchSongsResponse> {
  const trimmed = query.trim();
  if (!trimmed) {
    return { query: '', lyricMatch: null, lyricCandidates: [], results: [] };
  }

  const params = new URLSearchParams({ q: trimmed });
  const edgeRes = await trySameOriginJson<SearchSongsResponse>(
    `/api/music/search-songs?${params.toString()}`,
    15000
  );
  if (edgeRes && Array.isArray(edgeRes.results)) {
    return edgeRes;
  }

  return (await edgeSearchSongs(trimmed)) as SearchSongsResponse;
}

/* ===========================
 * AUDIO STREAMING & 100% BROWSER-SIDE LOSSLESS TRANSCODING
 * =========================== */

export function getDirectAudioUrl(rawAudioUrl: string): string {
  return sanitizeAudioUrl(rawAudioUrl) || rawAudioUrl;
}

export function getProxiedPreviewUrl(rawAudioUrl: string): string {
  const params = new URLSearchParams({ url: rawAudioUrl, preview: '1' });
  return `/api/music/audio-proxy?${params.toString()}`;
}

async function fetchAudioBytes(rawAudioUrl: string): Promise<ArrayBuffer> {
  const safeUrl = sanitizeAudioUrl(rawAudioUrl);
  if (!safeUrl) {
    throw new Error('该音频地址不在允许范围内，无法下载');
  }

  const readCappedResponse = async (resp: Response): Promise<ArrayBuffer> => {
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const contentLen = Number(resp.headers.get('content-length') || 0);
    if (contentLen > MAX_AUDIO_PROXY_BYTES) {
      throw new Error('单个音频文件超过 45MB，浏览器暂无法直接转换');
    }
    const buf = await resp.arrayBuffer();
    if (buf.byteLength === 0) throw new Error('获取到的音频为空');
    if (buf.byteLength > MAX_AUDIO_PROXY_BYTES) {
      throw new Error('单个音频文件超过 45MB，浏览器暂无法直接转换');
    }
    return buf;
  };

  // Attempt 1: Same-origin Cloudflare Pages Function stream (works without VPN/proxy!)
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    try {
      const proxyResp = await fetch(getProxiedPreviewUrl(safeUrl), {
        signal: controller.signal,
      });
      const contentType = proxyResp.headers.get('content-type') || '';
      if (proxyResp.ok && !contentType.includes('text/html')) {
        return await readCappedResponse(proxyResp);
      }
    } finally {
      clearTimeout(timer);
    }
  } catch {
    // Fall back to direct browser fetch below
  }

  // Attempt 2: Direct browser fetch (for pure static hosting without Pages Functions)
  const directResp = await fetch(safeUrl, { mode: 'cors' });
  return await readCappedResponse(directResp);
}

export async function extractOnlineAudioTrack(
  song: OnlineSongResult,
  format: OutputAudioFormat
): Promise<Blob> {
  const rawBuffer = await fetchAudioBytes(song.audioUrl);
  const srcExt = (song.sourceFormat || '').toLowerCase();

  try {
    // 100% browser-local Web Audio decoding + pure-TS FLAC / WAV / 320k MP3 encoding
    const audioBuffer = await decodeArrayBufferToStandardBuffer(rawBuffer);

    const trackMeta: DiscTrackItem = {
      id: song.id,
      trackNumber: 1,
      originalFileName: `${song.title}.${srcExt || 'audio'}`,
      title: song.title,
      artist: song.artist,
      durationSec: song.durationSec,
      displayDurationSec: song.durationSec,
      selected: true,
    };
    const albumMeta: AlbumMetadata = {
      title: song.album || song.title,
      artist: song.artist,
      year: song.year || '',
      genre: '经典音乐',
      coverUrl: song.coverUrl,
      sourceLabel: '全网提取',
    };

    return encodeAudioBufferByFormat(audioBuffer, format, trackMeta, albumMeta, 1);
  } catch {
    if (srcExt === format) {
      const mimeMap: Record<OutputAudioFormat, string> = {
        flac: 'audio/flac',
        wav: 'audio/wav',
        mp3: 'audio/mpeg',
      };
      return new Blob([rawBuffer], { type: mimeMap[format] });
    }
    throw new Error(
      `当前浏览器无法解码该音轨的 ${song.sourceFormat || '原始'} 格式，建议换另一条 FLAC / MP3 资源或更换 Chrome / Edge 浏览器重试。`
    );
  }
}

export function inferSearchQueryFromFiles(files: File[]): string {
  if (files.length === 0) return '';

  const firstRelPath = (files[0] as File & { webkitRelativePath?: string }).webkitRelativePath || '';
  if (firstRelPath.includes('/')) {
    const folderName = firstRelPath.split('/')[0].trim();
    const genericFolders = ['audio cd', 'cd', 'music', '新建文件夹', 'downloads', 'desktop'];
    if (folderName && !genericFolders.includes(folderName.toLowerCase())) {
      return folderName.replace(/[_-]+/g, ' ').trim();
    }
  }

  for (const file of files) {
    const base = file.name
      .replace(/\.[^/.]+$/, '')
      .replace(/^\d+[\s._-]+/, '')
      .replace(/[_-]+/g, ' ')
      .trim();
    if (base && !/^(track|audio|音轨|曲目)\s*\d*$/i.test(base)) {
      return base;
    }
  }

  return '';
}

export function cleanRawTrackTitle(fileName: string, index: number): string {
  const stripped = fileName
    .replace(/\.[^/.]+$/, '')
    .replace(/^\d+[\s._-]+/, '')
    .trim();
  if (!stripped || /^(track|audio)\s*\d*$/i.test(stripped)) {
    return `光盘音轨 ${String(index + 1).padStart(2, '0')}`;
  }
  return stripped;
}
