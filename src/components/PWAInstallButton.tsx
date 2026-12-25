import React, {useState} from 'react';
import {Download, Share, Smartphone} from 'lucide-react';
import {usePWAInstall} from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border-2 border-[var(--ink)] bg-[var(--ink)] px-2.5 py-1 text-xs font-bold text-[var(--bg)] transition active:scale-95 sm:text-sm"
      >
        <Download className="h-3.5 w-3.5" />
        نصب برنامه
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border-2 border-[var(--ink)] bg-[var(--card)] px-2.5 py-1 text-xs font-bold text-[var(--ink)] transition active:scale-95 sm:text-sm"
        >
          <Smartphone className="h-3.5 w-3.5" />
          نصب روی آیفون
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
            <div className="w-full max-w-sm rounded-xl border-2 border-[var(--ink)] bg-[var(--card)] p-4 text-[var(--ink)] shadow-xl">
              <h3 className="mb-2 flex items-center gap-2 text-base font-bold">
                <Share className="h-4 w-4 text-[var(--acc)]" />
                نصب روی آیفون / آیپد
              </h3>
              <ol className="space-y-1.5 pr-5 text-sm leading-6 list-decimal">
                <li>دکمهٔ <strong>Share</strong> (اشتراک‌گذاری) را در نوار Safari بزنید.</li>
                <li>به پایین اسکرول کنید و <strong>Add to Home Screen</strong> را انتخاب کنید.</li>
                <li>دکمهٔ <strong>Add</strong> را بزنید تا آیکون بازی تمام‌صفحه روی گوشی بیاید.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full cursor-pointer rounded-lg border-2 border-[var(--ink)] bg-[var(--ink)] py-2 text-sm font-bold text-[var(--bg)]"
              >
                بستن
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
