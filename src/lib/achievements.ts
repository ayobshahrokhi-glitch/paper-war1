import {CampaignProgress, DailyProgress} from '../game/types';
import {PlayerProfile} from './playerStats';

export interface AchievementDef {
  id: string;
  title: string;
  desc: string;
  icon: string;
}

export interface AchievementState {
  unlocked: Record<string, string>;
}

export interface MatchAchievementContext {
  profile: PlayerProfile;
  won: boolean;
  mode: string;
  stage: number;
  shots: number;
  lost: number;
  enemyLost: number;
  campaign: CampaignProgress;
  daily: DailyProgress;
  totalCampaignLevels: number;
}

const ACHIEVEMENTS_KEY = 'pw-achievements';

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  {
    id: 'first_win',
    title: 'اولین پیروزی',
    desc: 'نخستین برد خود را ثبت کنید',
    icon: '🥇',
  },
  {
    id: 'flawless',
    title: 'پیروزی بی‌تلفات',
    desc: 'بدون از دست دادن هیچ نیرویی برنده شوید',
    icon: '🛡️',
  },
  {
    id: 'sniper',
    title: 'تک‌تیرانداز',
    desc: 'با ۸ شلیک یا کمتر مسابقه را ببرید',
    icon: '🎯',
  },
  {
    id: 'streak_3',
    title: 'سه‌گانهٔ طلایی',
    desc: '۳ مسابقه را پشت سر هم ببرید',
    icon: '🔥',
  },
  {
    id: 'streak_5',
    title: 'شکست‌ناپذیر',
    desc: '۵ مسابقه را پشت سر هم ببرید',
    icon: '👑',
  },
  {
    id: 'veteran_10',
    title: 'کهنه‌کار میدان',
    desc: 'در مجموع ۱۰ پیروزی کسب کنید',
    icon: '🎖️',
  },
  {
    id: 'hidden_master',
    title: 'استاد مخفی‌کاری',
    desc: 'در مرحلهٔ ۲ (چیدمان مخفی) برنده شوید',
    icon: '🕵️',
  },
  {
    id: 'online_hero',
    title: 'قهرمان آنلاین',
    desc: 'یک مسابقهٔ دو نفرهٔ آنلاین را ببرید',
    icon: '🌐',
  },
  {
    id: 'daily_3',
    title: 'فرماندهٔ منظم',
    desc: '۳ روز پیاپی چالش روزانه را ببرید',
    icon: '📅',
  },
  {
    id: 'campaign_all',
    title: 'مارشال دفترچه',
    desc: 'تمام مراحل کمپین را با پیروزی به پایان برسانید',
    icon: '🏆',
  },
];

export function getAchievementState(): AchievementState {
  try {
    const raw = JSON.parse(localStorage.getItem(ACHIEVEMENTS_KEY) || '{}') as Partial<AchievementState>;
    const unlocked = raw && typeof raw.unlocked === 'object' && raw.unlocked !== null ? raw.unlocked : {};
    return {unlocked: {...unlocked}};
  } catch {
    return {unlocked: {}};
  }
}

function saveAchievementState(state: AchievementState): void {
  try {
    localStorage.setItem(ACHIEVEMENTS_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage errors
  }
}

export function getPlayerRankTitle(wins: number, unlockedCount: number): string {
  const power = wins + unlockedCount * 2;
  if (power >= 35) return 'مارشال';
  if (power >= 24) return 'ژنرال';
  if (power >= 15) return 'سرهنگ';
  if (power >= 8) return 'فرمانده';
  if (power >= 3) return 'گروهبان';
  return 'سرباز تازه‌کار';
}

export function evaluateAchievements(ctx: MatchAchievementContext): AchievementDef[] {
  const state = getAchievementState();
  const newlyUnlocked: AchievementDef[] = [];
  const nowIso = new Date().toISOString();

  const tryUnlock = (id: string, condition: boolean) => {
    if (!condition || state.unlocked[id]) return;
    const def = ACHIEVEMENTS.find((a) => a.id === id);
    if (!def) return;
    state.unlocked[id] = nowIso;
    newlyUnlocked.push(def);
  };

  tryUnlock('first_win', ctx.profile.wins >= 1);
  tryUnlock('flawless', ctx.won && ctx.lost === 0 && ctx.enemyLost > 0);
  tryUnlock('sniper', ctx.won && ctx.shots > 0 && ctx.shots <= 8);
  tryUnlock('streak_3', ctx.profile.bestStreak >= 3);
  tryUnlock('streak_5', ctx.profile.bestStreak >= 5);
  tryUnlock('veteran_10', ctx.profile.wins >= 10);
  tryUnlock('hidden_master', ctx.won && ctx.stage === 2);
  tryUnlock('online_hero', ctx.won && ctx.mode === 'online');
  tryUnlock('daily_3', (ctx.daily.streak || 0) >= 3);
  const completedAllCampaign =
    ctx.campaign.s.length >= ctx.totalCampaignLevels &&
    ctx.campaign.s.slice(0, ctx.totalCampaignLevels).every((stars) => (stars || 0) > 0);
  tryUnlock('campaign_all', completedAllCampaign);

  if (newlyUnlocked.length > 0) {
    saveAchievementState(state);
  }
  return newlyUnlocked;
}
