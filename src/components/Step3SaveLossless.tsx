import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FolderDown,
  Loader2,
  Play,
  RotateCcw,
  Square,
} from 'lucide-react';
import type {
  AlbumMetadata,
  ConvertedTrackFile,
  DiscTrackItem,
  OutputAudioFormat,
} from '../types/music';
import {
  buildAlbumFolderName,
  buildTrackFileName,
  formatFileSize,
  getFormatLabel,
  packageAlbumAsZip,
  triggerBlobDownload,
} from '../utils/losslessAudio';

interface Step3SaveLosslessProps {
  tracks: DiscTrackItem[];
  album: AlbumMetadata;
  format: OutputAudioFormat;
  onChangeFormat: (fmt: OutputAudioFormat) => void;
  isConverting: boolean;
  convertProgress: { current: number; total: number; currentTitle: string };
  convertedFiles: ConvertedTrackFile[];
  onStartConvert: () => void;
  onBack: () => void;
  onStartOver: () => void;
}

const FORMAT_CARDS: Array<{
  id: OutputAudioFormat;
  title: string;
  desc: string;
}> = [
  {
    id: 'flac',
    title: 'FLAC 无损（推荐）',
    desc: '音质和原版 CD 一模一样，自带中文歌名、歌手与年份标签。',
  },
  {
    id: 'wav',
    title: 'WAV 原声无损',
    desc: '不压缩的原始光盘声音，老式客厅音响与车载 U 盘通用性最强。',
  },
  {
    id: 'mp3',
    title: 'MP3 高音质 (320k)',
    desc: '体积更小巧省空间，手机和便携小音箱可以装下更多专辑。',
  },
];

