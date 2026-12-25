import React, {useState} from 'react';
import {Check, Copy, Users, Wifi} from 'lucide-react';
import {
  createOnlineRoom,
  joinOnlineRoom,
  normalizeRoomCode,
  OnlineRole,
  OnlineRoomDoc,
} from '../lib/onlineRooms';

interface OnlineRoomModalProps {
  open: boolean;
  defaultStage: number;
  defaultN: number;
  defaultMax: number;
  onEnterRoom: (roomId: string, role: OnlineRole, initialRoom?: OnlineRoomDoc) => void;
  onClose: () => void;
}

export const OnlineRoomModal: React.FC<OnlineRoomModalProps> = ({
  open,
  defaultStage,
  defaultN,
  defaultMax,
  onEnterRoom,
  onClose,
}) => {
  const [tab, setTab] = useState<'create' | 'join'>('create');
  const [stage, setStage] = useState<1 | 2>(defaultStage === 2 ? 2 : 1);
  const [codeInput, setCodeInput] = useState('');
  const [createdCode, setCreatedCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (!open) return null;

  const formatOnlineError = (err: unknown, fallback: string): string => {
    const msg = err instanceof Error ? err.message : String(err);
    const lower = msg.toLowerCase();
    if (lower.includes('client is offline') || lower.includes('unavailable') || lower.includes('network')) {
      return 'ارتباط با سرور بازی آنلاین برقرار نشد. اگر VPN روشن است سرور را عوض کنید یا اپ را کامل ببندید و دوباره باز کنید.';
    }
    if (lower.includes('permission') || lower.includes('permission_denied')) {
      return 'دسترسی به سرور بازی آنلاین مسدود است (قوانین Firestore باید منتشر شوند).';
    }
    if (lower.includes('quota') || lower.includes('resource-exhausted')) {
      return 'سهمیه روزانه دیتابیس آنلاین موقتاً پر شده است. لطفاً کمی بعد دوباره امتحان کنید.';
    }
    if (msg.trim().startsWith('{')) {
      return fallback;
    }
    return msg || fallback;
  };

  const handleCreate = async () => {
    setErrorMsg('');
    setLoading(true);
    try {
      const {roomId} = await createOnlineRoom(stage, defaultN, defaultMax);
      setCreatedCode(roomId);
      onEnterRoom(roomId, 'p1');
    } catch (err) {
      setErrorMsg(formatOnlineError(err, 'خطا در ساخت اتاق آنلاین. اتصال اینترنت یا VPN را بررسی کنید.'));
    } finally {
      setLoading(false);
    }
  };

  const handleJoin = async () => {
    setErrorMsg('');
    const normalized = normalizeRoomCode(codeInput);
    if (normalized.length < 4) {
      setErrorMsg('کد اتاق باید حداقل ۴ حرف یا عدد باشد.');
      return;
    }
    setLoading(true);
    try {
      const {roomId, role, room} = await joinOnlineRoom(normalized);
      onEnterRoom(roomId, role, room);
      onClose();
    } catch (err) {
      setErrorMsg(formatOnlineError(err, 'خطا در ورود به اتاق آنلاین. اتصال اینترنت یا VPN را بررسی کنید.'));
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!createdCode) return;
    try {
      await navigator.clipboard.writeText(createdCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3"
      onClick={onClose}
    >
      <div
        className="w-[min(92vw,400px)] rounded-xl border-2 border-[var(--ink)] bg-[var(--card)] p-4 text-[var(--ink)] shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="mb-3 flex items-center gap-2 text-base font-bold">
          <Wifi className="h-4 w-4 text-[var(--acc)]" />
          دو نفره آنلاین
        </h3>

        <div className="mb-3 grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => {
              setTab('create');
              setErrorMsg('');
            }}
            className={`cursor-pointer rounded-lg border-2 border-[var(--ink)] py-1.5 text-sm font-bold ${
              tab === 'create'
                ? 'bg-[var(--ink)] text-[var(--bg)]'
                : 'bg-[var(--card)] text-[var(--ink)]'
            }`}
          >
            ساخت اتاق
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('join');
              setErrorMsg('');
            }}
            className={`cursor-pointer rounded-lg border-2 border-[var(--ink)] py-1.5 text-sm font-bold ${
              tab === 'join'
                ? 'bg-[var(--ink)] text-[var(--bg)]'
                : 'bg-[var(--card)] text-[var(--ink)]'
            }`}
          >
            ورود با کد
          </button>
        </div>

        {tab === 'create' ? (
          <div className="space-y-3">
            {!createdCode ? (
              <>
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span>نوع بازی:</span>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setStage(1)}
                      className={`cursor-pointer rounded-md border-2 border-[var(--ink)] px-2.5 py-1 text-xs font-bold ${
                        stage === 1 ? 'bg-[var(--ink)] text-[var(--bg)]' : 'bg-[var(--card)]'
                      }`}
                    >
                      باز
                    </button>
                    <button
                      type="button"
                      onClick={() => setStage(2)}
                      className={`cursor-pointer rounded-md border-2 border-[var(--ink)] px-2.5 py-1 text-xs font-bold ${
                        stage === 2 ? 'bg-[var(--ink)] text-[var(--bg)]' : 'bg-[var(--card)]'
                      }`}
                    >
                      مخفی
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void handleCreate()}
                  className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border-2 border-[var(--ink)] bg-[var(--ink)] py-2 text-sm font-bold text-[var(--bg)] disabled:opacity-50"
                >
                  <Users className="h-4 w-4" />
                  {loading ? 'در حال ساخت اتاق…' : 'ساخت اتاق و دریافت کد'}
                </button>
              </>
            ) : (
              <div className="rounded-lg border-2 border-[var(--ink)] bg-[var(--bg)] p-3 text-center">
                <div className="mb-1 text-xs opacity-80">این کد را برای حریف بفرستید:</div>
                <div
                  dir="ltr"
                  className="my-2 font-mono text-2xl font-bold tracking-[0.25em] text-[var(--acc)]"
                >
                  {createdCode}
                </div>
                <div className="flex justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border-2 border-[var(--ink)] bg-[var(--card)] px-3 py-1 text-xs font-bold"
                  >
                    {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? 'کپی شد' : 'کپی کد'}
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="cursor-pointer rounded-md border-2 border-[var(--ink)] bg-[var(--ink)] px-3 py-1 text-xs font-bold text-[var(--bg)]"
                  >
                    رفتن به صفحه بازی
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <input
              dir="ltr"
              type="text"
              value={codeInput}
              onChange={(e) => setCodeInput(normalizeRoomCode(e.target.value))}
              placeholder="مثال: K7M3P9"
              maxLength={8}
              className="w-full rounded-lg border-2 border-[var(--ink)] bg-[var(--bg)] px-3 py-2 text-center font-mono text-lg font-bold tracking-[0.2em] text-[var(--ink)] uppercase outline-none focus:border-[var(--acc)]"
            />
            <button
              type="button"
              disabled={loading || codeInput.length < 4}
              onClick={() => void handleJoin()}
              className="w-full cursor-pointer rounded-lg border-2 border-[var(--ink)] bg-[var(--ink)] py-2 text-sm font-bold text-[var(--bg)] disabled:opacity-50"
            >
              {loading ? 'در حال ورود…' : 'ورود به اتاق'}
            </button>
          </div>
        )}

        {errorMsg && (
          <p className="mt-2.5 rounded-md border border-[var(--acc)]/40 bg-[var(--acc)]/10 px-2.5 py-1.5 text-xs font-bold text-[var(--acc)]">
            {errorMsg}
          </p>
        )}

        <div className="mt-3 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg border-2 border-[var(--ink)] bg-[var(--card)] px-3 py-1 text-xs font-bold"
          >
            بستن
          </button>
        </div>
      </div>
    </div>
  );
};
