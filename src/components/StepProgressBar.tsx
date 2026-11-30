import { Check } from 'lucide-react';
import type { WorkflowStep } from '../types/music';

interface StepProgressBarProps {
  currentStep: WorkflowStep;
  hasTracks: boolean;
  onJumpToStep: (step: WorkflowStep) => void;
}

const STEPS: Array<{ step: WorkflowStep; title: string; shortDesc: string }> = [
  { step: 1, title: '第 1 步：读取光盘', shortDesc: '选择光盘或音频文件' },
  { step: 2, title: '第 2 步：自动认歌名', shortDesc: '联网匹配专辑与曲目' },
  { step: 3, title: '第 3 步：转存文件', shortDesc: '保存 FLAC / WAV / MP3' },
];

export function StepProgressBar({
  currentStep,
  hasTracks,
  onJumpToStep,
}: StepProgressBarProps) {
  return (
    <nav
      aria-label="转存进度步骤"
      className="grid grid-cols-1 sm:grid-cols-3 gap-3.5"
    >
      {STEPS.map((item) => {
        const isCurrent = currentStep === item.step;
        const isCompleted = currentStep > item.step;
        const canClick = item.step === 1 || (hasTracks && item.step <= 3);

        return (
          <button
            key={item.step}
            type="button"
            disabled={!canClick}
            onClick={() => canClick && onJumpToStep(item.step)}
            aria-current={isCurrent ? 'step' : undefined}
            className={`p-4 sm:p-5 rounded-2xl border-2 text-left flex items-center gap-4 transition-colors ${
              canClick ? 'cursor-pointer' : 'cursor-not-allowed opacity-55'
            } ${
              isCurrent
                ? 'bg-zinc-900 border-zinc-950 text-white dark:bg-zinc-100 dark:border-white dark:text-zinc-950'
                : isCompleted
                ? 'bg-[#ECECEA] border-zinc-500 text-zinc-950 dark:bg-zinc-900 dark:border-zinc-500 dark:text-zinc-100 hover:bg-zinc-200 dark:hover:bg-zinc-800'
                : 'bg-white border-zinc-300 text-zinc-800 dark:bg-[#141417] dark:border-zinc-700 dark:text-zinc-300'
            }`}
          >
            <span
              className={`w-11 h-11 rounded-full font-extrabold text-xl flex items-center justify-center shrink-0 tabular-nums border-2 ${
                isCurrent
                  ? 'bg-white text-zinc-950 border-white dark:bg-zinc-950 dark:text-white dark:border-zinc-950'
                  : isCompleted
                  ? 'bg-zinc-800 text-white border-zinc-800 dark:bg-zinc-200 dark:text-zinc-950 dark:border-zinc-200'
                  : 'bg-zinc-100 text-zinc-700 border-zinc-300 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-600'
              }`}
            >
              {isCompleted ? (
                <Check className="w-6 h-6 stroke-[3]" aria-hidden="true" />
              ) : (
                item.step
              )}
            </span>

            <div className="min-w-0">
              <p className="text-lg sm:text-xl font-extrabold leading-tight truncate">
                {item.title}
              </p>
              <p
                className={`text-sm sm:text-base font-medium mt-0.5 truncate ${
                  isCurrent
                    ? 'text-zinc-200 dark:text-zinc-700'
                    : isCompleted
                    ? 'text-zinc-700 dark:text-zinc-300'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                {isCompleted ? '已完成（点此可返回修改）' : item.shortDesc}
              </p>
            </div>
          </button>
        );
      })}
    </nav>
  );
}
