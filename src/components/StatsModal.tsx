import React, {useEffect, useState} from 'react';
import {Award, History, RefreshCw, Trophy, X} from 'lucide-react';
import {
  ACHIEVEMENTS,
  getAchievementState,
  getPlayerRankTitle,
} from '../lib/achievements';
import {
  fetchLeaderboard,
  getMatchHistory,
  getPlayerProfile,
  LeaderboardEntry,
  MatchRecord,
  PlayerProfile,
  updateNickname,
} from '../lib/playerStats';

interface StatsModalProps {
  open: boolean;
  onClose: () => void;
}

const MODE_LABEL: Record<string, string> = {
  ai: 'یک‌نفره',
  two: 'دو نفره',
  online: 'آنلاین',
};

function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

export function StatsModal({open, onClose}: StatsModalProps) {
  const [tab, setTab] = useState<'board' | 'medals' | 'history'>('board');
  const [profile, setProfile] = useState<PlayerProfile>(() => getPlayerProfile());
  const [unlockedMap, setUnlockedMap] = useState<Record<string, string>>({});
  const [nicknameDraft, setNicknameDraft] = useState('');
  const [history, setHistory] = useState<MatchRecord[]>([]);
  const [board, setBoard] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [savingName, setSavingName] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadLeaderboard = async () => {
    setLoading(true);
    setError('');
    try {
      const rows = await fetchLeaderboard(25);
      setBoard(rows);
    } catch {
      setError('دریافت رتبه‌بندی آنلاین انجام نشد (دسترسی دیتابیس یا اینترنت را بررسی کنید).');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    const prof = getPlayerProfile();
    setProfile(prof);
    setNicknameDraft(prof.nickname);
    setHistory(getMatchHistory());
    setUnlockedMap(getAchievementState().unlocked);
    setNotice('');
    setError('');
    void loadLeaderboard();
  }, [open]);

  if (!open) return null;

  const totalMatches = profile.wins + profile.losses;
  const winRate = totalMatches > 0 ? Math.round((profile.wins / totalMatches) * 100) : 0;
  const overallAccuracy =
    profile.totalShots > 0
      ? Math.min(100, Math.round((profile.totalEnemyLost / profile.totalShots) * 100))
      : 0;
  const unlockedCount = Object.keys(unlockedMap).filter((id) =>
    ACHIEVEMENTS.some((a) => a.id === id),
  ).length;
  const rankTitle = getPlayerRankTitle(profile.wins, unlockedCount);

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingName(true);
    setNotice('');
    setError('');
    try {
      const next = await updateNickname(nicknameDraft);
      setProfile(next);
      setNotice('نام شما ذخیره شد.');
      void loadLeaderboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ذخیره نام انجام نشد.');
    } finally {
      setSavingName(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-[min(95vw,490px)] flex-col overflow-hidden rounded-xl border-2 border-[var(--ink)] bg-[var(--card)] text-[var(--ink)] shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--line)] px-3.5 py-2.5">
          <div className="flex items-center gap-2">
            <h3 className="flex items-center gap-1.5 text-base font-bold">
              <Trophy className="h-4 w-4 text-[var(--acc)]" />
              آمار، مدال‌ها و رتبه‌بندی
            </h3>
            <span className="rounded-md border border-[var(--ink)] bg-[var(--bg)] px-2 py-0.5 text-[11px] font-bold">
              رتبه: {rankTitle}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن"
            className="cursor-pointer rounded-md p-1 opacity-70 hover:bg-[var(--bg)] hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Summary strip */}
        <div className="grid grid-cols-3 gap-1.5 border-b border-[var(--line)] bg-[var(--bg)]/60 p-2.5 text-center text-[11px] sm:grid-cols-6">
          <div className="rounded-lg border border-[var(--line)] bg-[var(--card)] py-1.5">
            <div className="text-sm font-bold text-[#1f4fa8]">{profile.wins}</div>
            <div className="opacity-70">برد</div>
          </div>
          <div className="rounded-lg border border-[var(--line)] bg-[var(--card)] py-1.5">
            <div className="text-sm font-bold text-[#b0263a]">{profile.losses}</div>
            <div className="opacity-70">باخت</div>
          </div>
          <div className="rounded-lg border border-[var(--line)] bg-[var(--card)] py-1.5">
            <div className="text-sm font-bold">{winRate}%</div>
            <div className="opacity-70">نرخ برد</div>
          </div>
          <div className="rounded-lg border border-[var(--line)] bg-[var(--card)] py-1.5">
            <div className="text-sm font-bold">{overallAccuracy}%</div>
            <div className="opacity-70">دقت شلیک</div>
          </div>
          <div className="rounded-lg border border-[var(--line)] bg-[var(--card)] py-1.5">
            <div className="text-sm font-bold text-amber-600">{profile.bestStreak}</div>
            <div className="opacity-70">بهترین پیاپی</div>
          </div>
          <div className="rounded-lg border border-[var(--line)] bg-[var(--card)] py-1.5">
            <div className="text-sm font-bold">{profile.bestScore}</div>
            <div className="opacity-70">رکورد امتیاز</div>
          </div>
        </div>

        {/* Nickname editor */}
        <form
          onSubmit={(e) => void handleSaveName(e)}
          className="flex items-center gap-1.5 border-b border-[var(--line)] px-3 py-2"
        >
          <input
            type="text"
            value={nicknameDraft}
            onChange={(e) => setNicknameDraft(e.target.value)}
            maxLength={24}
            placeholder="نام نمایشی شما"
            className="h-8 min-w-0 flex-1 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2 text-xs text-[var(--ink)] outline-none focus:border-[var(--ink)]"
          />
          <button
            type="submit"
            disabled={savingName || !nicknameDraft.trim()}
            className="h-8 cursor-pointer rounded-lg border-2 border-[var(--ink)] bg-[var(--ink)] px-3 text-xs font-bold text-[var(--bg)] transition active:scale-95 disabled:opacity-40"
          >
            {savingName ? '...' : 'ذخیره نام'}
          </button>
        </form>

        {/* Tabs */}
        <div className="grid grid-cols-3 gap-1.5 border-b border-[var(--line)] p-2">
          <button
            type="button"
            onClick={() => setTab('board')}
            className={`inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg border-2 py-1.5 text-[11px] font-bold sm:text-xs ${
              tab === 'board'
                ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--bg)]'
                : 'border-[var(--line)] bg-[var(--bg)] text-[var(--ink)]'
            }`}
          >
            <Trophy className="h-3.5 w-3.5 shrink-0" />
            رتبه‌بندی
          </button>
          <button
            type="button"
            onClick={() => setTab('medals')}
            className={`inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg border-2 py-1.5 text-[11px] font-bold sm:text-xs ${
              tab === 'medals'
                ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--bg)]'
                : 'border-[var(--line)] bg-[var(--bg)] text-[var(--ink)]'
            }`}
          >
            <Award className="h-3.5 w-3.5 shrink-0" />
            مدال‌ها ({unlockedCount}/{ACHIEVEMENTS.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg border-2 py-1.5 text-[11px] font-bold sm:text-xs ${
              tab === 'history'
                ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--bg)]'
                : 'border-[var(--line)] bg-[var(--bg)] text-[var(--ink)]'
            }`}
          >
            <History className="h-3.5 w-3.5 shrink-0" />
            سابقه بازی‌ها
          </button>
        </div>

        {(notice || error) && (
          <div
            className={`px-3 py-1.5 text-xs ${
              error ? 'bg-[var(--acc)]/10 text-[var(--acc)]' : 'bg-emerald-500/10 text-emerald-700'
            }`}
          >
            {error || notice}
          </div>
        )}

        <div className="min-h-[200px] flex-1 overflow-y-auto p-3 text-xs">
          {tab === 'board' ? (
            <div className="flex flex-col gap-1.5">
              <div className="mb-1 flex items-center justify-between text-[11px] opacity-70">
                <span>برترین بازیکنان</span>
                <button
                  type="button"
                  onClick={() => void loadLeaderboard()}
                  className="inline-flex cursor-pointer items-center gap-1 rounded border border-[var(--line)] px-2 py-0.5 hover:bg-[var(--bg)]"
                >
                  <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
                  بروزرسانی
                </button>
              </div>
              {loading && board.length === 0 && (
                <div className="py-6 text-center opacity-60">در حال دریافت…</div>
              )}
              {!loading && board.length === 0 && !error && (
                <div className="py-6 text-center opacity-60">
                  هنوز امتیازی ثبت نشده. اولین نفر باش!
                </div>
              )}
              {board.map((row, idx) => {
                const isMe = row.playerId === profile.playerId;
                const rate = row.matches > 0 ? Math.round((row.wins / row.matches) * 100) : 0;
                return (
                  <div
                    key={row.playerId}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 ${
                      isMe
                        ? 'border-[var(--acc)] bg-[var(--acc)]/10 font-bold'
                        : 'border-[var(--line)] bg-[var(--bg)]/50'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="w-6 shrink-0 text-center font-bold">
                        {idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : idx + 1}
                      </span>
                      <span className="truncate">{row.nickname}</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-2.5 text-[11px]">
                      <span className="font-bold text-[#1f4fa8]">{row.wins} برد</span>
                      <span className="opacity-65">{rate}%</span>
                      <span className="opacity-65">{row.bestScore || 0}pt</span>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : tab === 'medals' ? (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {ACHIEVEMENTS.map((ach) => {
                const unlockedAt = unlockedMap[ach.id];
                const isUnlocked = Boolean(unlockedAt);
                return (
                  <div
                    key={ach.id}
                    className={`flex items-start gap-2.5 rounded-lg border-2 p-2.5 ${
                      isUnlocked
                        ? 'border-amber-500/80 bg-amber-50/70 text-[var(--ink)]'
                        : 'border-[var(--line)] bg-[var(--bg)]/50 opacity-55'
                    }`}
                  >
                    <span className={`text-2xl leading-none ${isUnlocked ? '' : 'grayscale'}`}>
                      {ach.icon}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <b className="truncate text-xs">{ach.title}</b>
                        {isUnlocked && (
                          <span className="shrink-0 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                            دریافت شد
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] leading-4 opacity-80">{ach.desc}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {history.length === 0 ? (
                <div className="py-6 text-center opacity-60">هنوز بازی‌ای ثبت نشده است.</div>
              ) : (
                history.map((m) => {
                  const acc =
                    typeof m.accuracy === 'number'
                      ? m.accuracy
                      : m.shots > 0
                        ? Math.min(100, Math.round((m.enemyLost / m.shots) * 100))
                        : 0;
                  return (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[var(--line)] bg-[var(--bg)]/50 px-2.5 py-1.5"
                    >
                      <div className="flex flex-col gap-0.5">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold text-white ${
                              m.won ? 'bg-[#1f4fa8]' : 'bg-[#b0263a]'
                            }`}
                          >
                            {m.won ? 'برد' : 'باخت'}
                          </span>
                          <span className="font-bold">{MODE_LABEL[m.mode] || m.mode}</span>
                          <span className="opacity-60">مرحله {m.stage}</span>
                        </div>
                        <span className="text-[10px] opacity-60">{formatDate(m.playedAt)}</span>
                      </div>
                      <div className="text-left text-[11px]">
                        <div className="font-bold">{m.score} امتیاز</div>
                        <div className="opacity-65">
                          {m.shots} شلیک · دقت {acc}%
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
