/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, {useCallback, useEffect, useRef, useState} from 'react';
import {MessageCircle, Package, Wifi} from 'lucide-react';
import {PaperWarEngine} from './game/paperWarEngine';
import {GameSnapshot, LEVEL_NAMES, TYPES} from './game/types';
import {QUICK_EMOJIS, sendRoomEmojiReaction} from './lib/onlineRooms';
import {ApkBuilderModal} from './components/ApkBuilderModal';
import {CampaignModal} from './components/CampaignModal';
import {OfflineIndicator} from './components/OfflineIndicator';
import {OnlineChatPanel} from './components/OnlineChatPanel';
import {OnlineRoomModal} from './components/OnlineRoomModal';
import {isNativeAndroidApp} from './lib/platform';
import {PrivacyPolicyModal} from './components/PrivacyPolicyModal';
import {PWAInstallButton} from './components/PWAInstallButton';
import {SettingsModal} from './components/SettingsModal';
import {StatsModal} from './components/StatsModal';

interface EmojiBurst {
  id: number;
  emoji: string;
  xPercent: number;
  isMine: boolean;
}

const sideBtnBase =
  'w-full cursor-pointer rounded-lg border-2 border-[var(--ink)] bg-[var(--card)] px-2 py-1 text-center text-[11px] font-medium leading-tight text-[var(--ink)] transition active:scale-95 disabled:cursor-default disabled:opacity-40 sm:px-2.5 sm:py-1.5 sm:text-xs';
const sideBtnOn =
  'w-full cursor-pointer rounded-lg border-2 border-[var(--ink)] bg-[var(--ink)] px-2 py-1 text-center text-[11px] font-bold leading-tight text-[var(--bg)] transition active:scale-95 disabled:cursor-default disabled:opacity-40 sm:px-2.5 sm:py-1.5 sm:text-xs';
const sideBtnAcc =
  'inline-flex w-full cursor-pointer items-center justify-center gap-1 rounded-lg border-2 border-[var(--acc)] bg-[var(--card)] px-2 py-1 text-center text-[11px] font-bold leading-tight text-[var(--acc)] transition active:scale-95 sm:px-2.5 sm:py-1.5 sm:text-xs';
