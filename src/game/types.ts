export type FigType = 'tank' | 'plane' | 'heli' | 'man' | 'truck';
export type GameMode = 'ai' | 'two' | 'online';
export type PaperStyle = 'lined' | 'blank' | 'grid';
export type GamePhase = 'place' | 'play' | 'over';
export type PlayerSide = 'me' | 'ai';
export type PlacementWho = 'p1' | 'p2';
export type CampaignRef = number | 'd' | null;

export interface GameSettings {
  peek: number;
  reveal: number;
  n: number;
  max: number;
  paper: PaperStyle;
  fx: number;
  shots: number;
  speed: number;
  spread: number;
  hit: number;
  iq: number;
  auto: number;
  noOv: number;
  vol: number;
  pu: number;
  music: number;
  iconScale: number;
  bgOpacity: number;
  m?: GameMode;
  s?: number;
  g?: number;
  mu?: boolean;
}

export interface Figure {
  t: FigType;
  x: number;
  y: number;
  dead: number;
  c: number;
  sh?: number;
  ox?: number;
  oy?: number;
}

export interface PowerUpBag {
  d?: number;
  s?: number;
  c?: number;
  r?: number;
}

export interface CampaignProgress {
  u: number;
  s: number[];
}

export interface DailyProgress {
  k?: number;
  last?: number;
  streak?: number;
  best?: number;
}

export interface CampaignLevel {
  n: number;
  iq: number;
  st: 1 | 2;
  peek?: number;
  rv?: number;
  sp?: number;
}

export interface GameSnapshot {
  phase: GamePhase;
  mode: GameMode;
  stage: number;
  who: PlacementWho;
  turn: PlayerSide;
  sel: FigType;
  wins: [number, number];
  camp: CampaignRef;
  isDaily: boolean;
  lastWin: boolean;
  gfx: number;
  mute: boolean;
  busy: boolean;
  left: number;
  nf: number;
  curLen: number;
  counts: Record<FigType, number>;
  statusText: string;
  canPeek: boolean;
  canDoubleMissile: boolean;
  canShield: boolean;
  canClusterBomb: boolean;
  canRadar: boolean;
  puMode: 'shield' | 'cluster' | null;
  overText: string;
  overExtra: string;
  overButtonLabel: string;
  showOver: boolean;
  settings: GameSettings;
  progress: CampaignProgress;
  onlineRoomId: string | null;
  onlineRole: 'p1' | 'p2' | null;
  onlineStatus: 'waiting' | 'placing' | 'playing' | 'finished' | null;
  onlineMyReady: boolean;
  onlineLastShotId: string | null;
  onlineLastShotHit: boolean | null;
}

export const TYPES: ReadonlyArray<[FigType, string]> = [
  ['tank', 'تانک'],
  ['plane', 'هواپیما'],
  ['heli', 'هلیکوپتر'],
  ['man', 'سرباز'],
  ['truck', 'کامیون'],
];

export const DEFAULT_SETTINGS: GameSettings = {
  peek: 3,
  reveal: 2,
  n: 5,
  max: 2,
  paper: 'lined',
  fx: 1,
  shots: 1,
  speed: 1700,
  spread: 0,
  hit: 1,
  iq: 50,
  auto: 1,
  noOv: 1,
  vol: 1,
  pu: 1,
  music: 0.5,
  iconScale: 0.8,
  bgOpacity: 0.25,
};

export const LEVEL_NAMES: readonly string[] = [
  'تازه‌کار',
  'سرباز',
  'گروهبان',
  'فرمانده',
  'سرگرد',
  'سرهنگ',
  'ژنرال',
  'مارشال',
];

export const CAMPAIGN_LEVELS: readonly CampaignLevel[] = [
  {n: 3, iq: 10, st: 1},
  {n: 4, iq: 30, st: 1},
  {n: 5, iq: 45, st: 1},
  {n: 4, iq: 35, st: 2, peek: 4},
  {n: 5, iq: 50, st: 2},
  {n: 5, iq: 65, st: 2, sp: 14},
  {n: 6, iq: 80, st: 2, peek: 2.5, rv: 1.5, sp: 14},
  {n: 7, iq: 95, st: 2, peek: 2, rv: 1.5, sp: 20},
];