export function Step3SaveLossless({
  tracks,
  album,
  format,
  onChangeFormat,
  isConverting,
  convertProgress,
  convertedFiles,
  onStartConvert,
  onBack,
  onStartOver,
}: Step3SaveLosslessProps) {
  const [showTechSpecs, setShowTechSpecs] = useState(false);
  const [isPackagingZip, setIsPackagingZip] = useState(false);
  const [isSavingFolder, setIsSavingFolder] = useState(false);
  const [folderSaveMessage, setFolderSaveMessage] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const selectedTracks = tracks.filter((t) => t.selected);
  const folderName = buildAlbumFolderName(album);
  const sampleFileName = selectedTracks[0]
    ? buildTrackFileName(selectedTracks[0].trackNumber, selectedTracks[0].title, format)
    : `01 - 示例曲目.${format}`;
  const isFinished = convertedFiles.length > 0 && !isConverting;
  const totalBytes = convertedFiles.reduce((acc, f) => acc + f.sizeBytes, 0);

  const supportsDirectoryPicker =
    typeof window !== 'undefined' && 'showDirectoryPicker' in window;

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  const handlePlayResult = async (file: ConvertedTrackFile) => {
    if (playingId === file.id) {
      audioRef.current?.pause();
      audioRef.current = null;
      setPlayingId(null);
      return;
    }
    if (audioRef.current) {
      audioRef.current.pause();
    }
    const audio = new Audio(file.objectUrl);
    audio.onended = () => setPlayingId(null);
    audio.onerror = () => setPlayingId(null);
    audioRef.current = audio;
    setPlayingId(file.id);
    await audio.play().catch(() => setPlayingId(null));
  };

  const handleDownloadZip = async () => {
    if (convertedFiles.length === 0) return;
    setIsPackagingZip(true);
    try {
      const zipBlob = await packageAlbumAsZip(album, convertedFiles);
      triggerBlobDownload(zipBlob, `${folderName} (${getFormatLabel(format)}).zip`);
    } finally {
      setIsPackagingZip(false);
    }
  };

  const handleSaveDirectlyToFolder = async () => {
    if (!supportsDirectoryPicker || convertedFiles.length === 0) return;
    setIsSavingFolder(true);
    setFolderSaveMessage(null);
    try {
      const picker = (
        window as unknown as {
          showDirectoryPicker: (opts?: { mode?: string }) => Promise<FileSystemDirectoryHandle>;
        }
      ).showDirectoryPicker;
      const rootHandle = await picker({ mode: 'readwrite' });
      const albumDir = await rootHandle.getDirectoryHandle(folderName, { create: true });

      for (const file of convertedFiles) {
        const fh = await albumDir.getFileHandle(file.fileName, { create: true });
        const writable = await fh.createWritable();
        await writable.write(file.blob);
        await writable.close();
      }
      setFolderSaveMessage(
        `已成功将全部 ${convertedFiles.length} 首音频存入「${folderName}」文件夹！`
      );
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setFolderSaveMessage('当前浏览器暂不允许直接写入文件夹，请点左侧“一键打包下载整张专辑”即可保存。');
      }
    } finally {
      setIsSavingFolder(false);
    }
  };

  const percent =
    convertProgress.total > 0
      ? Math.round((convertProgress.current / convertProgress.total) * 100)
      : 0;

  return (
    <section className="bg-white dark:bg-[#141417] border-2 border-zinc-300 dark:border-zinc-700 rounded-2xl p-6 sm:p-8 space-y-7">
      <div className="space-y-2">
        <h1 className="text-3xl sm:text-4xl font-extrabold text-zinc-950 dark:text-white leading-tight [text-wrap:balance]">
          第三步：一键保存为无损或 MP3 文件
        </h1>
        <p className="text-lg text-zinc-700 dark:text-zinc-300 leading-relaxed">
          选好您需要的音频格式后，点一下深色大按钮，软件就会按顺序自动命名并生成带完整信息的音频文件。
        </p>
      </div>

      {/* Format Selection (FLAC / WAV / MP3) */}
      <div className="space-y-3">
        <h2 className="text-xl font-extrabold text-zinc-950 dark:text-white">
          选择音频保存格式（三选一）
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {FORMAT_CARDS.map((card) => {
            const active = format === card.id;
            return (
              <button
                key={card.id}
                type="button"
                disabled={isConverting}
                onClick={() => onChangeFormat(card.id)}
                aria-pressed={active}
                className={`text-left p-5 rounded-xl border-2 transition-colors cursor-pointer space-y-2 ${
                  active
                    ? 'border-zinc-950 dark:border-zinc-100 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950'
                    : 'border-zinc-300 dark:border-zinc-700 bg-[#F4F4F2] dark:bg-zinc-900 text-zinc-950 dark:text-zinc-100 hover:border-zinc-600 dark:hover:border-zinc-400'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-lg font-extrabold">{card.title}</span>
                  {active && <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />}
                </div>
                <p
                  className={`text-base leading-relaxed ${
                    active
                      ? 'text-zinc-200 dark:text-zinc-800'
                      : 'text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  {card.desc}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Automatic Naming Preview */}
      <div className="p-5 rounded-xl bg-[#F4F4F2] dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 space-y-2">
        <p className="text-base font-bold text-zinc-700 dark:text-zinc-300">
          自动整理的保存样式预览（共 <span className="tabular-nums">{selectedTracks.length}</span> 首）：
        </p>
        <p className="text-lg font-extrabold text-zinc-950 dark:text-white break-all">
          文件夹：{folderName} / {sampleFileName}
        </p>

        <button
          type="button"
          onClick={() => setShowTechSpecs((v) => !v)}
          className="pt-1 text-sm font-bold text-zinc-600 dark:text-zinc-400 inline-flex items-center gap-1 cursor-pointer hover:text-zinc-950 dark:hover:text-white"
        >
          {showTechSpecs ? (
            <ChevronUp className="w-4 h-4" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4" aria-hidden="true" />
          )}
          <span>查看音频技术规格（选看，无需手动设置）</span>
        </button>

        {showTechSpecs && (
          <p className="text-sm text-zinc-700 dark:text-zinc-300 pt-1 font-mono-nums">
            {format === 'mp3'
              ? '音频规格：320 kbps 恒定高码率立体声 MP3 · 44,100 Hz · 含 UTF-16 ID3v2.3 中文标签'
              : `音频规格：CD 标准 16-bit 线性 PCM · 44,100 Hz 立体声 · 含 UTF-8 曲目标签（${
                  format === 'flac' ? 'FLAC Vorbis Comment + MD5 校验' : 'RIFF WAVE LIST/INFO'
                }）`}
          </p>
        )}
      </div>

      {/* Primary Convert Action or Progress or Done State */}
      {!isConverting && !isFinished && (
        <button
          type="button"
          onClick={onStartConvert}
          className="w-full min-h-[76px] px-7 py-5 rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-950 font-extrabold text-2xl inline-flex items-center justify-center gap-3 cursor-pointer transition-colors border-2 border-zinc-950 dark:border-white"
        >
          <Download className="w-7 h-7 shrink-0" aria-hidden="true" />
          <span>开始一键转为 {getFormatLabel(format)}（{selectedTracks.length} 首）</span>
        </button>
      )}

      {isConverting && (
        <div
          role="status"
          aria-live="polite"
          className="p-6 rounded-2xl bg-[#ECECEA] dark:bg-zinc-900 border-2 border-zinc-800 dark:border-zinc-300 space-y-4"
        >
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Loader2 className="w-7 h-7 animate-spin text-zinc-900 dark:text-zinc-100 shrink-0" />
              <span className="text-xl font-extrabold text-zinc-950 dark:text-white">
                正在转换第 <span className="tabular-nums">{convertProgress.current}</span> /{' '}
                <span className="tabular-nums">{convertProgress.total}</span> 首
              </span>
            </div>
            <span className="text-2xl font-extrabold text-zinc-950 dark:text-white font-mono-nums">
              {percent}%
            </span>
          </div>

          <div className="w-full h-5 rounded-full bg-zinc-300 dark:bg-zinc-800 overflow-hidden border border-zinc-400 dark:border-zinc-600">
            <div
              className="h-full bg-zinc-900 dark:bg-zinc-100 transition-all duration-200"
              style={{ width: `${Math.max(6, percent)}%` }}
            />
          </div>

          <p className="text-lg font-medium text-zinc-800 dark:text-zinc-200">
            当前曲目：{convertProgress.currentTitle}（全程在您电脑本地处理，安全放心）
          </p>
        </div>
      )}

      {isFinished && (
        <div className="space-y-6">
          {/* Success Confirmation Banner */}
          <div
            role="status"
            className="p-6 rounded-2xl bg-[#ECECEA] dark:bg-zinc-900 border-2 border-zinc-900 dark:border-zinc-200 space-y-4"
          >
            <div className="flex items-start gap-3.5">
              <CheckCircle2
                className="w-9 h-9 text-zinc-950 dark:text-white shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div className="space-y-1">
                <h2 className="text-2xl font-extrabold text-zinc-950 dark:text-white">
                  转换完成！全部 {convertedFiles.length} 首曲目已准备就绪
                </h2>
                <p className="text-lg text-zinc-700 dark:text-zinc-300">
                  格式：{getFormatLabel(format)} · 总大小：
                  <span className="font-mono-nums font-bold">{formatFileSize(totalBytes)}</span> · 已自动记入“已存曲库”
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2">
              <button
                type="button"
                disabled={isPackagingZip}
                onClick={handleDownloadZip}
                className="min-h-[66px] px-6 py-4 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-950 font-extrabold text-xl inline-flex items-center justify-center gap-2.5 cursor-pointer transition-colors"
              >
                {isPackagingZip ? (
                  <>
                    <Loader2 className="w-6 h-6 animate-spin shrink-0" aria-hidden="true" />
                    <span>正在打包专辑...</span>
                  </>
                ) : (
                  <>
                    <Download className="w-6 h-6 shrink-0" aria-hidden="true" />
                    <span>一键打包下载整张专辑</span>
                  </>
                )}
              </button>

              {supportsDirectoryPicker && (
                <button
                  type="button"
                  disabled={isSavingFolder}
                  onClick={handleSaveDirectlyToFolder}
                  className="min-h-[66px] px-6 py-4 rounded-xl border-2 border-zinc-900 dark:border-zinc-200 bg-white dark:bg-zinc-950 text-zinc-950 dark:text-zinc-100 font-extrabold text-xl inline-flex items-center justify-center gap-2.5 cursor-pointer hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                >
                  {isSavingFolder ? (
                    <>
                      <Loader2 className="w-6 h-6 animate-spin shrink-0" aria-hidden="true" />
                      <span>正在写入文件夹...</span>
                    </>
                  ) : (
                    <>
                      <FolderDown className="w-6 h-6 shrink-0" aria-hidden="true" />
                      <span>直接存入电脑文件夹 / U盘</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {folderSaveMessage && (
              <p className="text-base font-bold text-zinc-900 dark:text-zinc-100 pt-1">
                {folderSaveMessage}
              </p>
            )}
          </div>

          {/* Individual Converted Track List with real playback */}
          <div className="space-y-3">
            <h3 className="text-xl font-extrabold text-zinc-950 dark:text-white">
              已生成的音频文件清单（可立即试听或单独下载）
            </h3>
            <div className="border-2 border-zinc-300 dark:border-zinc-700 rounded-xl divide-y-2 divide-zinc-200 dark:divide-zinc-800 overflow-hidden">
              {convertedFiles.map((file) => {
                const isPlaying = playingId === file.id;
                return (
                  <div
                    key={file.id}
                    className="p-4 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 bg-white dark:bg-[#141417]"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-lg font-extrabold text-zinc-950 dark:text-white break-all">
                        {file.fileName}
                      </p>
                      <p className="text-sm font-medium text-zinc-600 dark:text-zinc-400">
                        {file.artist} · {getFormatLabel(file.format)} ·{' '}
                        <span className="font-mono-nums">{formatFileSize(file.sizeBytes)}</span>
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handlePlayResult(file)}
                        className={`min-h-[44px] px-4 py-2 rounded-lg border-2 font-bold text-base inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                          isPlaying
                            ? 'bg-zinc-900 border-zinc-950 text-white dark:bg-zinc-100 dark:border-white dark:text-zinc-950'
                            : 'border-zinc-400 dark:border-zinc-600 text-zinc-900 dark:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800'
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
                            <span>试听成片</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => triggerBlobDownload(file.blob, file.fileName)}
                        className="min-h-[44px] px-4 py-2 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 border-2 border-zinc-950 dark:border-zinc-100 font-bold text-base inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap hover:bg-zinc-800 dark:hover:bg-white"
                      >
                        <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>单独保存</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Footer Navigation */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 pt-4 border-t-2 border-zinc-200 dark:border-zinc-800">
        <button
          type="button"
          disabled={isConverting}
          onClick={onBack}
          className="min-h-[56px] px-6 py-3 rounded-xl border-2 border-zinc-400 dark:border-zinc-600 text-zinc-900 dark:text-white font-bold text-lg inline-flex items-center justify-center gap-2 cursor-pointer hover:bg-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap"
        >
          <ArrowLeft className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span>返回修改歌名</span>
        </button>

        {isFinished && (
          <button
            type="button"
            onClick={onStartOver}
            className="min-h-[56px] px-7 py-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-950 font-extrabold text-lg inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>再转存下一张光盘</span>
          </button>
        )}
      </div>
    </section>
  );
}
