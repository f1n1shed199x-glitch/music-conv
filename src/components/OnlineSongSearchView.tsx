import { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  Package,
  Play,
  Plus,
  Search,
  Square,
  Trash2,
} from 'lucide-react';
import JSZip from 'jszip';
import type {
  ArchivedAlbumRecord,
  LyricMatchCandidate,
  OnlineSongResult,
  OutputAudioFormat,
} from '../types/music';
import { ASSETS } from '../data/guideContent';
import {
  extractOnlineAudioTrack,
  getDirectAudioUrl,
  getProxiedPreviewUrl,
  searchOnlineDownloadableSongs,
} from '../utils/musicApi';
import {
  buildSingleSongFileName,
  formatDuration,
  formatFileSize,
  getFormatLabel,
  triggerBlobDownload,
} from '../utils/losslessAudio';

interface OnlineSongSearchViewProps {
  onArchiveRecordAdded: (record: ArchivedAlbumRecord) => void;
}

const QUICK_SEARCH_TERMS = ['柴可夫斯基', '伏尔塔瓦河', '莫斯科郊外的晚上', '红梅花开'];

const FORMAT_OPTIONS: Array<{
  id: OutputAudioFormat;
  label: string;
  desc: string;
}> = [
  { id: 'flac', label: 'FLAC 无损', desc: '提取纯净音轨并压制为真无损 FLAC，自动写入中文歌名标签' },
  { id: 'wav', label: 'WAV 原声无损', desc: '转为 16-bit / 44.1kHz 标准 CD 原声，老音响和车载 U 盘通用' },
  { id: 'mp3', label: 'MP3 高音质 (320k)', desc: '转为 320kbps 高码率 MP3，体积小巧，手机与便携音箱通用' },
];

