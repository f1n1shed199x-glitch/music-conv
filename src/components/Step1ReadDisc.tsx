import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Disc3,
  Download,
  FileAudio,
  FolderOpen,
  Loader2,
  Monitor,
  RefreshCw,
  Search,
} from 'lucide-react';
import type { DesktopCdDriveInfo } from '../types/desktop';
import { formatFileSize } from '../utils/losslessAudio';
import { SAMPLE_DISCS, type SampleDiscPreset } from '../utils/sampleDiscGenerator';

interface DesktopDownloadMeta {
  available: boolean;
  sizeBytes: number | null;
  downloadPath: string;
}

interface Step1ReadDiscProps {
  isReadingFiles: boolean;
  readStatusText: string;
  cdaWarningCount: number;
  errorMessage: string | null;
  onFilesSelected: (files: FileList | null) => void;
  onRipDesktopDrive: (drive: DesktopCdDriveInfo) => void;
  onLoadSampleDisc: (preset: SampleDiscPreset) => void;
  onDismissCdaWarning: () => void;
  onOpenOnlineSearch: () => void;
}

export function Step1ReadDisc({
  isReadingFiles,
  readStatusText,
  cdaWarningCount,
  errorMessage,
  onFilesSelected,
  onRipDesktopDrive,
  onLoadSampleDisc,
  onDismissCdaWarning,
  onOpenOnlineSearch,
}: Step1ReadDiscProps) {
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isDesktop = Boolean(typeof window !== 'undefined' && window.ledieDesktop?.isDesktop);
  const [drives, setDrives] = useState<DesktopCdDriveInfo[]>([]);
  const [isScanningDrives, setIsScanningDrives] = useState(false);
  const [desktopMeta, setDesktopMeta] = useState<DesktopDownloadMeta | null>(null);
  const [downloadNotice, setDownloadNotice] = useState<string | null>(null);

  const scanOpticalDrives = useCallback(async () => {
    if (!window.ledieDesktop?.isDesktop) return;
    setIsScanningDrives(true);
    try {
      const found = await window.ledieDesktop.listCdDrives();
      setDrives(Array.isArray(found) ? found : []);
    } catch {
      setDrives([]);
    } finally {
      setIsScanningDrives(false);
    }
  }, []);

  useEffect(() => {
    if (isDesktop) {
      void scanOpticalDrives();
      return;
    }

    let cancelled = false;
    fetch('/api/desktop/info', { headers: { Accept: 'application/json' } })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data && typeof data.available === 'boolean') {
          setDesktopMeta({
            available: data.available,
            sizeBytes: typeof data.sizeBytes === 'number' ? data.sizeBytes : null,
            downloadPath: typeof data.downloadPath === 'string' ? data.downloadPath : '/api/desktop/download',
          });
        }
      })
      .catch(() => {
        // Keep default download path if info endpoint is unreachable
      });
    return () => {
      cancelled = true;
    };
  }, [isDesktop, scanOpticalDrives]);

  const handleDownloadWindowsApp = () => {
    setDownloadNotice(null);
    if (desktopMeta && !desktopMeta.available) {
      setDownloadNotice(
        'Windows 桌面版安装包尚未发布：请先将最新代码推送到 GitHub，待仓库 Actions 页面自动打包完成后刷新本页即可直接下载。'
      );
      return;
    }
    const url = desktopMeta?.downloadPath || '/api/desktop/download';
    const link = document.createElement('a');
    link.href = url;
    link.download = '乐碟珍藏-Windows桌面版.exe';
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const readyAudioDrives = drives.filter((d) => d.hasAudioCd && d.trackCount > 0);

  return (
    <section className="bg-white border-2 border-zinc-300 rounded-2xl p-6 sm:p-8 space-y-8">
      <div className="space-y-3">
        <h1 className="text-3xl sm:text-4xl font-extrabold text-zinc-950 leading-tight [text-wrap:balance]">
          第一步：读取您的音乐光盘
        </h1>
        <p className="text-lg sm:text-xl text-zinc-700 leading-relaxed max-w-2xl">
          {isDesktop
            ? '把音乐 CD 放入电脑光驱后，点下方深色大按钮即可直接提取光盘里的真无损原声并自动联网认歌名。'
            : '把光盘放进电脑光驱后，点下面深色大按钮选中光盘。接下来匹配歌名、转为无损或 MP3 文件，软件都会自动帮您办好。'}
        </p>
      </div>

      {/* Hidden native inputs for directory and audio files */}
      <input
        ref={folderInputRef}
        type="file"
        multiple
        webkitdirectory=""
        className="hidden"
        onChange={(e) => {
          onFilesSelected(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="audio/*,.wav,.aiff,.aif,.flac,.mp3,.m4a,.ogg,.cda"
        className="hidden"
        onChange={(e) => {
          onFilesSelected(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Desktop Direct Optical CD Drive Panel (Shown automatically in Windows/Mac Desktop App) */}
      {isDesktop && (
        <div className="p-6 rounded-2xl bg-[#F4F4F2] border-2 border-zinc-900 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <h2 className="text-xl sm:text-2xl font-extrabold text-zinc-950">
                电脑光驱直读模式（免转换 .cda）
              </h2>
              <p className="text-base text-zinc-700">
                {isScanningDrives
                  ? '正在检测电脑光驱中是否放入音乐 CD...'
                  : readyAudioDrives.length > 0
                  ? `已检测到 ${readyAudioDrives.length} 张音乐光盘，点击下方大按钮直接无损提取`
                  : '暂未检测到音乐 CD，请把光盘放进光驱并等待几秒后点“重新检测光驱”'}
              </p>
            </div>
            <button
              type="button"
              disabled={isScanningDrives || isReadingFiles}
              onClick={() => void scanOpticalDrives()}
              className="min-h-[48px] px-4 py-2 rounded-xl border-2 border-zinc-400 bg-white hover:border-zinc-900 text-zinc-900 font-bold text-base inline-flex items-center gap-2 cursor-pointer whitespace-nowrap transition-colors"
            >
              <RefreshCw
                className={`w-5 h-5 shrink-0 ${isScanningDrives ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>重新检测光驱</span>
            </button>
          </div>

          {readyAudioDrives.length > 0 && (
            <div className="space-y-3">
              {readyAudioDrives.map((drive) => (
                <button
                  key={drive.driveLetter}
                  type="button"
                  disabled={isReadingFiles}
                  onClick={() => onRipDesktopDrive(drive)}
                  className="w-full min-h-[78px] px-7 py-5 rounded-2xl bg-zinc-900 hover:bg-zinc-800 disabled:opacity-60 text-white font-extrabold text-xl sm:text-2xl inline-flex items-center justify-center gap-3.5 cursor-pointer transition-colors border-2 border-zinc-950"
                >
                  {isReadingFiles ? (
                    <>
                      <Loader2 className="w-7 h-7 animate-spin shrink-0" aria-hidden="true" />
                      <span>{readStatusText || '正在直接提取光盘无损音轨，请稍候...'}</span>
                    </>
                  ) : (
                    <>
                      <Disc3 className="w-7 h-7 shrink-0" aria-hidden="true" />
                      <span>
                        一键直接读取光驱 {drive.driveLetter.length === 1 ? `${drive.driveLetter}:` : drive.volumeLabel}（共{' '}
                        {drive.trackCount} 首歌曲）
                      </span>
                    </>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Primary Action Area */}
      <div className="space-y-4">
        <button
          type="button"
          disabled={isReadingFiles}
          onClick={() => folderInputRef.current?.click()}
          className={`w-full min-h-[76px] px-7 py-5 rounded-2xl font-extrabold text-xl sm:text-2xl inline-flex items-center justify-center gap-3.5 cursor-pointer transition-colors border-2 ${
            isDesktop && readyAudioDrives.length > 0
              ? 'bg-white hover:bg-zinc-100 text-zinc-950 border-zinc-400'
              : 'bg-zinc-900 hover:bg-zinc-800 disabled:opacity-60 text-white border-zinc-950'
          }`}
        >
          {isReadingFiles && !(isDesktop && readyAudioDrives.length > 0) ? (
            <>
              <Loader2 className="w-7 h-7 animate-spin shrink-0" aria-hidden="true" />
              <span>{readStatusText || '正在读取光盘曲目，请稍候...'}</span>
            </>
          ) : (
            <>
              <FolderOpen className="w-7 h-7 shrink-0" aria-hidden="true" />
              <span>打开光盘或音乐文件夹</span>
            </>
          )}
        </button>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={isReadingFiles}
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[54px] px-5 py-3 rounded-xl border-2 border-zinc-400 bg-white text-zinc-900 font-bold text-lg inline-flex items-center gap-2 cursor-pointer hover:bg-zinc-100 transition-colors whitespace-nowrap"
            >
              <FileAudio className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span>单独挑选音频文件</span>
            </button>

            <button
              type="button"
              onClick={onOpenOnlineSearch}
              className="min-h-[54px] px-5 py-3 rounded-xl border-2 border-zinc-400 bg-[#F4F4F2] text-zinc-900 font-bold text-lg inline-flex items-center gap-2 cursor-pointer hover:bg-zinc-200 transition-colors whitespace-nowrap"
            >
              <Search className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span>直接网上搜歌下载</span>
            </button>
          </div>

          <p className="text-base text-zinc-600">
            支持 AIFF · WAV · FLAC · MP3 · M4A
          </p>
        </div>
      </div>

      {/* Friendly error notice */}
      {errorMessage && (
        <div
          role="alert"
          className="p-5 rounded-xl bg-zinc-100 border-2 border-zinc-900 text-zinc-950 flex items-start gap-3.5"
        >
          <AlertCircle className="w-6 h-6 shrink-0 mt-0.5 text-zinc-900" aria-hidden="true" />
          <div className="space-y-1">
            <p className="text-lg font-bold">没有读到可用的音频文件</p>
            <p className="text-base leading-relaxed text-zinc-800">{errorMessage}</p>
          </div>
        </div>
      )}

      {/* Windows .cda helpful guide */}
      {cdaWarningCount > 0 && (
        <div
          role="status"
          className="p-6 rounded-xl bg-[#ECECEA] border-2 border-zinc-800 space-y-3"
        >
          <div className="flex items-start justify-between gap-4">
            <h2 className="text-xl font-extrabold text-zinc-950">
              检测到 {cdaWarningCount} 个 Windows 光盘快捷入口文件 (.cda)
            </h2>
            <button
              type="button"
              onClick={onDismissCdaWarning}
              className="px-3.5 py-1.5 rounded-lg border-2 border-zinc-700 text-sm font-bold text-zinc-950 cursor-pointer whitespace-nowrap shrink-0"
            >
              知道了
            </button>
          </div>
          <p className="text-base text-zinc-800 leading-relaxed">
            网页浏览器无法直接从 Windows 的 .cda 图标读取光驱音轨。建议直接下载下方的 <strong>Windows 桌面版（绿色单文件，免安装）</strong> 一键直读光驱；或按以下 3 步先提取无损原声：
          </p>
          <div className="pt-1">
            <button
              type="button"
              onClick={handleDownloadWindowsApp}
              className="min-h-[52px] px-5 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white font-extrabold text-base inline-flex items-center gap-2 cursor-pointer whitespace-nowrap transition-colors"
            >
              <Download className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span>下载 Windows 桌面版（直接读取 .cda 光盘）</span>
            </button>
          </div>
          <ol className="list-decimal list-inside space-y-2 text-base font-medium text-zinc-900">
            <li>打开电脑自带的“Windows Media Player（旧版媒体播放器）”。</li>
            <li>点顶部“翻录设置 → 格式 → 选 WAV（无损）”，再点“翻录 CD”。</li>
            <li>翻录完成后，回到本软件点深色大按钮选中“音乐”文件夹，即可自动上网配齐歌名并转存。</li>
          </ol>
        </div>
      )}

      {/* Windows Desktop Direct Download Strip (Shown only in Web Browser) */}
      {!isDesktop && (
        <div className="p-5 sm:p-6 rounded-2xl bg-[#F4F4F2] border-2 border-zinc-300 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-xl bg-white border-2 border-zinc-300 flex items-center justify-center shrink-0">
              <Monitor className="w-6 h-6 text-zinc-900" aria-hidden="true" />
            </div>
            <div className="space-y-1 min-w-0">
              <h2 className="text-lg sm:text-xl font-extrabold text-zinc-950">
                Windows 电脑直读 CD 桌面版（免安装）
              </h2>
              <p className="text-base text-zinc-700 leading-relaxed">
                可直接跳过 .cda 一键提取光驱无损原声并自动认歌名
                {desktopMeta?.available && desktopMeta.sizeBytes
                  ? ` · 约 ${formatFileSize(desktopMeta.sizeBytes)}`
                  : ' · 绿色便携单文件'}
              </p>
              {downloadNotice && (
                <p role="status" className="text-sm font-bold text-zinc-900 pt-1">
                  {downloadNotice}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={handleDownloadWindowsApp}
            className="min-h-[54px] px-5 py-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white font-extrabold text-base sm:text-lg inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
          >
            <Download className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>下载 Windows 桌面版</span>
          </button>
        </div>
      )}

      {/* Instant Sample Disc Experience Section */}
      <div className="border-t-2 border-zinc-200 pt-7 space-y-4">
        <div className="space-y-1">
          <h2 className="text-xl sm:text-2xl font-extrabold text-zinc-950">
            手头暂时没有光盘？点一张示例光盘体验
          </h2>
          <p className="text-base text-zinc-600">
            点下面任意一张经典唱片，软件会装入真实可试听的音频，自动联网认歌名并支持导出 FLAC / WAV / MP3。
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3.5">
          {SAMPLE_DISCS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              disabled={isReadingFiles}
              onClick={() => onLoadSampleDisc(preset)}
              className="w-full text-left p-5 rounded-xl border-2 border-zinc-300 bg-[#F4F4F2] hover:border-zinc-900 hover:bg-zinc-200/70 transition-colors cursor-pointer flex items-center justify-between gap-4"
            >
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-12 h-12 rounded-full bg-white border-2 border-zinc-300 flex items-center justify-center shrink-0">
                  <Disc3 className="w-6 h-6 text-zinc-900" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-lg sm:text-xl font-extrabold text-zinc-950 truncate">
                    {preset.label}
                  </p>
                  <p className="text-base text-zinc-600 mt-0.5">
                    {preset.subtitle}
                  </p>
                </div>
              </div>
              <span className="px-4 py-2 rounded-lg bg-zinc-900 text-white font-bold text-base whitespace-nowrap shrink-0">
                放入这张盘
              </span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
