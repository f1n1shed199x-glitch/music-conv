import { useState } from 'react';
import { ChevronDown, ChevronUp, Disc3, Trash2, Volume2 } from 'lucide-react';
import type { ArchivedAlbumRecord } from '../types/music';
import { ASSETS, SENIOR_FAQ_LIST } from '../data/guideContent';
import { formatFileSize, getFormatLabel } from '../utils/losslessAudio';

interface LibraryViewProps {
  records: ArchivedAlbumRecord[];
  onDeleteRecord: (id: string) => void;
  onGoToRipper: () => void;
  onGoToSearch: () => void;
}

export function LibraryView({
  records,
  onDeleteRecord,
  onGoToRipper,
  onGoToSearch,
}: LibraryViewProps) {
  return (
    <section className="max-w-[1100px] mx-auto bg-white dark:bg-[#141417] border-2 border-zinc-300 dark:border-zinc-700 rounded-2xl p-6 sm:p-10 space-y-7">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b-2 border-zinc-200 dark:border-zinc-800 pb-5">
        <div>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-zinc-950 dark:text-white">
            已存曲库记录
          </h1>
          <p className="text-lg text-zinc-600 dark:text-zinc-400 mt-1">
            记录您已经转存或网上下载保存过的光盘与单曲清单，方便随时核对。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onGoToSearch}
            className="min-h-[52px] px-5 py-2.5 rounded-xl border-2 border-zinc-400 dark:border-zinc-600 text-zinc-900 dark:text-white font-bold text-lg whitespace-nowrap shrink-0 cursor-pointer hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            去网上搜歌
          </button>
          <button
            type="button"
            onClick={onGoToRipper}
            className="min-h-[52px] px-6 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-950 font-extrabold text-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            去转存新光盘
          </button>
        </div>
      </div>

      {records.length === 0 ? (
        <div className="py-12 px-6 text-center space-y-5 bg-[#F4F4F2] dark:bg-zinc-900 rounded-2xl border-2 border-dashed border-zinc-300 dark:border-zinc-700">
          <div className="w-20 h-20 rounded-full bg-zinc-200 dark:bg-zinc-800 mx-auto flex items-center justify-center">
            <Disc3 className="w-10 h-10 text-zinc-800 dark:text-zinc-200" aria-hidden="true" />
          </div>
          <div className="space-y-2 max-w-lg mx-auto">
            <h2 className="text-2xl font-extrabold text-zinc-950 dark:text-white">
              还没有已保存的音乐记录
            </h2>
            <p className="text-lg text-zinc-600 dark:text-zinc-400 leading-relaxed">
              当您完成光盘转存或网上搜歌转换后，专辑和曲目清单会自动记在这里，方便日后查阅。
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onGoToRipper}
              className="min-h-[56px] px-7 py-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-950 font-extrabold text-lg cursor-pointer"
            >
              转存光盘
            </button>
            <button
              type="button"
              onClick={onGoToSearch}
              className="min-h-[56px] px-7 py-3 rounded-xl border-2 border-zinc-400 dark:border-zinc-600 text-zinc-900 dark:text-white font-extrabold text-lg cursor-pointer hover:bg-zinc-200 dark:hover:bg-zinc-800"
            >
              网上搜歌下载
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {records.map((rec) => (
            <article
              key={rec.id}
              className="p-5 sm:p-6 rounded-2xl border-2 border-zinc-300 dark:border-zinc-700 bg-[#F4F4F2] dark:bg-zinc-900 flex flex-col sm:flex-row gap-5 items-start"
            >
              <img
                src={rec.coverUrl || ASSETS.archivalCdHero}
                alt={`${rec.albumTitle} 封面`}
                referrerPolicy="no-referrer"
                className="w-24 h-24 rounded-xl object-cover border border-zinc-300 dark:border-zinc-700 shrink-0 grayscale-[20%]"
              />
              <div className="flex-1 min-w-0 space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-2xl font-extrabold text-zinc-950 dark:text-white">
                      {rec.albumTitle}
                    </h2>
                    <p className="text-base font-semibold text-zinc-700 dark:text-zinc-300 mt-0.5">
                      {rec.artist}
                      {rec.year ? ` · ${rec.year}年` : ''} · {getFormatLabel(rec.format)} · 共{' '}
                      <span className="tabular-nums">{rec.trackCount}</span> 首 ·{' '}
                      <span className="font-mono-nums">{formatFileSize(rec.totalSizeBytes)}</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteRecord(rec.id)}
                    aria-label={`删除 ${rec.albumTitle} 的记录`}
                    className="px-3.5 py-2 rounded-lg border-2 border-zinc-300 dark:border-zinc-600 text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 hover:border-zinc-900 dark:hover:text-white dark:hover:border-zinc-200 font-bold text-base inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>删除记录</span>
                  </button>
                </div>

                <p className="text-base text-zinc-700 dark:text-zinc-300 leading-relaxed">
                  包含曲目：{rec.trackTitles.join('、')}
                </p>
                <p className="text-sm text-zinc-500 dark:text-zinc-400 tabular-nums">
                  保存时间：{rec.archivedAt}
                </p>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

interface FaqViewProps {
  onSpeakText: (text: string) => void;
}

export function FaqView({ onSpeakText }: FaqViewProps) {
  const [openId, setOpenId] = useState<string | null>(SENIOR_FAQ_LIST[0].id);

  return (
    <section className="max-w-[1100px] mx-auto bg-white dark:bg-[#141417] border-2 border-zinc-300 dark:border-zinc-700 rounded-2xl p-6 sm:p-10 space-y-7">
      <div className="border-b-2 border-zinc-200 dark:border-zinc-800 pb-5 space-y-2">
        <h1 className="text-3xl sm:text-4xl font-extrabold text-zinc-950 dark:text-white">
          常见问题解答
        </h1>
        <p className="text-lg text-zinc-600 dark:text-zinc-400">
          用通俗大白话为您答疑解惑，点开任意一条还能点击语音朗读收听。
        </p>
      </div>

      <div className="space-y-4">
        {SENIOR_FAQ_LIST.map((item) => {
          const isOpen = openId === item.id;
          return (
            <div
              key={item.id}
              className="rounded-2xl border-2 border-zinc-300 dark:border-zinc-700 overflow-hidden bg-[#F4F4F2] dark:bg-zinc-900"
            >
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpenId(isOpen ? null : item.id)}
                className="w-full p-5 sm:p-6 text-left flex items-center justify-between gap-4 cursor-pointer hover:bg-zinc-200/70 dark:hover:bg-zinc-800 transition-colors"
              >
                <span className="text-xl font-extrabold text-zinc-950 dark:text-white leading-snug">
                  {item.question}
                </span>
                {isOpen ? (
                  <ChevronUp className="w-7 h-7 text-zinc-900 dark:text-zinc-100 shrink-0" />
                ) : (
                  <ChevronDown className="w-7 h-7 text-zinc-500 dark:text-zinc-400 shrink-0" />
                )}
              </button>

              {isOpen && (
                <div className="px-5 sm:px-6 pb-6 pt-3 space-y-4 border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417]">
                  <p className="text-lg sm:text-xl text-zinc-800 dark:text-zinc-200 leading-relaxed">
                    {item.answer}
                  </p>
                  <button
                    type="button"
                    onClick={() => onSpeakText(`${item.question}。${item.answer}`)}
                    className="min-h-[48px] px-5 py-2.5 rounded-xl border-2 border-zinc-900 dark:border-zinc-300 text-zinc-950 dark:text-zinc-100 font-bold text-base inline-flex items-center gap-2 cursor-pointer hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  >
                    <Volume2 className="w-5 h-5 shrink-0" aria-hidden="true" />
                    <span>语音朗读这段解答</span>
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
