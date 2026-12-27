import React, {useEffect, useState} from 'react';
import {ChevronLeft, ChevronRight, Compass, Crosshair, Layers, Trophy, X} from 'lucide-react';

export const ONBOARDING_STORAGE_KEY = 'paperwar_onboarding_v1';

interface TutorialStep {
  title: string;
  subtitle: string;
  image: string;
  alt: string;
  points: string[];
  icon: React.FC<{className?: string}>;
}

const STEPS: TutorialStep[] = [
  {
    title: 'انتخاب حالت بازی و شروع',
    subtitle: 'قبل از چیدن شکل‌ها، نوع بازی را از منوی سمت راست انتخاب کن.',
    image: './onboarding/modes.jpg',
    alt: 'تصویر انتخاب حالت یک‌نفره، دو نفره و دو نفره آنلاین روی دفترچه خط‌دار',
    icon: Compass,
    points: [
      'یک‌نفره: رقابت مستقیم با کامپیوتر بدون نیاز به اینترنت',
      'دو نفره (یک دستگاه): بازی نوبتی روی یک گوشی یا تبلت',
      'دو نفره آنلاین: ساخت یا ورود به اتاق با کد ۶ حرفی و چت',
      'نوع بازی: «مرحله ۱: باز» (شکل‌ها دیده می‌شوند) یا «مرحله ۲: مخفی»',
    ],
  },
  {
    title: 'چیدن شکل‌ها روی کاغذ',
    subtitle: 'نیمهٔ پایین کاغذ زمین توست؛ نیروهایت را آنجا بچین.',
    image: './onboarding/place.jpg',
    alt: 'تصویر چیدن تانک، هواپیما، هلیکوپتر، سرباز و کامیون روی نیمه پایین کاغذ خط‌دار',
    icon: Layers,
    points: [
      'از منوی سمت راست تانک، هواپیما، هلیکوپتر، سرباز یا کامیون را بردار',
      'روی نیمهٔ «سمت تو» بزن تا شکل در همان نقطه قرار بگیرد',
      'با «تصادفی» چیدمان فوری بساز یا با «حذف آخرین» و «پاک کردن» اصلاح کن',
      'وقتی همه شکل‌ها چیده شدند، دکمهٔ «شروع بازی» فعال می‌شود',
    ],
  },
  {
    title: 'شلیک قرینه و قدرت‌های ویژه',
    subtitle: 'نقطه‌ای را روی کاغذ خودت بزن تا موشک روی خط تا به سمت حریف برود.',
    image: './onboarding/shoot.jpg',
    alt: 'تصویر نحوه شلیک قرینه از نیمه پایین به نیمه بالا و برخورد موشک به تانک حریف',
    icon: Crosshair,
    points: [
      'در نوبت تو، روی نقطهٔ دلخواه در نیمهٔ خودت ضربه بزن',
      'موشک قرینهٔ همان نقطه در سمت حریف فرود می‌آید و هدف را می‌زند',
      'موشک دوتایی، بمب خوشه‌ای و سپر بالای صفحه نمایش داده می‌شوند',
      'در بازی آنلاین دکمهٔ چت و ایموجی‌های بعد از شلیک پایین صفحه هستند',
    ],
  },
  {
    title: 'مراحل کمپین و چالش روزانه',
    subtitle: '۸ مرحلهٔ درجه‌بندی‌شده با ستاره، چالش روزانه و رتبه‌بندی آنلاین.',
    image: './onboarding/campaign.jpg',
    alt: 'تصویر مسیر ۸ مرحله‌ای کمپین از تازه‌کار تا مارشال با ستاره‌ها و تاج طلایی',
    icon: Trophy,
    points: [
      'مراحل از «تازه‌کار» تا «مارشال» سخت‌تر و هوشمندتر می‌شوند',
      'از مرحلهٔ ۴ به بعد، چیدمان حریف به‌صورت مخفی است',
      'ستاره‌ها بر اساس تلفات است: ۳ ستاره یعنی برد بدون از دست دادن شکل',
      'در «چالش روزانه» و «آمار و رتبه‌بندی» رکوردهایت را دنبال کن',
      'پس‌زمینه بیابان و اندازه شکل‌ها: از «تنظیمات ← رنگ و وضوح پس‌زمینه بیابان» می‌توانی شفافیت تصویر بیابان (از ۰٪ کاغذ ساده تا ۱۰۰٪) و همچنین اندازهٔ شکل‌ها را تغییر دهی',
    ],
  },
];

interface OnboardingModalProps {
  open: boolean;
  onFinish: () => void;
}

