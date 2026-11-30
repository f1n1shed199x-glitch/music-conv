import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Disc3,
  Edit3,
  Loader2,
  Play,
  RefreshCw,
  Search,
  Square,
} from 'lucide-react';
import type { AlbumCandidate, AlbumMetadata, DiscTrackItem } from '../types/music';
import { ASSETS } from '../data/guideContent';
import { formatDuration } from '../utils/losslessAudio';

interface Step2MatchMetadataProps {
  tracks: DiscTrackItem[];
  album: AlbumMetadata;
  searchQuery: string;
  onChangeSearchQuery: (q: string) => void;
  isSearching: boolean;
  isApplyingRelease: boolean;
  searchError: string | null;
  candidates: AlbumCandidate[];
  selectedCandidateId: string | null;
  onRunSearch: (queryOverride?: string) => void;
  onSelectCandidate: (candidate: AlbumCandidate) => void;
  onUpdateAlbum: (patch: Partial<AlbumMetadata>) => void;
  onUpdateTrack: (trackId: string, patch: Partial<DiscTrackItem>) => void;
  onToggleAllTracks: (selected: boolean) => void;
  onBack: () => void;
  onNext: () => void;
}

export function Step2MatchMetadata({
  tracks,
  album,
  searchQuery,
  onChangeSearchQuery,
  isSearching,
  isApplyingRelease,
  searchError,
  candidates,
  selectedCandidateId,
  onRunSearch,
  onSelectCandidate,
  onUpdateAlbum,
  onUpdateTrack,
  onToggleAllTracks,
  onBack,
  onNext,
}: Step2MatchMetadataProps) {
  const [showOtherMatches, setShowOtherMatches] = useState(false);
  const [editingAlbum, setEditingAlbum] = useState(false);
  const [editingTrackId, setEditingTrackId] = useState<string | null>(null);
  const [editingTitleDraft, setEditingTitleDraft] = useState('');
  const [playingTrackId, setPlayingTrackId] = useState<string | null>(null);
  const [coverBroken, setCoverBroken] = useState(false);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const bufferSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);

  useEffect(() => {
    setCoverBroken(false);
  }, [album.coverUrl]);

  const stopPreview = () => {
    if (bufferSourceRef.current) {
      try {
        bufferSourceRef.current.stop();
      } catch {
        // Ignore already-stopped source
      }
      bufferSourceRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current = null;
    }
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    setPlayingTrackId(null);
  };

  useEffect(() => {
    return () => stopPreview();
  }, []);

  const handleTogglePlay = async (track: DiscTrackItem) => {
    if (playingTrackId === track.id) {
      stopPreview();
      return;
    }
    stopPreview();

    if (track.audioBuffer) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const src = ctx.createBufferSource();
      src.buffer = track.audioBuffer;
      src.connect(ctx.destination);
      src.onended = () => {
        setPlayingTrackId((curr) => (curr === track.id ? null : curr));
      };
      audioCtxRef.current = ctx;
      bufferSourceRef.current = src;
      setPlayingTrackId(track.id);
      src.start(0);
    } else if (track.file) {
      const url = URL.createObjectURL(track.file);
      const audio = new Audio(url);
      audio.onended = () => {
        setPlayingTrackId((curr) => (curr === track.id ? null : curr));
      };
      audio.onerror = () => {
        setPlayingTrackId(null);
      };
      objectUrlRef.current = url;
      audioElRef.current = audio;
      setPlayingTrackId(track.id);
      await audio.play().catch(() => setPlayingTrackId(null));
    }
  };

  const selectedCount = tracks.filter((t) => t.selected).length;
  const allSelected = tracks.length > 0 && selectedCount === tracks.length;

  const startEditTrack = (track: DiscTrackItem) => {
    setEditingTrackId(track.id);
    setEditingTitleDraft(track.title);
  };

  const commitEditTrack = (trackId: string) => {
    const trimmed = editingTitleDraft.trim();
    if (trimmed) {
      onUpdateTrack(trackId, { title: trimmed });
    }
    setEditingTrackId(null);
  };

  return (
    <section className="bg-white dark:bg-[#141417] border-2 border-zinc-300 dark:border-zinc-700 rounded-2xl p-6 sm:p-8 space-y-7">
      <div className="space-y-2">
        <h1 className="text-3xl sm:text-4xl font-extrabold text-zinc-950 dark:text-white leading-tight [text-wrap:balance]">
          第二步：自动匹配歌名与专辑信息
        </h1>
        <p className="text-lg text-zinc-700 dark:text-zinc-300 leading-relaxed">
          软件已自动联网查询音乐资料库并填好歌名。您可以点“试听”听一听，确认无误后直接点下方按钮保存。
        </p>
      </div>

      {/* Online Search Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onRunSearch();
        }}
        className="flex flex-col sm:flex-row gap-3"
      >
        <label htmlFor="album-search-input" className="sr-only">
          输入专辑名或歌手名联网查找
        </label>
        <div className="relative flex-1">
          <Search
            className="w-6 h-6 text-zinc-500 dark:text-zinc-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            id="album-search-input"
            type="text"
            value={searchQuery}
            onChange={(e) => onChangeSearchQuery(e.target.value)}
            placeholder="输入歌手或专辑名，例如：邓丽君 淡淡幽情"
            className="w-full min-h-[58px] pl-13 pr-4 py-3 rounded-xl border-2 border-zinc-400 dark:border-zinc-600 bg-[#F4F4F2] dark:bg-zinc-900 text-lg font-medium text-zinc-950 dark:text-white placeholder:text-zinc-500 dark:placeholder:text-zinc-400"
          />
        </div>
        <button
          type="submit"
          disabled={isSearching || !searchQuery.trim()}
          className="min-h-[58px] px-6 py-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-950 font-bold text-lg inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
        >
          {isSearching ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin shrink-0" aria-hidden="true" />
              <span>正在查资料...</span>
            </>
          ) : (
            <>
              <RefreshCw className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span>联网查找</span>
            </>
          )}
        </button>
      </form>

      {/* Searching / Applying Status */}
      {(isSearching || isApplyingRelease) && (
        <div
          role="status"
          className="p-5 rounded-xl bg-[#ECECEA] dark:bg-zinc-900 border-2 border-zinc-500 dark:border-zinc-500 flex items-center gap-3.5 text-zinc-950 dark:text-zinc-100"
        >
          <Loader2 className="w-6 h-6 animate-spin shrink-0" aria-hidden="true" />
          <span className="text-lg font-bold">
            {isApplyingRelease
              ? '正在把这张专辑的完整歌名自动填进列表，请稍候...'
              : '正在连接网上音乐资料库查找这张光盘的歌名，请稍候...'}
          </span>
        </div>
      )}

      {searchError && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-zinc-100 dark:bg-zinc-900 border-2 border-zinc-800 dark:border-zinc-400 text-zinc-950 dark:text-zinc-100 text-base font-bold"
        >
          {searchError}（您依然可以在下方直接手动修改专辑名和歌名，不影响转存。）
        </div>
      )}

      {/* Matched Album Summary */}
      <div className="p-5 sm:p-6 rounded-xl bg-[#F4F4F2] dark:bg-zinc-900 border-2 border-zinc-300 dark:border-zinc-700 flex flex-col sm:flex-row gap-6 items-start">
        <div className="w-32 h-32 sm:w-36 sm:h-36 rounded-xl overflow-hidden border-2 border-zinc-300 dark:border-zinc-600 bg-zinc-200 dark:bg-zinc-800 shrink-0">
          {album.coverUrl && !coverBroken ? (
            <img
              src={album.coverUrl}
              alt={`${album.title} 专辑封面`}
              referrerPolicy="no-referrer"
              onError={() => setCoverBroken(true)}
              className="w-full h-full object-cover grayscale-[20%]"
            />
          ) : (
            <img
              src={ASSETS.archivalCdHero}
              alt="经典银色音乐光盘封面"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover grayscale-[35%]"
            />
          )}
        </div>

        <div className="flex-1 min-w-0 space-y-3 w-full">
          {!editingAlbum ? (
            <>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-zinc-700 dark:text-zinc-300 inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{album.sourceLabel}</span>
                  </p>
                  <h2 className="text-2xl sm:text-3xl font-extrabold text-zinc-950 dark:text-white mt-1 break-words">
                    {album.title}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingAlbum(true)}
                  className="px-4 py-2 rounded-lg border-2 border-zinc-400 dark:border-zinc-600 text-zinc-900 dark:text-white font-bold text-base inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer hover:bg-zinc-200 dark:hover:bg-zinc-800"
                >
                  <Edit3 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>修改专辑信息</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 text-lg font-semibold text-zinc-700 dark:text-zinc-300">
                <span>演唱者：{album.artist}</span>
                {album.year && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{album.year} 年</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">共 {tracks.length} 首曲目</span>
              </div>

              {candidates.length > 1 && (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setShowOtherMatches((v) => !v)}
                    className="text-base font-bold text-zinc-900 dark:text-zinc-100 underline underline-offset-4 cursor-pointer hover:text-zinc-600 dark:hover:text-zinc-300"
                  >
                    {showOtherMatches
                      ? '收起其他版本'
                      : `网上还找到 ${candidates.length - 1} 个其他版本，点此切换`}
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                    专辑名称
                  </label>
                  <input
                    type="text"
                    value={album.title}
                    onChange={(e) => onUpdateAlbum({ title: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-lg border-2 border-zinc-400 dark:border-zinc-500 bg-white dark:bg-zinc-950 text-lg font-bold text-zinc-950 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                    演唱者 / 演奏家
                  </label>
                  <input
                    type="text"
                    value={album.artist}
                    onChange={(e) => onUpdateAlbum({ artist: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-lg border-2 border-zinc-400 dark:border-zinc-500 bg-white dark:bg-zinc-950 text-lg font-bold text-zinc-950 dark:text-white"
                  />
                </div>
              </div>
              <div className="flex items-end justify-between gap-3">
                <div className="w-40">
                  <label className="block text-sm font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                    发行年份
                  </label>
                  <input
                    type="text"
                    value={album.year}
                    onChange={(e) => onUpdateAlbum({ year: e.target.value })}
                    placeholder="如 1983"
                    className="w-full px-3.5 py-2.5 rounded-lg border-2 border-zinc-400 dark:border-zinc-500 bg-white dark:bg-zinc-950 text-lg font-bold text-zinc-950 dark:text-white tabular-nums"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setEditingAlbum(false)}
                  className="px-5 py-2.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 font-bold text-base inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-5 h-5" aria-hidden="true" />
                  <span>保存修改</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Alternative Online Database Matches */}
      {showOtherMatches && candidates.length > 0 && (
        <div className="space-y-3 border-t border-zinc-200 dark:border-zinc-800 pt-5">
          <h3 className="text-lg font-extrabold text-zinc-950 dark:text-white">
            点选最符合您手里光盘的版本（点一下就会自动换歌名）：
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {candidates.slice(0, 6).map((cand) => {
              const isSelected = cand.id === selectedCandidateId;
              return (
                <button
                  key={`${cand.source}-${cand.id}`}
                  type="button"
                  onClick={() => {
                    onSelectCandidate(cand);
                    setShowOtherMatches(false);
                  }}
                  className={`text-left p-4 rounded-xl border-2 transition-colors cursor-pointer flex items-center gap-3.5 ${
                    isSelected
                      ? 'border-zinc-950 dark:border-zinc-100 bg-zinc-200/80 dark:bg-zinc-800'
                      : 'border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:border-zinc-700 dark:hover:border-zinc-300'
                  }`}
                >
                  <div className="w-14 h-14 rounded-lg overflow-hidden bg-zinc-200 dark:bg-zinc-800 shrink-0 flex items-center justify-center">
                    {cand.coverUrl ? (
                      <img
                        src={cand.coverUrl}
                        alt={cand.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover grayscale-[20%]"
                      />
                    ) : (
                      <Disc3 className="w-7 h-7 text-zinc-500" aria-hidden="true" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-base font-extrabold text-zinc-950 dark:text-white truncate">
                      {cand.title}
                    </p>
                    <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300 truncate mt-0.5">
                      {cand.artist}
                      {cand.year ? ` · ${cand.year}` : ''}
                      {cand.trackCount > 0 ? ` · ${cand.trackCount}首` : ''}
                    </p>
                    <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mt-0.5">
                      {cand.source === 'itunes' ? 'iTunes 乐库' : 'MusicBrainz 国际乐库'}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Tracklist Table */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-xl font-extrabold text-zinc-950 dark:text-white">
            曲目清单（已选 <span className="tabular-nums">{selectedCount}</span> /{' '}
            <span className="tabular-nums">{tracks.length}</span> 首）
          </h3>
          <button
            type="button"
            onClick={() => onToggleAllTracks(!allSelected)}
            className="px-4 py-2 rounded-lg border-2 border-zinc-300 dark:border-zinc-600 text-base font-bold text-zinc-800 dark:text-zinc-200 cursor-pointer hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            {allSelected ? '全部取消勾选' : '全部勾选'}
          </button>
        </div>

        <div className="border-2 border-zinc-300 dark:border-zinc-700 rounded-xl divide-y-2 divide-zinc-200 dark:divide-zinc-800 overflow-hidden">
          {tracks.map((track) => {
            const isEditing = editingTrackId === track.id;
            const isPlaying = playingTrackId === track.id;
            return (
              <div
                key={track.id}
                className={`p-4 flex flex-wrap sm:flex-nowrap items-center gap-4 transition-colors ${
                  track.selected
                    ? 'bg-white dark:bg-[#141417]'
                    : 'bg-zinc-100/80 dark:bg-zinc-950 opacity-65'
                }`}
              >
                <label className="inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={track.selected}
                    onChange={(e) =>
                      onUpdateTrack(track.id, { selected: e.target.checked })
                    }
                    aria-label={`选择第 ${track.trackNumber} 首 ${track.title}`}
                    className="w-6 h-6 rounded border-2 border-zinc-500 accent-zinc-900 dark:accent-zinc-100 cursor-pointer"
                  />
                </label>

                <span className="w-9 text-lg font-extrabold text-zinc-500 dark:text-zinc-400 font-mono-nums shrink-0">
                  {String(track.trackNumber).padStart(2, '0')}
                </span>

                <div className="flex-1 min-w-[200px]">
                  {isEditing ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={editingTitleDraft}
                        onChange={(e) => setEditingTitleDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitEditTrack(track.id);
                          if (e.key === 'Escape') setEditingTrackId(null);
                        }}
                        autoFocus
                        className="flex-1 px-3 py-2 rounded-lg border-2 border-zinc-900 dark:border-zinc-200 bg-white dark:bg-zinc-900 text-lg font-bold text-zinc-950 dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={() => commitEditTrack(track.id)}
                        className="px-4 py-2 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 font-bold text-base cursor-pointer whitespace-nowrap shrink-0"
                      >
                        确定
                      </button>
                    </div>
                  ) : (
                    <div>
                      <p className="text-lg sm:text-xl font-bold text-zinc-950 dark:text-white break-words">
                        {track.title}
                      </p>
                      <p className="text-sm text-zinc-600 dark:text-zinc-400">
                        {track.artist || album.artist} · 原文件名：{track.originalFileName}
                      </p>
                    </div>
                  )}
                </div>

                <span className="text-base font-bold text-zinc-700 dark:text-zinc-300 font-mono-nums shrink-0">
                  {formatDuration(track.displayDurationSec)}
                </span>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleTogglePlay(track)}
                    className={`min-h-[44px] px-4 py-2 rounded-lg border-2 font-bold text-base inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                      isPlaying
                        ? 'bg-zinc-900 border-zinc-950 text-white dark:bg-zinc-100 dark:border-white dark:text-zinc-950'
                        : 'bg-white dark:bg-zinc-900 border-zinc-400 dark:border-zinc-600 text-zinc-900 dark:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800'
                    }`}
                  >
                    {isPlaying ? (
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

                  {!isEditing && (
                    <button
                      type="button"
                      onClick={() => startEditTrack(track)}
                      className="min-h-[44px] px-3.5 py-2 rounded-lg border-2 border-zinc-300 dark:border-zinc-600 text-zinc-800 dark:text-zinc-200 font-bold text-base inline-flex items-center gap-1 cursor-pointer whitespace-nowrap hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    >
                      <Edit3 className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>改名</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Bottom Navigation Actions */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 pt-3 border-t-2 border-zinc-200 dark:border-zinc-800">
        <button
          type="button"
          onClick={() => {
            stopPreview();
            onBack();
          }}
          className="min-h-[60px] px-6 py-3 rounded-xl border-2 border-zinc-400 dark:border-zinc-600 text-zinc-900 dark:text-white font-bold text-lg inline-flex items-center justify-center gap-2 cursor-pointer hover:bg-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap"
        >
          <ArrowLeft className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span>返回重选光盘</span>
        </button>

        <button
          type="button"
          disabled={selectedCount === 0}
          onClick={() => {
            stopPreview();
            onNext();
          }}
          className="min-h-[64px] px-8 py-4 rounded-xl bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-950 font-extrabold text-xl inline-flex items-center justify-center gap-2.5 cursor-pointer transition-colors border-2 border-zinc-950 dark:border-white whitespace-nowrap"
        >
          <span>歌名没问题，去保存音频</span>
          <ArrowRight className="w-6 h-6 shrink-0" aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}
