import { useRef } from 'react';
import { AlertCircle, Disc3, FileAudio, FolderOpen, Loader2, Search } from 'lucide-react';
import { SAMPLE_DISCS, type SampleDiscPreset } from '../utils/sampleDiscGenerator';

interface Step1ReadDiscProps {
  isReadingFiles: boolean;
  readStatusText: string;
  cdaWarningCount: number;
  errorMessage: string | null;
  onFilesSelected: (files: FileList | null) => void;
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
  onLoadSampleDisc,
  onDismissCdaWarning,
  onOpenOnlineSearch,
}: Step1ReadDiscProps) {
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <section className="bg-white dark:bg-[#141417] border-2 border-zinc-300 dark:border-zinc-700 rounded-2xl p-6 sm:p-8 space-y-8">
      <div className="space-y-3">
        <h1 className="text-3xl sm:text-4xl font-extrabold text-zinc-950 dark:text-white leading-tight [text-wrap:balance]">
          第一步：读取您的音乐光盘
        </h1>
        <p className="text-lg sm:text-xl text-zinc-700 dark:text-zinc-300 leading-relaxed max-w-2xl">
          把光盘放进电脑光驱后，点下面深色大按钮选中光盘。接下来匹配歌名、转为无损或 MP3 文件，软件都会自动帮您办好。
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

      {/* Primary Action Area */}
      <div className="space-y-4">
        <button
          type="button"
          disabled={isReadingFiles}
          onClick={() => folderInputRef.current?.click()}
          className="w-full min-h-[76px] px-7 py-5 rounded-2xl bg-zinc-900 hover:bg-zinc-800 disabled:opacity-60 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-950 font-extrabold text-xl sm:text-2xl inline-flex items-center justify-center gap-3.5 cursor-pointer transition-colors border-2 border-zinc-950 dark:border-white"
        >
          {isReadingFiles ? (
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
              className="min-h-[54px] px-5 py-3 rounded-xl border-2 border-zinc-400 dark:border-zinc-600 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 font-bold text-lg inline-flex items-center gap-2 cursor-pointer hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
            >
              <FileAudio className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span>单独挑选音频文件</span>
            </button>

            <button
              type="button"
              onClick={onOpenOnlineSearch}
              className="min-h-[54px] px-5 py-3 rounded-xl border-2 border-zinc-400 dark:border-zinc-600 bg-[#F4F4F2] dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 font-bold text-lg inline-flex items-center gap-2 cursor-pointer hover:bg-zinc-200 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
            >
              <Search className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span>直接网上搜歌下载</span>
            </button>
          </div>

          <p className="text-base text-zinc-600 dark:text-zinc-400">
            支持 AIFF · WAV · FLAC · MP3 · M4A
          </p>
        </div>
      </div>

      {/* Friendly error notice */}
      {errorMessage && (
        <div
          role="alert"
          className="p-5 rounded-xl bg-zinc-100 dark:bg-zinc-900 border-2 border-zinc-900 dark:border-zinc-300 text-zinc-950 dark:text-zinc-100 flex items-start gap-3.5"
        >
          <AlertCircle className="w-6 h-6 shrink-0 mt-0.5 text-zinc-900 dark:text-zinc-200" aria-hidden="true" />
          <div className="space-y-1">
            <p className="text-lg font-bold">没有读到可用的音频文件</p>
            <p className="text-base leading-relaxed text-zinc-800 dark:text-zinc-300">{errorMessage}</p>
          </div>
        </div>
      )}

      {/* Windows .cda helpful guide */}
      {cdaWarningCount > 0 && (
        <div
          role="status"
          className="p-6 rounded-xl bg-[#ECECEA] dark:bg-zinc-900 border-2 border-zinc-800 dark:border-zinc-400 space-y-3"
        >
          <div className="flex items-start justify-between gap-4">
            <h2 className="text-xl font-extrabold text-zinc-950 dark:text-white">
              检测到 {cdaWarningCount} 个 Windows 光盘快捷入口文件 (.cda)
            </h2>
            <button
              type="button"
              onClick={onDismissCdaWarning}
              className="px-3.5 py-1.5 rounded-lg border-2 border-zinc-700 dark:border-zinc-400 text-sm font-bold text-zinc-950 dark:text-zinc-100 cursor-pointer whitespace-nowrap shrink-0"
            >
              知道了
            </button>
          </div>
          <p className="text-base text-zinc-800 dark:text-zinc-300 leading-relaxed">
            Windows 系统里的 .cda 只是每首歌的“门牌号”图标，里面不包含声音数据。您可以按下面步骤把声音拷出来：
          </p>
          <ol className="list-decimal list-inside space-y-2 text-base font-medium text-zinc-900 dark:text-zinc-200">
            <li>打开电脑自带的“Windows Media Player（媒体播放器）”。</li>
            <li>点顶部“翻录设置 → 格式 → 选 WAV（无损）”，再点“翻录 CD”。</li>
            <li>翻录完成后，回到本软件点深色大按钮选中“音乐”文件夹，即可自动上网配齐歌名并转存。</li>
          </ol>
        </div>
      )}

      {/* Instant Sample Disc Experience Section */}
      <div className="border-t-2 border-zinc-200 dark:border-zinc-800 pt-7 space-y-4">
        <div className="space-y-1">
          <h2 className="text-xl sm:text-2xl font-extrabold text-zinc-950 dark:text-white">
            手头暂时没有光盘？点一张示例光盘体验
          </h2>
          <p className="text-base text-zinc-600 dark:text-zinc-400">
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
              className="w-full text-left p-5 rounded-xl border-2 border-zinc-300 dark:border-zinc-700 bg-[#F4F4F2] dark:bg-zinc-900 hover:border-zinc-900 dark:hover:border-zinc-200 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 transition-colors cursor-pointer flex items-center justify-between gap-4"
            >
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-12 h-12 rounded-full bg-white dark:bg-zinc-800 border-2 border-zinc-300 dark:border-zinc-600 flex items-center justify-center shrink-0">
                  <Disc3 className="w-6 h-6 text-zinc-900 dark:text-zinc-100" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-lg sm:text-xl font-extrabold text-zinc-950 dark:text-white truncate">
                    {preset.label}
                  </p>
                  <p className="text-base text-zinc-600 dark:text-zinc-400 mt-0.5">
                    {preset.subtitle}
                  </p>
                </div>
              </div>
              <span className="px-4 py-2 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 font-bold text-base whitespace-nowrap shrink-0">
                放入这张盘
              </span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
