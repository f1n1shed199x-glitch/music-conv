import { Type } from 'lucide-react';
import type { FontScaleMode } from '../types/music';

interface AccessibilityBarProps {
  fontScale: FontScaleMode;
  onChangeFontScale: (mode: FontScaleMode) => void;
}

const FONT_OPTIONS: Array<{ id: FontScaleMode; label: string }> = [
  { id: 'large', label: '标准大字' },
  { id: 'xlarge', label: '特大字号' },
  { id: 'xxlarge', label: '超大字号' },
];

export function AccessibilityBar({
  fontScale,
  onChangeFontScale,
}: AccessibilityBarProps) {
  return (
    <div className="w-full bg-[#ECECEA] border-b border-zinc-300">
      <div className="max-w-[1320px] mx-auto px-5 sm:px-8 py-3.5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-base font-bold text-zinc-900 whitespace-nowrap shrink-0">
            <Type className="w-5 h-5" aria-hidden="true" />
            字体大小：
          </span>
          <div
            role="group"
            aria-label="字体大小调节"
            className="inline-flex items-center p-1 rounded-xl bg-white border-2 border-zinc-300"
          >
            {FONT_OPTIONS.map((opt) => {
              const active = fontScale === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeFontScale(opt.id)}
                  aria-pressed={active}
                  className={`px-3.5 py-1.5 rounded-lg text-base font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    active
                      ? 'bg-zinc-900 text-white'
                      : 'text-zinc-700 hover:bg-zinc-100'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <p className="text-base font-medium text-zinc-600 whitespace-nowrap">
          光盘无损转存 · 全网搜歌转 FLAC / WAV / MP3
        </p>
      </div>
    </div>
  );
}
