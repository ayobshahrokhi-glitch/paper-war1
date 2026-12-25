import React from 'react';
import {CAMPAIGN_LEVELS, CampaignProgress, LEVEL_NAMES} from '../game/types';

interface CampaignModalProps {
  open: boolean;
  progress: CampaignProgress;
  onSelectLevel: (index: number) => void;
  onClose: () => void;
}

export const CampaignModal: React.FC<CampaignModalProps> = ({
  open,
  progress,
  onSelectLevel,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3"
      onClick={onClose}
    >
      <div
        className="max-h-[86vh] w-[min(92vw,460px)] overflow-auto rounded-xl border-2 border-[var(--ink)] bg-[var(--card)] p-3.5 text-[var(--ink)] shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="mb-1.5 text-base font-bold">🏆 مراحل کمپین</h3>
        <div className="my-2 grid grid-cols-4 gap-2">
          {CAMPAIGN_LEVELS.map((c, i) => {
            const unlocked = i <= progress.u;
            const stars = progress.s[i] || 0;
            return (
              <button
                key={i}
                type="button"
                disabled={!unlocked}
                onClick={() => {
                  onSelectLevel(i);
                  onClose();
                }}
                className={`flex flex-col items-center gap-0.5 rounded-[10px] border-2 border-[var(--ink)] bg-[var(--bg)] px-1 py-2 text-center text-[11px] ${
                  unlocked ? 'cursor-pointer active:scale-95' : 'cursor-default opacity-35'
                }`}
              >
                <b className="text-xl leading-6">{i + 1}</b>
                <span>{unlocked ? (stars > 0 ? '⭐'.repeat(stars) : '☆') : '🔒'}</span>
                <span className="font-bold">{LEVEL_NAMES[i]}</span>
                <span className="opacity-80">
                  {c.st === 2 ? 'مخفی' : 'باز'} · {c.n} شکل
                </span>
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-[13px] leading-5 opacity-90">
          هر مرحله سخت‌تر است: حریف باهوش‌تر و شکل‌ها بیشتر می‌شوند و از مرحلهٔ ۴ چیدمان مخفی است.
          ستاره بر اساس تعداد شکل‌هایی که از دست می‌دهی داده می‌شود (۳ ستاره = بدون هیچ تلفاتی).
        </p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg border-2 border-[var(--ink)] bg-[var(--ink)] px-3 py-1.5 text-sm font-bold text-[var(--bg)]"
          >
            بستن
          </button>
        </div>
      </div>
    </div>
  );
};