export const OnboardingModal: React.FC<OnboardingModalProps> = ({open, onFinish}) => {
  const [stepIndex, setStepIndex] = useState(0);
  const [failedImages, setFailedImages] = useState<Record<number, boolean>>({});

  useEffect(() => {
    if (open) setStepIndex(0);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onFinish();
      } else if (e.key === 'ArrowLeft') {
        setStepIndex((cur) => Math.min(STEPS.length - 1, cur + 1));
      } else if (e.key === 'ArrowRight') {
        setStepIndex((cur) => Math.max(0, cur - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onFinish]);

  if (!open) return null;

  const step = STEPS[stepIndex];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === STEPS.length - 1;
  const FallbackIcon = step.icon;

  return (
    <div
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1d2a44]/65 p-3 backdrop-blur-[2px]"
      onClick={onFinish}
    >
      <div
        className="flex max-h-[92vh] w-[min(94vw,460px)] flex-col overflow-hidden rounded-xl border-2 border-[var(--ink)] bg-[var(--card)] text-[var(--ink)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar: unboxed progress text + immediate skip button */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--line)] px-4 py-2.5">
          <div className="flex items-center gap-2 text-xs font-medium text-[var(--ink)]/75 tabular-nums">
            <span>آموزش شروع بازی</span>
            <span aria-hidden="true">·</span>
            <span>
              مرحله {stepIndex + 1} از {STEPS.length}
            </span>
          </div>
          <button
            type="button"
            onClick={onFinish}
            className="inline-flex min-h-[36px] shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-bold text-[var(--acc)] transition hover:bg-[var(--acc)]/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--acc)] active:scale-95"
          >
            <span>رد کردن آموزش</span>
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-3 pt-3">
          {/* Illustrated visual card */}
          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg border border-[var(--line)] bg-[#f7f8ea]">
            {failedImages[stepIndex] ? (
              <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-[#f7f8ea] p-4 text-center text-[var(--ink)]">
                <FallbackIcon className="h-12 w-12 text-[var(--acc)]" />
                <span className="text-sm font-bold">{step.title}</span>
              </div>
            ) : (
              <img
                key={step.image}
                src={step.image}
                alt={step.alt}
                referrerPolicy="no-referrer"
                onError={() =>
                  setFailedImages((prev) => ({
                    ...prev,
                    [stepIndex]: true,
                  }))
                }
                className="h-full w-full object-cover"
              />
            )}
          </div>

          {/* Step copy */}
          <div className="mt-3">
            <h2
              id="onboarding-title"
              className="text-base font-bold leading-snug text-[var(--ink)] sm:text-lg [text-wrap:balance]"
            >
              {step.title}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[var(--ink)]/80 sm:text-[13px]">
              {step.subtitle}
            </p>
            <ul className="mt-2.5 divide-y divide-[var(--line)]/60 border-t border-[var(--line)]/60 text-xs leading-relaxed text-[var(--ink)] sm:text-[13px]">
              {step.points.map((point, idx) => (
                <li key={idx} className="flex items-start gap-2 py-1.5">
                  <span className="mt-0.5 shrink-0 font-bold text-[var(--acc)] tabular-nums">
                    {idx + 1}.
                  </span>
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Bottom navigation */}
        <div className="shrink-0 border-t border-[var(--line)] bg-[var(--bg)]/60 px-4 py-3">
          {/* Interactive step bars */}
          <div className="mb-2.5 flex items-center justify-center gap-1.5" role="tablist" aria-label="مراحل آموزش">
            {STEPS.map((s, idx) => {
              const active = idx === stepIndex;
              return (
                <button
                  key={s.title}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-label={`رفتن به مرحله ${idx + 1}: ${s.title}`}
                  onClick={() => setStepIndex(idx)}
                  className={`h-2 cursor-pointer rounded-full transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] ${
                    active ? 'w-7 bg-[var(--ink)]' : 'w-2 bg-[var(--ink)]/25 hover:bg-[var(--ink)]/45'
                  }`}
                />
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={isFirst}
              onClick={() => setStepIndex((cur) => Math.max(0, cur - 1))}
              className="inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-lg border-2 border-[var(--ink)] bg-[var(--card)] px-3.5 py-2 text-xs font-bold text-[var(--ink)] transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] active:scale-95 disabled:cursor-default disabled:opacity-35 sm:text-sm"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
              <span>قبلی</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (isLast) onFinish();
                else setStepIndex((cur) => Math.min(STEPS.length - 1, cur + 1));
              }}
              className={`inline-flex min-h-[42px] flex-1 cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-lg border-2 px-4 py-2 text-xs font-bold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] active:scale-95 sm:text-sm ${
                isLast
                  ? 'border-[var(--acc)] bg-[var(--acc)] text-white'
                  : 'border-[var(--ink)] bg-[var(--ink)] text-[var(--bg)]'
              }`}
            >
              <span>{isLast ? 'شروع بازی' : 'بعدی'}</span>
              {!isLast && <ChevronLeft className="h-4 w-4" aria-hidden="true" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
