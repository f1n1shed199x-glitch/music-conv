import { Volume2, VolumeX } from 'lucide-react';
import type { ActiveTab } from '../types/music';

interface TopBarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  isSpeaking: boolean;
  onToggleSpeak: () => void;
  libraryCount: number;
}

const NAV_ITEMS: Array<{ id: ActiveTab; label: string }> = [
  { id: 'ripper', label: '光盘转存' },
  { id: 'search', label: '搜歌下载' },
  { id: 'library', label: '已存曲库' },
  { id: 'faq', label: '常见问题' },
];

export function TopBar({
  activeTab,
  onSelectTab,
  isSpeaking,
  onToggleSpeak,
  libraryCount,
}: TopBarProps) {
  return (
    <header className="w-full bg-white dark:bg-[#111113] border-b-2 border-zinc-300 dark:border-zinc-800">
      <div className="max-w-[1320px] mx-auto px-5 sm:px-8 h-20 flex items-center justify-between gap-8">
        {/* Zone 1: Single text wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('ripper')}
          className="text-2xl font-extrabold tracking-tight text-zinc-950 dark:text-white whitespace-nowrap shrink-0 cursor-pointer hover:text-zinc-600 dark:hover:text-zinc-300 transition-colors"
        >
          乐碟珍藏
        </button>

        {/* Zone 2: Clean single-line text navigation links */}
        <nav
          aria-label="主导航"
          className="flex items-center gap-5 sm:gap-9 overflow-x-auto"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative py-2 text-lg font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  isActive
                    ? 'text-zinc-950 dark:text-white'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                }`}
              >
                {item.label}
                {item.id === 'library' && libraryCount > 0 ? ` (${libraryCount})` : ''}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 right-0 bottom-0 h-[3px] bg-zinc-950 dark:bg-zinc-100"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action button */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={onToggleSpeak}
            aria-pressed={isSpeaking}
            className={`inline-flex items-center gap-2.5 px-5 py-3 rounded-xl text-base font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors border-2 ${
              isSpeaking
                ? 'bg-zinc-200 text-zinc-950 border-zinc-900 hover:bg-zinc-300 dark:bg-zinc-800 dark:text-white dark:border-zinc-200'
                : 'bg-zinc-900 text-white border-zinc-950 hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100 dark:hover:bg-white'
            }`}
          >
            {isSpeaking ? (
              <>
                <VolumeX className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span>停止朗读</span>
              </>
            ) : (
              <>
                <Volume2 className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span>语音朗读本页</span>
              </>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
