import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
} from 'firebase/firestore';
import {GameMode} from '../game/types';
import {db} from './firebase';
import {isUsingLiaraServer, LIARA_SERVER_URL} from './onlineConfig';
import {getPlayerToken} from './onlineRooms';

export interface PlayerProfile {
  playerId: string;
  nickname: string;
  wins: number;
  losses: number;
  bestScore: number;
  currentStreak: number;
  bestStreak: number;
  totalShots: number;
  totalEnemyLost: number;
  totalLost: number;
}

export interface MatchRecord {
  id: string;
  mode: GameMode;
  stage: number;
  won: boolean;
  shots: number;
  lost: number;
  enemyLost: number;
  score: number;
  accuracy: number;
  playedAt: string;
}

export interface LeaderboardEntry {
  playerId: string;
  nickname: string;
  wins: number;
  losses: number;
  matches: number;
  bestScore: number;
  updatedAt?: Timestamp;
}

const PROFILE_KEY = 'pw-profile';
const HISTORY_KEY = 'pw-history';
const MAX_HISTORY = 30;

const nonNegInt = (v: unknown): number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0;

export function getPlayerProfile(): PlayerProfile {
  const playerId = getPlayerToken();
  const fallbackName = `فرمانده-${playerId.slice(-4).toUpperCase()}`;
  try {
    const raw = JSON.parse(localStorage.getItem(PROFILE_KEY) || '{}') as Partial<PlayerProfile>;
    return {
      playerId,
      nickname:
        typeof raw.nickname === 'string' && raw.nickname.trim().length > 0
          ? raw.nickname.trim().slice(0, 24)
          : fallbackName,
      wins: nonNegInt(raw.wins),
      losses: nonNegInt(raw.losses),
      bestScore: nonNegInt(raw.bestScore),
      currentStreak: nonNegInt(raw.currentStreak),
      bestStreak: nonNegInt(raw.bestStreak),
      totalShots: nonNegInt(raw.totalShots),
      totalEnemyLost: nonNegInt(raw.totalEnemyLost),
      totalLost: nonNegInt(raw.totalLost),
    };
  } catch {
    return {
      playerId,
      nickname: fallbackName,
      wins: 0,
      losses: 0,
      bestScore: 0,
      currentStreak: 0,
      bestStreak: 0,
      totalShots: 0,
      totalEnemyLost: 0,
      totalLost: 0,
    };
  }
}

function savePlayerProfile(profile: PlayerProfile): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage errors
  }
}

export function getMatchHistory(): MatchRecord[] {
  try {
    const raw = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    return raw.slice(0, MAX_HISTORY) as MatchRecord[];
  } catch {
    return [];
  }
}

function saveMatchHistory(items: MatchRecord[]): void {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(items.slice(0, MAX_HISTORY)));
  } catch {
    // Ignore storage errors
  }
}

export async function syncPlayerLeaderboard(profile: PlayerProfile): Promise<void> {
  const wins = Math.max(0, Math.floor(profile.wins));
  const losses = Math.max(0, Math.floor(profile.losses));
  const matches = wins + losses;
  const nickname = profile.nickname.trim().slice(0, 24) || 'فرمانده';
  const bestScore = Math.max(0, Math.floor(profile.bestScore));

  if (isUsingLiaraServer()) {
    const res = await fetch(`${LIARA_SERVER_URL}/api/leaderboard`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        playerId: profile.playerId,
        nickname,
        wins,
        losses,
        bestScore,
      }),
    });
    if (!res.ok) throw new Error('خطا در ذخیره امتیاز در سرور داخلی');
    return;
  }

  await setDoc(doc(db, 'leaderboard', profile.playerId), {
    playerId: profile.playerId,
    nickname,
    wins,
    losses,
    matches,
    bestScore,
    updatedAt: serverTimestamp(),
  });
}

export async function updateNickname(rawName: string): Promise<PlayerProfile> {
  const clean = rawName.trim().slice(0, 24);
  if (!clean) {
    throw new Error('نام بازیکن نمی‌تواند خالی باشد.');
  }
  const updated: PlayerProfile = {...getPlayerProfile(), nickname: clean};
  savePlayerProfile(updated);
  try {
    await syncPlayerLeaderboard(updated);
  } catch {
    // Local profile stays saved even while offline
  }
  return updated;
}

export function recordCompletedMatch(input: {
  mode: GameMode;
  stage: number;
  won: boolean;
  shots: number;
  lost: number;
  enemyLost: number;
}): {profile: PlayerProfile; record: MatchRecord} {
  const shots = Math.max(0, Math.round(input.shots));
  const lost = Math.max(0, Math.round(input.lost));
  const enemyLost = Math.max(0, Math.round(input.enemyLost));
  const accuracy = shots > 0 ? Math.min(100, Math.round((enemyLost / shots) * 100)) : 0;

  const score = input.won
    ? Math.max(100, Math.round(1000 - shots * 35 - lost * 75 + enemyLost * 40))
    : Math.max(0, Math.round(enemyLost * 40 - lost * 20));

  const record: MatchRecord = {
    id: 'm_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
    mode: input.mode,
    stage: input.stage,
    won: input.won,
    shots,
    lost,
    enemyLost,
    score,
    accuracy,
    playedAt: new Date().toISOString(),
  };

  const history = [record, ...getMatchHistory()].slice(0, MAX_HISTORY);
  saveMatchHistory(history);

  const cur = getPlayerProfile();
  const nextStreak = input.won ? cur.currentStreak + 1 : 0;
  const profile: PlayerProfile = {
    ...cur,
    wins: cur.wins + (input.won ? 1 : 0),
    losses: cur.losses + (input.won ? 0 : 1),
    bestScore: Math.max(cur.bestScore, score),
    currentStreak: nextStreak,
    bestStreak: Math.max(cur.bestStreak, nextStreak),
    totalShots: cur.totalShots + shots,
    totalEnemyLost: cur.totalEnemyLost + enemyLost,
    totalLost: cur.totalLost + lost,
  };
  savePlayerProfile(profile);

  void syncPlayerLeaderboard(profile).catch(() => {
    // Will sync next time player is online or saves nickname
  });

  return {profile, record};
}

export async function fetchLeaderboard(maxItems = 25): Promise<LeaderboardEntry[]> {
  if (isUsingLiaraServer()) {
    const res = await fetch(`${LIARA_SERVER_URL}/api/leaderboard?limit=${encodeURIComponent(String(maxItems))}`);
    if (!res.ok) throw new Error('خطا در دریافت جدول امتیازها');
    const json = (await res.json()) as {items?: LeaderboardEntry[]};
    return Array.isArray(json.items) ? json.items : [];
  }
  const q = query(
    collection(db, 'leaderboard'),
    orderBy('wins', 'desc'),
    limit(maxItems),
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => d.data() as LeaderboardEntry);
}