export const iqName = (v: number): string =>
  v < 20 ? 'مبتدی' : v < 45 ? 'معمولی' : v < 70 ? 'باهوش' : v < 90 ? 'حرفه‌ای' : 'نابغه';

export type SettingKey =
  | 'mode'
  | 'stage'
  | 'n'
  | 'max'
  | 'noOv'
  | 'shots'
  | 'speed'
  | 'spread'
  | 'hit'
  | 'peek'
  | 'auto'
  | 'reveal'
  | 'paper'
  | 'bgOpacity'
  | 'gfx'
  | 'iconScale'
  | 'fx'
  | 'vol'
  | 'music'
  | 'pu'
  | 'iq';

export interface SettingSchemaItem {
  key: SettingKey;
  label: string;
  type: 'sel' | 'num' | 'chk' | 'iq';
  options?: Array<[string | number, string]>;
  range?: [number, number, number];
  resetOnChange?: boolean;
}

export const SETTINGS_SCHEMA: SettingSchemaItem[] = [
  {
    key: 'mode',
    label: 'حالت بازی (از نو شروع می‌شود)',
    type: 'sel',
    options: [
      ['ai', 'یک‌نفره'],
      ['two', 'دو نفره روی یک دستگاه'],
    ],
    resetOnChange: true,
  },
  {
    key: 'stage',
    label: 'مرحله (از نو شروع می‌شود)',
    type: 'sel',
    options: [
      [1, '۱: همه‌چیز دیده می‌شود'],
      [2, '۲: چیدمان مخفی'],
    ],
    resetOnChange: true,
  },
  {key: 'n', label: 'تعداد شکل هر بازیکن', type: 'num', range: [1, 8, 1], resetOnChange: true},
  {key: 'max', label: 'حداکثر استفاده از هر نوع شکل', type: 'num', range: [1, 8, 1], resetOnChange: true},
  {key: 'noOv', label: 'جلوگیری از هم‌پوشانی شکل‌ها', type: 'chk'},
  {key: 'shots', label: 'تعداد تیر در هر نوبت', type: 'num', range: [1, 5, 1]},
  {key: 'speed', label: 'زمان پرواز موشک (میلی‌ثانیه)', type: 'num', range: [600, 4000, 100]},
  {key: 'spread', label: 'خطای تصادفی موشک (پیکسل)', type: 'num', range: [0, 80, 2]},
  {key: 'hit', label: 'اندازهٔ ناحیهٔ برخورد (ضریب)', type: 'num', range: [0.5, 2, 0.1]},
  {
    key: 'peek',
    label: 'مدت پیش‌نمایش صفحهٔ حریف (ثانیه، مرحلهٔ ۲)',
    type: 'num',
    range: [0.5, 10, 0.5],
  },
  {key: 'auto', label: 'پیش‌نمایش خودکار در شروع بازی', type: 'chk'},
  {key: 'reveal', label: 'نمایش نتیجهٔ شلیک (ثانیه، مرحلهٔ ۲)', type: 'num', range: [0.5, 10, 0.5]},
  {
    key: 'paper',
    label: 'نوع کاغذ',
    type: 'sel',
    options: [
      ['lined', 'خط‌دار'],
      ['blank', 'سفید'],
      ['grid', 'شطرنجی'],
    ],
  },
  {key: 'bgOpacity', label: 'رنگ و وضوح پس‌زمینه بیابان', type: 'num', range: [0, 1, 0.05]},
  {
    key: 'gfx',
    label: 'سبک شکل‌ها',
    type: 'sel',
    options: [
      [1, 'ویژه (جلوه‌دار)'],
      [0, 'ساده'],
    ],
  },
  {key: 'iconScale', label: 'اندازهٔ شکل‌ها (آیکن‌ها)', type: 'num', range: [0.45, 1.45, 0.05]},
  {key: 'fx', label: 'دود، آتش، انفجار و لرزش', type: 'chk'},
  {key: 'vol', label: 'بلندی صدا', type: 'num', range: [0, 1, 0.1]},
  {key: 'music', label: 'موسیقی و صدای محیط', type: 'num', range: [0, 1, 0.1]},
  {key: 'pu', label: 'قدرت‌های ویژه (موشک دوتایی، سپر، رادار)', type: 'chk'},
  {key: 'iq', label: 'ضریب هوش کامپیوتر', type: 'iq'},
];
