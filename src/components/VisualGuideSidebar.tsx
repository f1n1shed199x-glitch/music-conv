import { useState } from 'react';
import { Disc3, Volume2 } from 'lucide-react';
import type { WorkflowStep } from '../types/music';
import { STEP_GUIDES } from '../data/guideContent';

interface VisualGuideSidebarProps {
  currentStep: WorkflowStep;
  onSpeakStep: (text: string) => void;
}

export function VisualGuideSidebar({
  currentStep,
  onSpeakStep,
}: VisualGuideSidebarProps) {
  const guide = STEP_GUIDES[currentStep];
  const [imgFailed, setImgFailed] = useState<Record<number, boolean>>({});

  return (
    <aside
      aria-label="当前步骤画面提示"
      className="bg-white dark:bg-[#141417] border-2 border-zinc-300 dark:border-zinc-700 rounded-2xl p-6 flex flex-col gap-5"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-extrabold text-zinc-950 dark:text-white leading-snug">
          当前操作图示
        </h2>
        <span className="text-base font-bold text-zinc-600 dark:text-zinc-400 whitespace-nowrap shrink-0 tabular-nums">
          第 {currentStep} / 3 步
        </span>
      </div>

      {/* Illustrated photograph softly desaturated for refined grayscale cohesion */}
      <div className="w-full aspect-[4/3] rounded-xl overflow-hidden bg-zinc-100 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700">
        {!imgFailed[currentStep] ? (
          <img
            src={guide.image}
            alt={guide.imageAlt}
            referrerPolicy="no-referrer"
            onError={() =>
              setImgFailed((prev) => ({ ...prev, [currentStep]: true }))
            }
            className="w-full h-full object-cover grayscale-[35%] contrast-[1.04]"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-zinc-100 dark:bg-zinc-900">
            <Disc3 className="w-12 h-12 text-zinc-700 dark:text-zinc-300 mb-3" />
            <p className="text-lg font-bold text-zinc-900 dark:text-white">
              {guide.title}
            </p>
          </div>
        )}
      </div>

      <div className="space-y-2.5">
        <h3 className="text-lg font-extrabold text-zinc-950 dark:text-white">
          {guide.title}
        </h3>
        <p className="text-base font-medium text-zinc-700 dark:text-zinc-300 leading-relaxed">
          {guide.summary}
        </p>
      </div>

      <ol className="space-y-3 border-t border-zinc-200 dark:border-zinc-800 pt-4">
        {guide.checklist.map((item, idx) => (
          <li
            key={idx}
            className="flex items-start gap-3 text-base text-zinc-800 dark:text-zinc-200"
          >
            <span className="w-7 h-7 rounded-full bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 font-bold text-sm flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
              {idx + 1}
            </span>
            <span className="leading-relaxed">{item}</span>
          </li>
        ))}
      </ol>

      <div className="pt-1">
        <button
          type="button"
          onClick={() => onSpeakStep(guide.voiceScript)}
          className="w-full min-h-[54px] px-5 py-3 rounded-xl border-2 border-zinc-900 dark:border-zinc-300 bg-[#F4F4F2] dark:bg-zinc-900 text-zinc-950 dark:text-zinc-100 font-bold text-base inline-flex items-center justify-center gap-2.5 cursor-pointer hover:bg-zinc-200 dark:hover:bg-zinc-800 transition-colors"
        >
          <Volume2 className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span>语音读给我听</span>
        </button>
      </div>
    </aside>
  );
}