const floatPowerBtn =
  'cursor-pointer rounded-xl border-2 border-[var(--ink)] bg-white/95 px-3 py-1.5 text-xs font-bold text-[#1d2a44] shadow-lg backdrop-blur-sm transition active:scale-95 sm:text-sm';

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<PaperWarEngine | null>(null);
  const burstSeqRef = useRef(0);
  const prevShotIdRef = useRef<string | null>(null);
  const shotBarTimerRef = useRef<number | null>(null);
  const chatOpenRef = useRef(false);

  const [snap, setSnap] = useState<GameSnapshot | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showCampaign, setShowCampaign] = useState(false);
  const [showApkModal, setShowApkModal] = useState(false);
  const [showOnlineModal, setShowOnlineModal] = useState(false);
  const [showStatsModal, setShowStatsModal] = useState(false);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [unreadChat, setUnreadChat] = useState(0);
  const [emojiBursts, setEmojiBursts] = useState<EmojiBurst[]>([]);
  const [postShotBarId, setPostShotBarId] = useState<string | null>(null);

  useEffect(() => {
    chatOpenRef.current = chatOpen;
    if (chatOpen) setUnreadChat(0);
  }, [chatOpen]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const engine = new PaperWarEngine(canvas, (nextSnap) => {
      setSnap(nextSnap);
    });
    engineRef.current = engine;
    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  const handleEmojiBurst = useCallback((emoji: string, isMine: boolean) => {
    const id = ++burstSeqRef.current;
    const xPercent = 20 + Math.floor(Math.random() * 60);
    setEmojiBursts((prev) => [...prev.slice(-8), {id, emoji, xPercent, isMine}]);
    window.setTimeout(() => {
      setEmojiBursts((prev) => prev.filter((item) => item.id !== id));
    }, 2300);
  }, []);

  const handleNewRemoteMessage = useCallback(() => {
    if (!chatOpenRef.current) {
      setUnreadChat((n) => n + 1);
    }
  }, []);

  useEffect(() => {
    const shotId = snap?.onlineLastShotId ?? null;
    const isOnlinePlay = snap?.mode === 'online' && snap?.phase === 'play';
    if (!isOnlinePlay || !shotId) {
      prevShotIdRef.current = shotId;
      setPostShotBarId(null);
      return;
    }
    if (shotId !== prevShotIdRef.current) {
      prevShotIdRef.current = shotId;
      setPostShotBarId(shotId);
      if (shotBarTimerRef.current != null) window.clearTimeout(shotBarTimerRef.current);
      shotBarTimerRef.current = window.setTimeout(() => {
        setPostShotBarId((cur) => (cur === shotId ? null : cur));
      }, 7000);
    }
  }, [snap?.mode, snap?.phase, snap?.onlineLastShotId]);

  useEffect(() => {
    if (snap?.phase === 'play') {
      setChatOpen(false);
    }
  }, [snap?.phase]);

  useEffect(() => {
    return () => {
      if (shotBarTimerRef.current != null) window.clearTimeout(shotBarTimerRef.current);
    };
  }, []);

  const handlePostShotEmoji = async (emoji: string) => {
    if (!snap?.onlineRoomId || !snap.onlineRole) return;
    const shotId = postShotBarId || snap.onlineLastShotId || '';
    setPostShotBarId(null);
    try {
      await sendRoomEmojiReaction(snap.onlineRoomId, snap.onlineRole, emoji, shotId);
    } catch {
      // Errors are surfaced inside the chat panel if Firestore rejects
    }
  };

  const engine = engineRef.current;
  const isAi = snap?.mode === 'ai';
  const two = snap?.mode === 'two';
  const online = snap?.mode === 'online';
  const isFullscreenPlay = snap?.phase === 'play' || snap?.phase === 'over';

  const names = online
    ? ['تو', 'حریف']
    : two
      ? ['بازیکن ۱', 'بازیکن ۲']
      : ['تو', 'کامپیوتر'];

  return (
    <div
      className={`flex h-full w-full flex-col overflow-hidden ${
        isFullscreenPlay ? 'gap-0 bg-[#fbfbf6] p-0' : 'gap-1.5 p-1.5 sm:gap-2 sm:p-2'
      }`}
    >
      {/* Top 1-line status ONLY before game starts (no scoreboard before end!) */}
      {!isFullscreenPlay && (
        <div className="flex shrink-0 items-center justify-center gap-2">
          {online && snap?.onlineRoomId && (
            <span
              dir="ltr"
              className="shrink-0 rounded-md border-2 border-[var(--acc)] bg-[var(--card)] px-1.5 py-0.5 font-mono text-[11px] font-bold text-[var(--acc)]"
            >
              {snap.onlineRoomId}
            </span>
          )}
          {snap?.camp != null && (
            <span className="shrink-0 rounded-md border border-[var(--ink)] bg-[var(--card)] px-2 py-0.5 text-[10px] font-bold sm:text-xs">
              {snap.isDaily
                ? 'چالش روزانه'
                : `مرحلهٔ ${(snap.camp as number) + 1}: ${LEVEL_NAMES[snap.camp as number]}`}
            </span>
          )}
          <div className="min-h-[18px] min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap text-center text-xs font-bold sm:text-sm">
            {snap?.statusText ?? ''}
          </div>
        </div>
      )}

      {/* Main layout: vertical right sidebar + left board during placement; 100% fullscreen board during play/over */}
      <div
        className={`relative flex min-h-0 w-full flex-1 flex-row items-stretch ${
          isFullscreenPlay ? 'justify-center' : 'justify-between gap-2'
        }`}
      >
        {/* Right vertical sidebar ONLY during placement phase */}
        {!isFullscreenPlay && snap && (
          <aside
            className={`flex min-h-0 shrink-0 flex-col gap-1.5 overflow-y-auto ${
              online ? 'w-[146px] sm:w-[224px]' : 'w-[132px] sm:w-[178px]'
            }`}
          >
            <div className="flex shrink-0 flex-col gap-1.5">
              {!online && snap.who === 'p1' && snap.camp == null && (
                <>
                  <button
                    type="button"
                    className={isAi ? sideBtnOn : sideBtnBase}
                    onClick={() => engine?.setMode('ai')}
                  >
                    یک‌نفره
                  </button>
                  <button
                    type="button"
                    className={two ? sideBtnOn : sideBtnBase}
                    onClick={() => engine?.setMode('two')}
                  >
                    دو نفره (یک دستگاه)
                  </button>
                  <button
                    type="button"
                    className={sideBtnAcc}
                    onClick={() => setShowOnlineModal(true)}
                  >
                    <Wifi className="h-3.5 w-3.5 shrink-0" />
                    دو نفره آنلاین
                  </button>
                  <div className="my-0.5 border-t border-[var(--line)]" />
                  <button
                    type="button"
                    className={snap.stage === 1 ? sideBtnOn : sideBtnBase}
                    onClick={() => engine?.setStage(1)}
                  >
                    مرحله ۱: باز
                  </button>
                  <button
                    type="button"
                    className={snap.stage === 2 ? sideBtnOn : sideBtnBase}
                    onClick={() => engine?.setStage(2)}
                  >
                    مرحله ۲: مخفی
                  </button>
                  <div className="my-0.5 border-t border-[var(--line)]" />
                </>
              )}

              {(!online || (snap.onlineStatus === 'placing' && !snap.onlineMyReady)) && (
                <>
                  {TYPES.map(([k, label]) => {
                    const remaining = snap.settings.max - snap.counts[k];
                    const disabled = remaining <= 0 || snap.curLen >= snap.nf;
                    return (
                      <button
                        key={k}
                        type="button"
                        disabled={disabled}
                        className={snap.sel === k ? sideBtnOn : sideBtnBase}
                        onClick={() => engine?.selectType(k)}
                      >
                        {label} ({remaining})
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    className={sideBtnBase}
                    onClick={() => engine?.randomizePlacement()}
                  >
                    تصادفی
                  </button>
                  <button
                    type="button"
                    disabled={snap.curLen === 0}
                    className={sideBtnBase}
                    onClick={() => engine?.undoPlacement()}
                  >
                    حذف آخرین
                  </button>
                  <button
                    type="button"
                    disabled={snap.curLen === 0}
                    className={sideBtnBase}
                    onClick={() => engine?.clearPlacement()}
                  >
                    پاک کردن
                  </button>
                  <button
                    type="button"
                    disabled={snap.curLen < snap.nf}
                    className={snap.curLen >= snap.nf ? sideBtnOn : sideBtnBase}
                    onClick={() => engine?.confirmPlacement()}
                  >
                    {two && snap.who === 'p1' ? 'تأیید؛ نوبت ۲' : 'شروع بازی'}
                  </button>
                </>
              )}

              {online && (
                <button
                  type="button"
                  className={sideBtnBase}
                  onClick={() => engine?.leaveOnlineRoom()}
                >
                  خروج از اتاق
                </button>
              )}

              {!online && (
                <>
                  <div className="my-0.5 border-t border-[var(--line)]" />
                  <button
                    type="button"
                    className={sideBtnBase}
                    onClick={() => setShowCampaign(true)}
                  >
                    🏆 مراحل
                  </button>
                  <button
                    type="button"
                    className={sideBtnBase}
                    onClick={() => engine?.startDaily()}
                  >
                    📅 چالش روزانه
                  </button>
                  <button
                    type="button"
                    className={sideBtnBase}
                    onClick={() => setShowStatsModal(true)}
                  >
                    🏅 آمار و رتبه‌بندی
                  </button>
                  {snap.camp == null ? (
                    <button
                      type="button"
                      className={sideBtnBase}
                      onClick={() => setShowSettings(true)}
                    >
                      ⚙️ تنظیمات
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={sideBtnBase}
                      onClick={() => engine?.exitCamp()}
                    >
                      خروج از کمپین
                    </button>
                  )}
                  {!isNativeAndroidApp() && (
                    <div className="flex flex-col items-stretch gap-1.5 [&>*]:w-full [&>*]:justify-center">
                      <PWAInstallButton />
                      <button
                        type="button"
                        onClick={() => setShowApkModal(true)}
                        className={sideBtnAcc}
                      >
                        <Package className="h-3.5 w-3.5 shrink-0" />
                        فایل APK
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Online chat docked below controls during placement */}
            {online && snap.onlineRoomId && snap.onlineRole && (
              <div className="flex min-h-[160px] flex-1 flex-col">
                <OnlineChatPanel
                  roomId={snap.onlineRoomId}
                  role={snap.onlineRole}
                  lastShotId={snap.onlineLastShotId}
                  onEmojiBurst={handleEmojiBurst}
                  onNewRemoteMessage={handleNewRemoteMessage}
                />
              </div>
            )}
          </aside>
        )}

        {/* Game Board: pinned far LEFT during placement; FULLSCREEN centered during play/over */}
        <div
          className={`flex min-h-0 min-w-0 flex-1 items-center ${
            isFullscreenPlay ? 'justify-center' : 'justify-end'
          }`}
        >
          <div className="relative inline-flex max-h-full max-w-full items-center justify-center">
            <canvas
              ref={canvasRef}
              width={800}
              height={1280}
              className={`block h-auto max-h-full w-auto max-w-full cursor-crosshair touch-none ${
                isFullscreenPlay
                  ? ''
                  : 'rounded-md shadow-[0_6px_24px_rgba(0,0,0,0.35)]'
              }`}
            />

            {/* Floating emoji burst overlay */}
            <div className="pointer-events-none absolute inset-0 overflow-hidden">
              {emojiBursts.map((b) => (
                <div
                  key={b.id}
                  className="animate-float-emoji absolute bottom-16 flex flex-col items-center"
                  style={{left: `${b.xPercent}%`}}
                >
                  <span className="text-4xl drop-shadow-md sm:text-5xl">{b.emoji}</span>
                  <span className="rounded bg-black/60 px-1.5 text-[10px] font-bold text-white">
                    {b.isMine ? 'تو' : 'حریف'}
                  </span>
                </div>
              ))}
            </div>

            {/* Post-shot quick emoji reaction popup */}
            {online && snap?.phase === 'play' && postShotBarId && (
              <div className="absolute inset-x-2 bottom-14 z-20 flex flex-col items-center gap-1 rounded-xl border-2 border-white/80 bg-black/75 px-2 py-1.5 backdrop-blur-sm">
                <span className="text-[10px] font-bold text-white/90">
                  {snap.onlineLastShotHit ? 'اصابت! ایموجی بفرست:' : 'واکنش به شلیک:'}
                </span>
                <div className="flex flex-wrap items-center justify-center gap-1">
                  {QUICK_EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => void handlePostShotEmoji(em)}
                      className="cursor-pointer rounded-lg bg-white/15 px-1.5 py-0.5 text-lg leading-none transition hover:bg-white/30 active:scale-90 sm:text-xl"
                      aria-label={`ارسال واکنش ${em}`}
                    >
                      {em}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Game over overlay WITH Player 1 & 2 / You & Computer stats shown only here */}
            {snap?.showOver && (
              <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-black/60 p-4 text-center text-white backdrop-blur-[2px]">
                <span
                  className="whitespace-pre-line font-bold"
                  style={{fontSize: snap.overExtra.includes('\n') ? '20px' : '28px'}}
                >
                  {snap.overText + snap.overExtra}
                </span>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <span
                    className="rounded-lg border-2 bg-white px-3 py-1 text-sm font-bold text-[#1d2a44]"
                    style={{borderColor: '#1f4fa8'}}
                  >
                    {names[0]}: <b className="text-base">{snap.wins[0]}</b> برد
                  </span>
                  <span
                    className="rounded-lg border-2 bg-white px-3 py-1 text-sm font-bold text-[#1d2a44]"
                    style={{borderColor: '#b0263a'}}
                  >
                    {names[1]}: <b className="text-base">{snap.wins[1]}</b> برد
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => engine?.again()}
                    className="cursor-pointer rounded-lg border-2 border-white bg-[var(--card)] px-4 py-2 text-base font-bold text-[var(--ink)] transition active:scale-95"
                  >
                    {snap.overButtonLabel}
                  </button>
                  {online && (
                    <button
                      type="button"
                      onClick={() => engine?.leaveOnlineRoom()}
                      className="cursor-pointer rounded-lg border-2 border-white/80 bg-transparent px-4 py-2 text-base font-bold text-white transition active:scale-95"
                    >
                      خروج از اتاق
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Fullscreen play floating overlays (no layout shrink!) */}
        {snap?.phase === 'play' && (
          <>
            {/* Slim 1-line floating status pill at top */}
            <div className="pointer-events-none fixed inset-x-2 top-1.5 z-10 flex justify-center">
              <div className="max-w-full overflow-hidden text-ellipsis whitespace-nowrap rounded-full bg-[#1d2a44]/85 px-3 py-0.5 text-[11px] font-bold text-white shadow sm:text-xs">
                {snap.statusText}
              </div>
            </div>

            {/* ONLY Double Missile, Shield & Cluster Bomb floating in bottom-right — vanish when used! */}
            {(snap.canDoubleMissile || snap.canShield || snap.canClusterBomb) && (
              <div className="fixed bottom-2.5 right-2.5 z-20 flex flex-col gap-1.5">
                {snap.canDoubleMissile && (
                  <button
                    type="button"
                    className={floatPowerBtn}
                    onClick={() => engine?.useDoubleMissile()}
                  >
                    🚀 موشک دوتایی
                  </button>
                )}
                {snap.canClusterBomb && (
                  <button
                    type="button"
                    className={floatPowerBtn}
                    onClick={() => engine?.useClusterBomb()}
                  >
                    💣 بمب خوشه‌ای
                  </button>
                )}
                {snap.canShield && (
                  <button
                    type="button"
                    className={floatPowerBtn}
                    onClick={() => engine?.useShield()}
                  >
                    🛡️ سپر
                  </button>
                )}
              </div>
            )}

            {/* Online mode floating chat/voice/emoji button & slide-over drawer */}
            {online && snap.onlineRoomId && snap.onlineRole && (
              <>
                <button
                  type="button"
                  onClick={() => setChatOpen((v) => !v)}
                  aria-label="چت آنلاین"
                  className="fixed bottom-2.5 left-2.5 z-20 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border-2 border-[var(--ink)] bg-white/95 text-[#1d2a44] shadow-lg transition active:scale-95"
                >
                  <MessageCircle className="h-5 w-5" />
                  {unreadChat > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--acc)] px-1 text-[10px] font-bold text-white">
                      {unreadChat}
                    </span>
                  )}
                </button>

                <div
                  className={`fixed bottom-16 left-2.5 z-30 flex h-[56vh] max-h-[420px] w-[min(82vw,280px)] flex-col shadow-2xl transition-all duration-200 ${
                    chatOpen
                      ? 'translate-y-0 opacity-100'
                      : 'pointer-events-none translate-y-4 opacity-0'
                  }`}
                >
                  <OnlineChatPanel
                    roomId={snap.onlineRoomId}
                    role={snap.onlineRole}
                    lastShotId={snap.onlineLastShotId}
                    onEmojiBurst={handleEmojiBurst}
                    onNewRemoteMessage={handleNewRemoteMessage}
                    onClose={() => setChatOpen(false)}
                  />
                </div>
              </>
            )}
          </>
        )}
      </div>

      {snap && (
        <>
          <CampaignModal
            open={showCampaign}
            progress={snap.progress}
            onSelectLevel={(idx) => engine?.startLevel(idx)}
            onClose={() => setShowCampaign(false)}
          />
          <SettingsModal
            open={showSettings}
            mode={snap.mode}
            stage={snap.stage}
            gfx={snap.gfx}
            mute={snap.mute}
            settings={snap.settings}
            onUpdate={(k, v, re) => engine?.updateSetting(k, v, re)}
            onToggleMute={() => engine?.toggleMute()}
            onResetDefaults={() => engine?.resetDefaults()}
            onResetWins={() => engine?.resetWins()}
            onOpenPrivacy={() => {
              setShowSettings(false);
              setShowPrivacyModal(true);
            }}
            onClose={() => setShowSettings(false)}
          />
          <OnlineRoomModal
            open={showOnlineModal}
            defaultStage={snap.stage}
            defaultN={snap.settings.n}
            defaultMax={snap.settings.max}
            onEnterRoom={(roomId, role, initialRoom) =>
              engine?.enterOnlineRoom(roomId, role, initialRoom)
            }
            onClose={() => setShowOnlineModal(false)}
          />
        </>
      )}

      <PrivacyPolicyModal open={showPrivacyModal} onClose={() => setShowPrivacyModal(false)} />
      <StatsModal open={showStatsModal} onClose={() => setShowStatsModal(false)} />
      {!isNativeAndroidApp() && (
        <ApkBuilderModal open={showApkModal} onClose={() => setShowApkModal(false)} />
      )}
      <OfflineIndicator />
    </div>
  );
}
