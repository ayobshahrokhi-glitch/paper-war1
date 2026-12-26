import React, {useEffect, useRef, useState} from 'react';
import {Flag, Mic, Pause, Play, Send, Square, Volume2, VolumeX, X} from 'lucide-react';
import {
  OnlineRole,
  QUICK_EMOJIS,
  reportRoomMessage,
  RoomMessage,
  sendRoomEmojiReaction,
  sendRoomTextMessage,
  sendRoomVoiceMessage,
  subscribeRoomMessages,
} from '../lib/onlineRooms';

interface OnlineChatPanelProps {
  roomId: string;
  role: OnlineRole;
  lastShotId: string | null;
  onEmojiBurst: (emoji: string, isMine: boolean) => void;
  onNewRemoteMessage?: () => void;
  onClose?: () => void;
}

const MAX_RECORD_SECONDS = 12;
const BLOCKED_WORDS: readonly string[] = [
  'احمق',
  'بیشعور',
  'بی‌شعور',
  'کثافت',
  'لعنتی',
  'عوضی',
  'fuck',
  'shit',
  'bitch',
  'asshole',
];

function sanitizeChatText(input: string): string {
  let out = input;
  for (const w of BLOCKED_WORDS) {
    const escaped = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(escaped, 'gi'), '***');
  }
  return out;
}

function pickMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

