import React from 'react';
import {ShieldCheck, X} from 'lucide-react';

interface PrivacyPolicyModalProps {
  open: boolean;
  onClose: () => void;
}

export function PrivacyPolicyModal({open, onClose}: PrivacyPolicyModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3"
      onClick={onClose}
    >
      <div
        className="flex max-h-[86vh] w-[min(94vw,480px)] flex-col overflow-hidden rounded-xl border-2 border-[var(--ink)] bg-[var(--card)] text-[var(--ink)] shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--line)] px-3.5 py-2.5">
          <h3 className="flex items-center gap-1.5 text-base font-bold">
            <ShieldCheck className="h-4 w-4 text-[#1f4fa8]" />
            سیاست حریم خصوصی
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن"
            className="cursor-pointer rounded-md p-1 opacity-70 hover:bg-[var(--bg)] hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-3.5 text-xs leading-relaxed sm:text-sm">
          <p>
            بازی <b>جنگ کاغذی</b> برای اجرای حالت‌های یک‌نفره و دو نفره روی یک دستگاه هیچ نیازی به
            ثبت‌نام، ایمیل یا شماره تلفن ندارد.
          </p>

          <div>
            <h4 className="mb-1 font-bold text-[var(--acc)]">اطلاعات ذخیره‌شده</h4>
            <ul className="list-disc space-y-1 pr-4">
              <li>یک شناسهٔ تصادفی ناشناس روی دستگاه برای اتاق‌های آنلاین و رتبه‌بندی.</li>
              <li>نام نمایشی انتخابی شما، تعداد برد و باخت و بالاترین امتیاز.</li>
              <li>پیام‌های متنی، ایموجی‌ها و صوت‌های کوتاه فقط داخل اتاق آنلاین کددار.</li>
            </ul>
          </div>

          <div>
            <h4 className="mb-1 font-bold text-[var(--acc)]">دلیل استفاده از مجوزها</h4>
            <ul className="list-disc space-y-1 pr-4">
              <li>
                <b>اینترنت:</b> برای بازی آنلاین دو نفره، چت و جدول رتبه‌بندی.
              </li>
              <li>
                <b>میکروفون:</b> فقط هنگام فشردن دکمهٔ ضبط پیام صوتی (حداکثر ۱۲ ثانیه) در اتاق
                آنلاین؛ هیچ صدایی در پس‌زمینه ضبط نمی‌شود.
              </li>
            </ul>
          </div>

          <p>
            هیچ شماره تلفن، ایمیل، موقعیت مکانی، مخاطب یا فایل شخصی جمع‌آوری نمی‌شود و تبلیغ
            ردیابی‌کننده در بازی وجود ندارد. با پاک کردن حافظهٔ برنامه (Clear Data) تمام اطلاعات محلی
            حذف می‌شوند.
          </p>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[var(--line)] p-2.5">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg border-2 border-[var(--ink)] bg-[var(--ink)] px-3.5 py-1.5 text-xs font-bold text-[var(--bg)] sm:text-sm"
          >
            متوجه شدم
          </button>
        </div>
      </div>
    </div>
  );
}
