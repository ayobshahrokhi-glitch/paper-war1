import React, {useState} from 'react';
import {Check, Copy, Download, FileArchive, Smartphone} from 'lucide-react';
import {downloadAndroidApkKitZip} from '../lib/apkKitBuilder';

interface ApkBuilderModalProps {
  open: boolean;
  onClose: () => void;
}

export const ApkBuilderModal: React.FC<ApkBuilderModalProps> = ({open, onClose}) => {
  const [downloading, setDownloading] = useState(false);
  const [doneZip, setDoneZip] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [copiedUrl, setCopiedUrl] = useState(false);

  if (!open) return null;

  const appUrl = typeof window !== 'undefined' ? window.location.origin : '';
  const isPrivateDevPreview =
    typeof window !== 'undefined' && window.location.hostname.startsWith('ais-dev-');

  const handleDownloadKit = async () => {
    setErrorMsg('');
    setDownloading(true);
    setDoneZip(false);
    try {
      await downloadAndroidApkKitZip();
      setDoneZip(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'خطا در آماده‌سازی فایل ZIP');
    } finally {
      setDownloading(false);
    }
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(appUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      setErrorMsg('کپی خودکار انجام نشد؛ آدرس را دستی کپی کنید.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3"
      onClick={onClose}
    >
      <div
        className="max-h-[88vh] w-[min(94vw,470px)] overflow-auto rounded-xl border-2 border-[var(--ink)] bg-[var(--card)] p-4 text-[var(--ink)] shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center gap-3 border-b border-[var(--line)] pb-3">
          <img
            src="/icons/icon-512.png?v=camo"
            alt="آیکون تانک چریکی جنگ کاغذی"
            className="h-16 w-16 shrink-0 rounded-2xl border-2 border-[var(--ink)] object-cover shadow-sm"
          />
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-bold">نصب موبایل و ساخت فایل APK</h3>
            <p className="mt-0.5 text-xs leading-5 opacity-80">
              آیکن جدید تانک چریکی روی کاغذ خط‌دار برای گوشی، کافه‌بازار و بستهٔ ZIP آماده است.
            </p>
            <a
              href="/icons/icon-512.png?v=camo"
              download="cafebazaar-icon-512.png"
              className="mt-1.5 inline-flex items-center gap-1 rounded-md border border-[var(--ink)] bg-[var(--bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--ink)] hover:opacity-85"
            >
              <Download className="h-3 w-3" />
              دانلود آیکن ۵۱۲×۵۱۲ بازار
            </a>
          </div>
        </div>

        <p className="mb-3 rounded-lg border border-[var(--line)] bg-[var(--bg)] p-2.5 text-xs leading-5">
          ساخت مستقیم فایل باینری <strong>.apk</strong> داخل مرورگر ممکن نیست (نیاز به Android SDK و
          Java دارد)، اما بستهٔ کامل و آمادهٔ ساخت APK برایتان آماده شده است:
        </p>

        <div className="space-y-3 text-sm">
          <div className="rounded-lg border-2 border-[var(--ink)] bg-[var(--bg)] p-3">
            <div className="mb-1 flex items-center gap-1.5 font-bold">
              <FileArchive className="h-4 w-4 text-[var(--acc)]" />
              ۱. دانلود بستهٔ آماده ساخت APK (پیشنهادی)
            </div>
            <p className="mb-2.5 text-xs leading-5 opacity-85">
              شامل بازی آفلاین با آیکون‌های واقعی، تنظیمات Capacitor، اسکریپت ساخت محلی و فایل{' '}
              <span dir="ltr" className="font-mono font-bold">
                .github/workflows/build-apk.yml
              </span>{' '}
              برای تولید خودکار <strong>app-release.apk</strong> و <strong>app-release.aab</strong> امضاشده در GitHub Actions (بدون نصب Android Studio).
            </p>
            <button
              type="button"
              disabled={downloading}
              onClick={() => void handleDownloadKit()}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border-2 border-[var(--ink)] bg-[var(--ink)] px-3 py-2 text-xs font-bold text-[var(--bg)] transition active:scale-[0.98] disabled:opacity-50 sm:text-sm"
            >
              {doneZip ? <Check className="h-4 w-4" /> : <Download className="h-4 w-4" />}
              {downloading
                ? 'در حال آماده‌سازی فایل ZIP…'
                : doneZip
                  ? 'دانلود شد (paper-war-android-apk-kit.zip)'
                  : 'دانلود بسته ساخت APK (.zip)'}
            </button>
          </div>

          <div className="rounded-lg border border-[var(--line)] p-3">
            <div className="mb-1 flex items-center gap-1.5 font-bold">
              <Smartphone className="h-4 w-4 text-[var(--ink)]" />
              ۲. تبدیل سریع آنلاین با PWABuilder
            </div>
            {isPrivateDevPreview ? (
              <p className="text-xs leading-5 text-[var(--acc)]">
                آدرس فعلی (<span dir="ltr" className="font-mono">ais-dev-...</span>) پیش‌نمایش خصوصی
                و پشت ورود به حساب است و سایت{' '}
                <span dir="ltr" className="font-mono font-bold">
                  pwabuilder.com
                </span>{' '}
                به آن دسترسی ندارد. ابتدا برنامه را <strong>Publish</strong> کنید (یا پوشهٔ{' '}
                <span dir="ltr" className="font-mono font-bold">
                  www
                </span>{' '}
                داخل فایل ZIP را روی Netlify Drop / GitHub Pages آپلود کنید) و آدرس عمومی را به
                PWABuilder بدهید.
              </p>
            ) : (
              <>
                <p className="mb-2 text-xs leading-5 opacity-85">
                  آدرس زیر را کپی کنید و در سایت{' '}
                  <span dir="ltr" className="font-mono font-bold">
                    pwabuilder.com
                  </span>{' '}
                  وارد کنید تا خروجی Android / APK آماده نصب بگیرید:
                </p>
                <div className="flex items-center gap-1.5">
                  <code
                    dir="ltr"
                    className="min-w-0 flex-1 truncate rounded-md border border-[var(--line)] bg-[var(--bg)] px-2 py-1.5 text-[11px]"
                  >
                    {appUrl}
                  </code>
                  <button
                    type="button"
                    onClick={() => void handleCopyUrl()}
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border-2 border-[var(--ink)] bg-[var(--card)] px-2.5 py-1 text-xs font-bold text-[var(--ink)]"
                  >
                    {copiedUrl ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedUrl ? 'کپی شد' : 'کپی'}
                  </button>
                </div>
              </>
            )}
          </div>

          <div className="rounded-lg border border-[var(--line)] p-3 text-xs leading-5 opacity-90">
            <strong>۳. نصب مستقیم بدون APK (آفلاین و تمام‌صفحه):</strong> در Chrome اندروید روی
            «نصب برنامه» یا منوی سه‌نقطه ← Add to Home screen بزنید. در Safari آیفون از Share ← Add
            to Home Screen استفاده کنید.
          </div>
        </div>

        {errorMsg && (
          <p className="mt-2.5 rounded-md border border-[var(--acc)]/40 bg-[var(--acc)]/10 px-2.5 py-1.5 text-xs font-bold text-[var(--acc)]">
            {errorMsg}
          </p>
        )}

        <div className="mt-3.5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg border-2 border-[var(--ink)] bg-[var(--card)] px-4 py-1.5 text-sm font-bold text-[var(--ink)]"
          >
            بستن
          </button>
        </div>
      </div>
    </div>
  );
};