function formatSec(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

export function OnlineChatPanel({
  roomId,
  role,
  lastShotId,
  onEmojiBurst,
  onNewRemoteMessage,
  onClose,
}: OnlineChatPanelProps) {
  const [messages, setMessages] = useState<RoomMessage[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [recording, setRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [mutedOpponent, setMutedOpponent] = useState(false);
  const [reportedIds, setReportedIds] = useState<Set<string>>(() => new Set());
  const [notice, setNotice] = useState('');
  const mutedRef = useRef(false);

  useEffect(() => {
    mutedRef.current = mutedOpponent;
  }, [mutedOpponent]);

  const listEndRef = useRef<HTMLDivElement | null>(null);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const initializedRef = useRef(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recStartRef = useRef<number>(0);
  const recTimerRef = useRef<number | null>(null);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    seenIdsRef.current = new Set();
    initializedRef.current = false;
    setMessages([]);
    setError('');

    const unsub = subscribeRoomMessages(
      roomId,
      (items) => {
        if (!initializedRef.current) {
          items.forEach((m) => seenIdsRef.current.add(m.id));
          initializedRef.current = true;
        } else {
          for (const m of items) {
            if (!seenIdsRef.current.has(m.id)) {
              seenIdsRef.current.add(m.id);
              if (m.type === 'emoji' && m.emoji && !(mutedRef.current && m.senderRole !== role)) {
                onEmojiBurst(m.emoji, m.senderRole === role);
              }
              if (m.senderRole !== role && !mutedRef.current) {
                onNewRemoteMessage?.();
              }
            }
          }
        }
        setMessages(items);
      },
      () => {
        setError('خطا در دریافت پیام‌ها (قوانین دیتابیس را بررسی کنید).');
      },
    );

    return () => {
      unsub();
    };
  }, [roomId, role, onEmojiBurst, onNewRemoteMessage]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({behavior: 'smooth'});
  }, [messages.length]);

  useEffect(() => {
    return () => {
      stopRecordingInternal(true);
      activeAudioRef.current?.pause();
    };
  }, []);

  const stopTracks = () => {
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
  };

  const stopRecordingInternal = (cancel = false) => {
    if (recTimerRef.current != null) {
      window.clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
    const mr = mediaRecorderRef.current;
    if (mr && mr.state !== 'inactive') {
      if (cancel) {
        mr.ondataavailable = null;
        mr.onstop = null;
      }
      mr.stop();
    }
    mediaRecorderRef.current = null;
    if (cancel) stopTracks();
    setRecording(false);
    setRecSeconds(0);
  };

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setError('');
    setSending(true);
    setText('');
    try {
      await sendRoomTextMessage(roomId, role, sanitizeChatText(trimmed));
    } catch {
      setError('ارسال پیام انجام نشد.');
      setText(trimmed);
    } finally {
      setSending(false);
    }
  };

  const handleReportMessage = async (msgId: string) => {
    if (reportedIds.has(msgId)) return;
    setError('');
    setNotice('');
    try {
      await reportRoomMessage(roomId, msgId, 'inappropriate');
      setReportedIds((prev) => new Set(prev).add(msgId));
      setNotice('گزارش پیام ثبت شد.');
      window.setTimeout(() => setNotice(''), 2500);
    } catch {
      setError('ثبت گزارش انجام نشد.');
    }
  };

  const handleSendEmoji = async (emoji: string) => {
    setError('');
    try {
      await sendRoomEmojiReaction(roomId, role, emoji, lastShotId || '');
    } catch {
      setError('ارسال ایموجی انجام نشد.');
    }
  };

  const handleToggleRecord = async () => {
    setError('');
    if (recording) {
      stopRecordingInternal(false);
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('مرورگر شما از ضبط صدا پشتیبانی نمی‌کند.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({audio: true});
      streamRef.current = stream;
      chunksRef.current = [];

      const mimeType = pickMimeType();
      const options: MediaRecorderOptions = mimeType
        ? {mimeType, audioBitsPerSecond: 16000}
        : {audioBitsPerSecond: 16000};
      const recorder = new MediaRecorder(stream, options);
      mediaRecorderRef.current = recorder;
      recStartRef.current = Date.now();

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        const durationSec = (Date.now() - recStartRef.current) / 1000;
        const blobType = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, {type: blobType});
        chunksRef.current = [];
        stopTracks();

        if (blob.size < 200) return;

        try {
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => {
              if (typeof reader.result === 'string') resolve(reader.result);
              else reject(new Error('read failed'));
            };
            reader.onerror = () => reject(new Error('read error'));
            reader.readAsDataURL(blob);
          });

          if (!dataUrl.startsWith('data:audio/')) {
            setError('فرمت صوتی نامعتبر است.');
            return;
          }
          if (dataUrl.length > 220000) {
            setError('پیام صوتی طولانی است؛ کوتاه‌تر ضبط کنید.');
            return;
          }
          setSending(true);
          await sendRoomVoiceMessage(roomId, role, dataUrl, durationSec);
        } catch {
          setError('ارسال پیام صوتی انجام نشد.');
        } finally {
          setSending(false);
        }
      };

      recorder.start();
      setRecording(true);
      setRecSeconds(0);
      recTimerRef.current = window.setInterval(() => {
        const elapsed = (Date.now() - recStartRef.current) / 1000;
        setRecSeconds(elapsed);
        if (elapsed >= MAX_RECORD_SECONDS) {
          stopRecordingInternal(false);
        }
      }, 250);
    } catch {
      stopTracks();
      setError('دسترسی به میکروفون داده نشد.');
    }
  };

  const handleTogglePlay = (msg: RoomMessage) => {
    if (!msg.audioData.startsWith('data:audio/')) return;
    if (playingId === msg.id) {
      activeAudioRef.current?.pause();
      setPlayingId(null);
      return;
    }

    activeAudioRef.current?.pause();
    const audio = new Audio(msg.audioData);
    activeAudioRef.current = audio;
    setPlayingId(msg.id);
    audio.onended = () => {
      if (activeAudioRef.current === audio) setPlayingId(null);
    };
    audio.onerror = () => {
      if (activeAudioRef.current === audio) {
        setPlayingId(null);
        setError('پخش این فایل صوتی ممکن نیست.');
      }
    };
    void audio.play().catch(() => {
      setPlayingId(null);
      setError('پخش صدا نیاز به لمس صفحه دارد.');
    });
  };

  const visibleMessages = mutedOpponent
    ? messages.filter((m) => m.senderRole === role)
    : messages;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border-2 border-[var(--ink)] bg-[var(--card)]">
      <div className="flex items-center justify-between border-b border-[var(--line)] px-2 py-1 text-[11px] font-bold sm:text-xs">
        <span>چت آنلاین</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setMutedOpponent((v) => !v)}
            title={mutedOpponent ? 'نمایش دوباره پیام‌های حریف' : 'مسدود/مخفی کردن پیام‌های حریف'}
            aria-label={mutedOpponent ? 'نمایش پیام‌های حریف' : 'مخفی کردن پیام‌های حریف'}
            className={`cursor-pointer rounded p-0.5 transition ${
              mutedOpponent
                ? 'bg-[var(--acc)]/15 text-[var(--acc)]'
                : 'text-[var(--ink)] opacity-70 hover:bg-[var(--bg)] hover:opacity-100'
            }`}
          >
            {mutedOpponent ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>
          <span className="opacity-60">{visibleMessages.length}</span>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="بستن چت"
              className="cursor-pointer rounded p-0.5 text-[var(--ink)] opacity-70 hover:bg-[var(--bg)] hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto p-1.5 text-[11px] sm:text-xs">
        {mutedOpponent && (
          <div className="rounded-md bg-[var(--acc)]/10 px-1.5 py-1 text-center text-[10px] font-bold text-[var(--acc)]">
            پیام‌های حریف مخفی شده است.
          </div>
        )}
        {visibleMessages.length === 0 && (
          <div className="my-auto text-center text-[10px] opacity-55 sm:text-xs">
            پیام، صدا یا ایموجی بفرست
          </div>
        )}
        {visibleMessages.map((msg) => {
          const isMine = msg.senderRole === role;
          const isReported = reportedIds.has(msg.id);
          return (
            <div
              key={msg.id}
              className={`flex flex-col ${isMine ? 'items-start' : 'items-end'}`}
            >
              <div className="mb-0.5 flex items-center gap-1 text-[9px] opacity-60">
                <span>{isMine ? 'تو' : 'حریف'}</span>
                {!isMine && (
                  <button
                    type="button"
                    disabled={isReported}
                    onClick={() => void handleReportMessage(msg.id)}
                    title={isReported ? 'گزارش شد' : 'گزارش پیام نامناسب'}
                    aria-label="گزارش پیام نامناسب"
                    className={`cursor-pointer rounded p-0.5 transition ${
                      isReported
                        ? 'text-[var(--acc)] opacity-100'
                        : 'hover:bg-[var(--acc)]/10 hover:text-[var(--acc)]'
                    }`}
                  >
                    <Flag className="h-2.5 w-2.5" />
                  </button>
                )}
              </div>
              {msg.type === 'emoji' ? (
                <div className="flex items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2 py-0.5">
                  <span className="text-lg leading-none sm:text-xl">{msg.emoji}</span>
                  {msg.shotId && <span className="text-[9px] opacity-60">شلیک</span>}
                </div>
              ) : msg.type === 'voice' ? (
                <button
                  type="button"
                  onClick={() => handleTogglePlay(msg)}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1 transition active:scale-95 ${
                    isMine
                      ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--bg)]'
                      : 'border-[var(--line)] bg-[var(--bg)] text-[var(--ink)]'
                  }`}
                >
                  {playingId === msg.id ? (
                    <Pause className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <Play className="h-3.5 w-3.5 shrink-0" />
                  )}
                  <span dir="ltr" className="font-mono text-[10px] sm:text-[11px]">
                    {formatSec(msg.durationSec)}
                  </span>
                </button>
              ) : (
                <div
                  className={`max-w-[92%] break-words rounded-lg border px-2 py-1 leading-snug ${
                    isMine
                      ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--bg)]'
                      : 'border-[var(--line)] bg-[var(--bg)] text-[var(--ink)]'
                  }`}
                >
                  {msg.text}
                </div>
              )}
            </div>
          );
        })}
        <div ref={listEndRef} />
      </div>

      {notice && (
        <div className="border-t border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
          {notice}
        </div>
      )}
      {error && (
        <div className="border-t border-[var(--acc)]/30 bg-[var(--acc)]/10 px-1.5 py-0.5 text-[10px] text-[var(--acc)]">
          {error}
        </div>
      )}

      <div className="flex items-center justify-between gap-0.5 overflow-x-auto border-t border-[var(--line)] px-1 py-1">
        {QUICK_EMOJIS.slice(0, 6).map((em) => (
          <button
            key={em}
            type="button"
            onClick={() => void handleSendEmoji(em)}
            className="cursor-pointer rounded px-1 py-0.5 text-sm leading-none transition hover:bg-[var(--bg)] active:scale-90 sm:text-base"
            aria-label={`ارسال ایموجی ${em}`}
          >
            {em}
          </button>
        ))}
      </div>

      <form
        onSubmit={(e) => void handleSendText(e)}
        className="flex items-center gap-1 border-t border-[var(--line)] p-1"
      >
        <button
          type="button"
          onClick={() => void handleToggleRecord()}
          disabled={sending}
          title={recording ? 'توقف و ارسال صدا' : 'ضبط پیام صوتی'}
          aria-label={recording ? 'توقف و ارسال صدا' : 'ضبط پیام صوتی'}
          className={`flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border transition active:scale-95 disabled:opacity-40 ${
            recording
              ? 'animate-pulse border-[var(--acc)] bg-[var(--acc)] text-white'
              : 'border-[var(--ink)] bg-[var(--bg)] text-[var(--ink)]'
          }`}
        >
          {recording ? <Square className="h-3 w-3" /> : <Mic className="h-3.5 w-3.5" />}
        </button>

        {recording ? (
          <div className="flex flex-1 items-center justify-between px-1 text-[10px] font-bold text-[var(--acc)] sm:text-xs">
            <span>در حال ضبط…</span>
            <span dir="ltr" className="font-mono">
              {formatSec(recSeconds)}
            </span>
          </div>
        ) : (
          <>
            <input
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={300}
              placeholder="پیام…"
              className="h-7 min-w-0 flex-1 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-1.5 text-[11px] text-[var(--ink)] outline-none focus:border-[var(--ink)] sm:text-xs"
            />
            <button
              type="submit"
              disabled={!text.trim() || sending}
              aria-label="ارسال پیام"
              className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[var(--ink)] bg-[var(--ink)] text-[var(--bg)] transition active:scale-95 disabled:opacity-40"
            >
              <Send className="h-3 w-3" />
            </button>
          </>
        )}
      </form>
    </div>
  );
}