export function OnlineSongSearchView({
  onArchiveRecordAdded,
}: OnlineSongSearchViewProps) {
  const [query, setQuery] = useState('');
  const [targetFormat, setTargetFormat] = useState<OutputAudioFormat>('flac');
  const [isSearching, setIsSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [results, setResults] = useState<OnlineSongResult[]>([]);
  const [lyricMatch, setLyricMatch] = useState<LyricMatchCandidate | null>(null);
  const [lyricCandidates, setLyricCandidates] = useState<LyricMatchCandidate[]>([]);

  // Audio preview state
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [loadingPlayId, setLoadingPlayId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const playSessionRef = useRef(0);

  // Single-song extraction state
  const [convertingId, setConvertingId] = useState<string | null>(null);
  const [convertFeedback, setConvertFeedback] = useState<string | null>(null);
  const [convertError, setConvertError] = useState<string | null>(null);

  // Batch queue state
  const [batchQueue, setBatchQueue] = useState<OnlineSongResult[]>([]);
  const [isBatchConverting, setIsBatchConverting] = useState(false);
  const [batchProgress, setBatchProgress] = useState({ current: 0, total: 0, title: '' });

  const stopAudio = () => {
    // Invalidate all in-flight playback promises and fallback retries immediately
    playSessionRef.current += 1;
    const current = audioRef.current;
    audioRef.current = null;
    if (current) {
      current.onplaying = null;
      current.onended = null;
      current.onerror = null;
      current.pause();
      current.removeAttribute('src');
      current.load();
    }
    setPlayingId(null);
    setLoadingPlayId(null);
  };

  useEffect(() => {
    return () => stopAudio();
  }, []);

  const executeSearch = async (termOverride?: string) => {
    const term = (termOverride ?? query).trim();
    if (!term) return;

    stopAudio();
    setQuery(term);
    setIsSearching(true);
    setHasSearched(true);
    setSearchError(null);
    setConvertError(null);
    setLyricMatch(null);
    setLyricCandidates([]);

    try {
      const resp = await searchOnlineDownloadableSongs(term);
      setResults(resp.results);
      setLyricMatch(resp.lyricMatch);
      setLyricCandidates(resp.lyricCandidates);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : '全网搜索音轨失败，请稍后重试');
      setResults([]);
    } finally {
      setIsSearching(false);
    }
  };

  const handleTogglePlay = async (song: OnlineSongResult) => {
    if (playingId === song.id || loadingPlayId === song.id) {
      stopAudio();
      return;
    }
    stopAudio();

    const sessionId = playSessionRef.current;
    setLoadingPlayId(song.id);
    setConvertError(null);

    // Use same-origin Cloudflare Pages Function stream first so preview works without a VPN/proxy
    const primaryUrl = getProxiedPreviewUrl(song.audioUrl);
    const fallbackUrl = getDirectAudioUrl(song.audioUrl);
    let retriedDirect = false;

    const audio = new Audio(primaryUrl);
    audioRef.current = audio;

    const isStillActive = () =>
      playSessionRef.current === sessionId && audioRef.current === audio;

    const tryDirectFallback = () => {
      if (!isStillActive() || retriedDirect) {
        if (!isStillActive()) {
          audio.pause();
        }
        return false;
      }
      retriedDirect = true;
      audio.src = fallbackUrl;
      void audio.play().catch(() => {
        if (!isStillActive()) {
          audio.pause();
          return;
        }
        stopAudio();
        setConvertError(`《${song.title}》在线试听加载失败，建议直接尝试另一条音轨资源。`);
      });
      return true;
    };

    audio.onplaying = () => {
      if (!isStillActive()) {
        audio.pause();
        return;
      }
      setLoadingPlayId(null);
      setPlayingId(song.id);
    };
    audio.onended = () => {
      if (!isStillActive()) return;
      stopAudio();
    };
    audio.onerror = () => {
      if (!isStillActive()) {
        audio.pause();
        return;
      }
      if (tryDirectFallback()) return;
      stopAudio();
      setConvertError(`《${song.title}》在线试听加载失败，建议直接尝试另一条音轨资源。`);
    };

    await audio.play().catch(() => {
      if (!isStillActive()) {
        audio.pause();
        return;
      }
      if (tryDirectFallback()) return;
      stopAudio();
    });
  };

  const convertSingleSong = async (song: OnlineSongResult) => {
    setConvertingId(song.id);
    setConvertFeedback(null);
    setConvertError(null);

    try {
      const encodedBlob = await extractOnlineAudioTrack(song, targetFormat);
      const fileName = buildSingleSongFileName(song.artist, song.title, targetFormat);
      triggerBlobDownload(encodedBlob, fileName);

      const now = new Date();
      const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
        2,
        '0'
      )}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(
        2,
        '0'
      )}:${String(now.getMinutes()).padStart(2, '0')}`;

      onArchiveRecordAdded({
        id: `song-${Date.now()}`,
        archivedAt: dateStr,
        albumTitle: song.title,
        artist: song.artist,
        year: song.year,
        format: targetFormat,
        coverUrl: song.coverUrl,
        trackCount: 1,
        totalSizeBytes: encodedBlob.size,
        trackTitles: [song.title],
      });

      setConvertFeedback(
        `完整音轨提取成功！《${fileName}》（${getFormatLabel(targetFormat)} · ${formatFileSize(
          encodedBlob.size
        )}）已开始下载并记入“已存曲库”。`
      );
    } catch (err) {
      setConvertError(
        err instanceof Error
          ? err.message
          : `提取《${song.title}》音轨时遇到问题，请换一条资源重试。`
      );
    } finally {
      setConvertingId(null);
    }
  };

  const toggleBatchItem = (song: OnlineSongResult) => {
    setBatchQueue((prev) => {
      const exists = prev.some((s) => s.id === song.id);
      if (exists) return prev.filter((s) => s.id !== song.id);
      return [...prev, song];
    });
  };

  const handleBatchConvertZip = async () => {
    if (batchQueue.length === 0) return;
    setIsBatchConverting(true);
    setConvertFeedback(null);
    setConvertError(null);
    setBatchProgress({ current: 0, total: batchQueue.length, title: batchQueue[0].title });

    const zip = new JSZip();
    const folderName = `全网提取曲目 (${getFormatLabel(targetFormat)})`;
    const folder = zip.folder(folderName);
    let totalBytes = 0;
    const succeededTitles: string[] = [];

    try {
      for (let i = 0; i < batchQueue.length; i++) {
        const song = batchQueue[i];
        setBatchProgress({ current: i + 1, total: batchQueue.length, title: song.title });
        try {
          const blob = await extractOnlineAudioTrack(song, targetFormat);
          const fileName = `${String(i + 1).padStart(2, '0')} - ${buildSingleSongFileName(
            song.artist,
            song.title,
            targetFormat
          )}`;
          folder?.file(fileName, blob);
          totalBytes += blob.size;
          succeededTitles.push(song.title);
        } catch {
          // Skip a single broken remote resource and continue remaining songs
        }
      }

      if (succeededTitles.length === 0) {
        setConvertError('所选资源暂时均无法提取音轨，请换其他曲目重试。');
        return;
      }

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      triggerBlobDownload(zipBlob, `${folderName}.zip`);

      const now = new Date();
      const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
        2,
        '0'
      )}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(
        2,
        '0'
      )}:${String(now.getMinutes()).padStart(2, '0')}`;

      onArchiveRecordAdded({
        id: `batch-${Date.now()}`,
        archivedAt: dateStr,
        albumTitle: `全网提取精选 (${succeededTitles.length}首)`,
        artist: batchQueue[0]?.artist || '多位演唱者',
        year: String(now.getFullYear()),
        format: targetFormat,
        coverUrl: batchQueue[0]?.coverUrl || null,
        trackCount: succeededTitles.length,
        totalSizeBytes: totalBytes,
        trackTitles: succeededTitles,
      });

      setConvertFeedback(
        `批量音轨提取完成！共 ${succeededTitles.length} 首完整 ${getFormatLabel(
          targetFormat
        )} 已打包下载并记入“已存曲库”。`
      );
      setBatchQueue([]);
    } finally {
      setIsBatchConverting(false);
    }
  };

  return (
    <section className="max-w-[1160px] mx-auto space-y-6">
      {/* Main Search & Format Panel */}
      <div className="bg-white border-2 border-zinc-300 rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="space-y-2">
          <h1 className="text-3xl sm:text-4xl font-extrabold text-zinc-950 leading-tight [text-wrap:balance]">
            全网搜歌与完整音轨提取转换
          </h1>
          <p className="text-lg text-zinc-700 leading-relaxed max-w-3xl">
            默认全网自动搜索完整音轨资源，支持按曲名、作者或模糊歌词查歌，一键提取并转为无损 FLAC、WAV 或 320k MP3。
          </p>
        </div>

        {/* Search Input Row */}
        <div className="space-y-2.5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void executeSearch();
            }}
            className="flex flex-col sm:flex-row gap-3"
          >
            <div className="relative flex-1">
              <Search
                className="w-6 h-6 text-zinc-500 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="online-song-search"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="输入曲名，作者或歌词信息"
                aria-label="输入曲名，作者或歌词信息"
                className="w-full min-h-[62px] pl-13 pr-4 py-3 rounded-xl border-2 border-zinc-400 bg-[#F4F4F2] text-lg font-medium text-zinc-950 placeholder:text-zinc-500"
              />
            </div>
            <button
              type="submit"
              disabled={isSearching || !query.trim()}
              className="min-h-[62px] px-8 py-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 text-white font-extrabold text-xl inline-flex items-center justify-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              {isSearching ? (
                <>
                  <Loader2 className="w-6 h-6 animate-spin shrink-0" aria-hidden="true" />
                  <span>全网检索中...</span>
                </>
              ) : (
                <>
                  <Search className="w-6 h-6 shrink-0" aria-hidden="true" />
                  <span>全网搜歌</span>
                </>
              )}
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-base font-bold text-zinc-700 mr-1">
              常听一键搜：
            </span>
            {QUICK_SEARCH_TERMS.map((term) => (
              <button
                key={term}
                type="button"
                onClick={() => void executeSearch(term)}
                className="px-4 py-2 rounded-lg border-2 border-zinc-300 bg-[#F4F4F2] text-zinc-900 font-bold text-base hover:border-zinc-900 cursor-pointer whitespace-nowrap transition-colors"
              >
                {term}
              </button>
            ))}
          </div>
        </div>

        {/* Target Output Format Selector */}
        <div className="border-t-2 border-zinc-200 pt-5 space-y-3">
          <p className="text-lg font-extrabold text-zinc-950">
            选择提取后的输出格式：
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {FORMAT_OPTIONS.map((opt) => {
              const active = targetFormat === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setTargetFormat(opt.id)}
                  className={`text-left p-4 rounded-xl border-2 cursor-pointer transition-colors space-y-1 ${
                    active
                      ? 'border-zinc-950 bg-zinc-900 text-white'
                      : 'border-zinc-300 bg-[#F4F4F2] text-zinc-950 hover:border-zinc-600'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-lg font-extrabold">{opt.label}</span>
                    {active && <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />}
                  </div>
                  <p
                    className={`text-sm leading-relaxed ${
                      active ? 'text-zinc-200' : 'text-zinc-600'
                    }`}
                  >
                    {opt.desc}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Fuzzy Lyric Match Notice */}
      {lyricMatch && (
        <div
          role="status"
          className="p-5 sm:p-6 rounded-2xl bg-[#F4F4F2] border-2 border-zinc-800 space-y-3"
        >
          <div className="flex items-start gap-3">
            <FileText className="w-6 h-6 text-zinc-900 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1 min-w-0">
              <p className="text-lg font-extrabold text-zinc-950">
                已通过歌词模糊识别对应曲目：《{lyricMatch.title}》
                {lyricMatch.artist ? ` · ${lyricMatch.artist}` : ''}
              </p>
              {lyricMatch.matchedSnippet && (
                <p className="text-base text-zinc-700">
                  匹配歌词片段：“{lyricMatch.matchedSnippet}”
                </p>
              )}
            </div>
          </div>

          {lyricCandidates.length > 1 && (
            <div className="flex flex-wrap items-center gap-2 pt-1 pl-9">
              <span className="text-base font-bold text-zinc-700">
                也可能是：
              </span>
              {lyricCandidates.slice(1).map((cand) => (
                <button
                  key={`${cand.title}-${cand.artist}`}
                  type="button"
                  onClick={() => void executeSearch(cand.title)}
                  className="px-3.5 py-1.5 rounded-lg border-2 border-zinc-400 bg-white hover:border-zinc-950 text-zinc-900 font-bold text-base cursor-pointer transition-colors whitespace-nowrap"
                >
                  《{cand.title}》{cand.artist ? ` · ${cand.artist}` : ''}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Status / Feedback Banners */}
      {convertFeedback && (
        <div
          role="status"
          className="p-5 rounded-2xl bg-zinc-900 text-white border-2 border-zinc-950 flex items-center gap-3.5 text-lg font-bold"
        >
          <CheckCircle2 className="w-6 h-6 shrink-0" aria-hidden="true" />
          <span>{convertFeedback}</span>
        </div>
      )}

      {(searchError || convertError) && (
        <div
          role="alert"
          className="p-5 rounded-2xl bg-zinc-100 border-2 border-zinc-900 text-zinc-950 text-lg font-bold"
        >
          {searchError || convertError}
        </div>
      )}

      {/* Batch Queue Bar */}
      {batchQueue.length > 0 && (
        <div className="p-5 sm:p-6 rounded-2xl bg-white border-2 border-zinc-900 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xl font-extrabold text-zinc-950">
              已选入批量提取清单：<span className="tabular-nums">{batchQueue.length}</span> 首完整曲目
            </p>
            <p className="text-base text-zinc-600">
              {isBatchConverting
                ? `正在提取第 ${batchProgress.current} / ${batchProgress.total} 首：${batchProgress.title}`
                : `将全部提取音轨并转为 ${getFormatLabel(targetFormat)} 打包下载`}
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              disabled={isBatchConverting}
              onClick={() => setBatchQueue([])}
              className="min-h-[52px] px-4 py-2.5 rounded-xl border-2 border-zinc-400 text-zinc-800 font-bold text-base inline-flex items-center gap-1.5 cursor-pointer hover:bg-zinc-100 whitespace-nowrap"
            >
              <Trash2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>清空</span>
            </button>
            <button
              type="button"
              disabled={isBatchConverting}
              onClick={() => void handleBatchConvertZip()}
              className="min-h-[52px] px-6 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 text-white font-extrabold text-lg inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              {isBatchConverting ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin shrink-0" aria-hidden="true" />
                  <span>正在批量提取...</span>
                </>
              ) : (
                <>
                  <Package className="w-5 h-5 shrink-0" aria-hidden="true" />
                  <span>一键批量提取并打包</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Search Results Container */}
      <div className="bg-white border-2 border-zinc-300 rounded-2xl p-6 sm:p-8">
        {isSearching ? (
          <div className="py-12 flex flex-col items-center justify-center gap-4 text-center">
            <Loader2 className="w-10 h-10 animate-spin text-zinc-900" />
            <p className="text-xl font-bold text-zinc-900">
              正在自动全网检索完整音轨并核验可提取音频，请稍候...
            </p>
          </div>
        ) : !hasSearched ? (
          <div className="py-10 text-center space-y-3">
            <p className="text-2xl font-extrabold text-zinc-950">
              在上方输入曲名、作者或歌词即可全网搜歌
            </p>
            <p className="text-lg text-zinc-600 max-w-2xl mx-auto">
              例如输入“柴可夫斯基”“伏尔塔瓦河”“莫斯科郊外的晚上”，或直接输入一句记得的歌词，系统将自动全网寻找完整版音轨供您试听和转换保存。
            </p>
          </div>
        ) : results.length === 0 ? (
          <div className="py-10 text-center space-y-3">
            <p className="text-2xl font-extrabold text-zinc-950">
              暂未在全网匹配到与“{query}”对应的完整音轨
            </p>
            <p className="text-lg text-zinc-600">
              建议输入更简短的曲名、作曲家名（如“柴可夫斯基”“伏尔塔瓦河”“莫斯科郊外的晚上”）或更清晰的一句歌词重试。
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-zinc-200">
              <h2 className="text-xl font-extrabold text-zinc-950">
                已从全网检索到 <span className="tabular-nums">{results.length}</span> 条完整可提取音轨
              </h2>
              <p className="text-base text-zinc-600">
                输出目标：{getFormatLabel(targetFormat)}
              </p>
            </div>

            <div className="divide-y-2 divide-zinc-200">
              {results.map((song) => {
                const isPlaying = playingId === song.id;
                const isLoadingPlay = loadingPlayId === song.id;
                const isConvertingThis = convertingId === song.id;
                const inBatch = batchQueue.some((s) => s.id === song.id);

                return (
                  <div
                    key={song.id}
                    className="py-5 first:pt-2 last:pb-1 flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="flex items-start sm:items-center gap-4 min-w-0 flex-1">
                      <img
                        src={song.coverUrl || ASSETS.archivalCdHero}
                        alt={`${song.title} 封面`}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          e.currentTarget.onerror = null;
                          e.currentTarget.src = ASSETS.archivalCdHero;
                        }}
                        className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl object-cover border border-zinc-300 bg-zinc-200 shrink-0 grayscale-[25%]"
                      />
                      <div className="min-w-0 space-y-1">
                        <h3 className="text-xl font-extrabold text-zinc-950 break-words leading-snug">
                          {song.title}
                        </h3>
                        <p className="text-base font-semibold text-zinc-700">
                          {song.artist}
                          {song.album ? ` · ${song.album}` : ''}
                          {song.year ? ` · ${song.year}年` : ''}
                        </p>
                        <p className="text-sm font-medium text-zinc-500">
                          时长 <span className="font-mono-nums">{formatDuration(song.durationSec)}</span>
                          {song.fileSizeBytes ? ` · 原文件 ${formatFileSize(song.fileSizeBytes)}` : ''} ·{' '}
                          {song.audioKindLabel}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleTogglePlay(song)}
                        className={`min-h-[48px] px-4 py-2 rounded-xl border-2 font-bold text-base inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                          isPlaying
                            ? 'bg-zinc-900 border-zinc-950 text-white'
                            : 'bg-white border-zinc-400 text-zinc-900 hover:bg-zinc-100'
                        }`}
                      >
                        {isLoadingPlay ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                            <span>提取试听...</span>
                          </>
                        ) : isPlaying ? (
                          <>
                            <Square className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
                            <span>停止</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
                            <span>试听</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleBatchItem(song)}
                        className={`min-h-[48px] px-4 py-2 rounded-xl border-2 font-bold text-base inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                          inBatch
                            ? 'bg-zinc-200 border-zinc-900 text-zinc-950'
                            : 'bg-white border-zinc-300 text-zinc-800 hover:border-zinc-600'
                        }`}
                      >
                        {inBatch ? (
                          <>
                            <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span>已入批量</span>
                          </>
                        ) : (
                          <>
                            <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span>批量打包</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={convertingId !== null || isBatchConverting}
                        onClick={() => void convertSingleSong(song)}
                        className="min-h-[48px] px-5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 text-white font-extrabold text-base inline-flex items-center gap-2 cursor-pointer whitespace-nowrap transition-colors"
                      >
                        {isConvertingThis ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                            <span>正在提取转码...</span>
                          </>
                        ) : (
                          <>
                            <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span>提取转 {targetFormat.toUpperCase()}</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
