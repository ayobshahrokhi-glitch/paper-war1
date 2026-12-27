import {
  CAMPAIGN_LEVELS,
  CampaignProgress,
  CampaignRef,
  DailyProgress,
  DEFAULT_SETTINGS,
  FigType,
  Figure,
  GameMode,
  GamePhase,
  GameSettings,
  GameSnapshot,
  PlacementWho,
  PlayerSide,
  PowerUpBag,
  SettingKey,
  TYPES,
} from './types';
import {
  commitOnlineShot,
  OnlineFigure,
  OnlineRole,
  OnlineRoomDoc,
  OnlineShot,
  requestOnlineRematch,
  subscribeOnlineRoom,
  submitOnlinePlacement,
  updateOnlinePowerUp,
} from '../lib/onlineRooms';
import {evaluateAchievements} from '../lib/achievements';
import {recordCompletedMatch} from '../lib/playerStats';

const W = 400;
const H = 640;
const M = 320;

interface Mark {
  x: number;
  y: number;
  t: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  l: number;
  c: string;
  r?: number;
  g?: number;
  d?: number;
  sm?: number;
}

interface Ring {
  x: number;
  y: number;
  t: number;
  c: string;
  R: number;
  d: number;
  w?: number;
}

interface Bolt {
  x: number;
  y: number;
  t: number;
  a: number[];
}

interface MissileType {
  n: 'rocket' | 'dart' | 'shell' | 'comet' | 'heavy';
  tr: [string, string];
  ex: 'fire' | 'zap' | 'smoke' | 'firework' | 'wave';
  ap: number;
  sp: number;
}

interface Shot {
  side: PlayerSide;
  x0: number;
  y0: number;
  tx: number;
  ty: number;
  ay: number;
  t0: number;
  mt: MissileType;
  dur: number;
  onImpact?: () => void;
}

interface MusicNodes {
  g: GainNode;
  src: AudioBufferSourceNode;
  lf: OscillatorNode;
  iv: number;
}

const MT: MissileType[] = [
  {n: 'rocket', tr: ['#ccc', '#f39c12'], ex: 'fire', ap: 130, sp: 1},
  {n: 'dart', tr: ['#9be', '#fff'], ex: 'zap', ap: 80, sp: 0.75},
  {n: 'shell', tr: ['#888', '#555'], ex: 'smoke', ap: 190, sp: 1.2},
  {n: 'comet', tr: ['#f6e24a', '#e67e22'], ex: 'firework', ap: 150, sp: 0.95},
  {n: 'heavy', tr: ['#ddd', '#e74c3c'], ex: 'wave', ap: 115, sp: 1.15},
];

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const now = () => performance.now();
const rnd = Math.random;
const dayKey = (d = new Date()) =>
  d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();

function createSeededRng() {
  let a = dayKey();
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class PaperWarEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private onChange: (snapshot: GameSnapshot) => void;

  private AC: AudioContext | null = null;
  private mus: MusicNodes | null = null;
  private mute = false;

  private S: GameSettings = {...DEFAULT_SETTINGS};
  private prog: CampaignProgress = {u: 0, s: []};
  private dly: DailyProgress = {};

  private phase: GamePhase = 'place';
  private turn: PlayerSide = 'me';
  private sel: FigType = 'tank';
  private mine: Figure[] = [];
  private enemy: Figure[] = [];
  private marks: Mark[] = [];
  private parts: Particle[] = [];
  private rings: Ring[] = [];
  private bolts: Bolt[] = [];
  private shot: Shot | null = null;
  private busy = false;
  private lastHit: {x: number; y: number; n: number} | null = null;
  private overText = '';
  private overExtra = '';
  private showOver = false;
  private gfx = 1;
  private shk = 0;
  private mode: GameMode = 'ai';
  private who: PlacementWho = 'p1';
  private drag: Figure | null = null;
  private wins: [number, number] = [0, 0];
  private stage = 1;
  private rev = 0;
  private peekUntil = 0;
  private left = 1;
  private aiT: Array<{x: number; y: number}> = [];
  private pk: {me: number; ai: number} = {me: 0, ai: 0};
  private gid = 0;
  private camp: CampaignRef = null;
  private backup: {S: GameSettings; m: GameMode; s: number} | null = null;
  private lastWin = false;
  private pu: {me: PowerUpBag; ai: PowerUpBag} = {me: {}, ai: {}};
  private puMode: 'shield' | 'cluster' | null = null;
  private radarP: {x: number; y: number; t: number} | null = null;
  private myShots = 0;
  private matchRecorded = false;
  private newAchievements: Array<{id: string; title: string; icon: string}> = [];
  private lastMatchSummary: {shots: number; accuracy: number; score: number; streak: number} | null = null;
  private placeHistory: Array<{who: PlacementWho; figs: Figure[]}> = [];
  private dragStart: {x: number; y: number; prev: Figure[]} | null = null;
  private rng: () => number = Math.random;
  private lastMT = -1;

  private rafId = 0;
  private lastFrame = now();
  private timers = new Set<number>();
  private resetTimer: number | null = null;
  private destroyed = false;

  private onlineRoomId: string | null = null;
  private onlineRole: OnlineRole | null = null;
  private onlineRoom: OnlineRoomDoc | null = null;
  private onlineUnsub: (() => void) | null = null;
  private lastSeenShotId: string | null = null;
  private lastShotHit: boolean | null = null;
  private onlineMyReady = false;
  private onlineLoadedPlay = false;

  private spriteImgs: Record<string, HTMLImageElement> = {};
  private spriteDead: Record<string, HTMLCanvasElement> = {};
  private spriteReady: Record<string, boolean> = {};
  private desertBgImg: HTMLImageElement | null = null;
  private desertBgReady = false;

  constructor(canvas: HTMLCanvasElement, onChange: (snapshot: GameSnapshot) => void) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Canvas 2D context is not available');
    }
    this.ctx = context;
    this.onChange = onChange;

    this.canvas.width = W * 2;
    this.canvas.height = H * 2;

    this.preloadSprites();
    this.loadStorage();
    this.bindEvents();
    this.reset();
    this.lastFrame = now();
    this.loop();
  }

  private preloadSprites() {
    const names = [
      'tank',
      'tank_hull',
      'tank_turret',
      'plane',
      'heli',
      'heli_body',
      'man',
      'truck',
    ];
    for (const k of names) {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        this.spriteReady[k] = true;
        try {
          const off = document.createElement('canvas');
          off.width = img.naturalWidth || 256;
          off.height = img.naturalHeight || 256;
          const ox = off.getContext('2d');
          if (ox) {
            ox.drawImage(img, 0, 0, off.width, off.height);
            const id = ox.getImageData(0, 0, off.width, off.height);
            const d = id.data;
            for (let i = 0; i < d.length; i += 4) {
              if (d[i + 3] > 0) {
                const lum = (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) * 0.55;
                d[i] = lum + 6;
                d[i + 1] = lum + 4;
                d[i + 2] = lum + 4;
              }
            }
            ox.putImageData(id, 0, 0);
            this.spriteDead[k] = off;
          }
        } catch {
          // Fallback to normal sprite with reduced alpha if pixel read is restricted
        }
      };
      img.src = `./sprites/${k}.png`;
      this.spriteImgs[k] = img;
    }

    const bgImg = new Image();
    bgImg.decoding = 'async';
    bgImg.onload = () => {
      this.desertBgReady = true;
    };
    bgImg.src = './sprites/desert_bg.jpg';
    this.desertBgImg = bgImg;
  }

  private loadStorage() {
    try {
      const saved = JSON.parse(localStorage.getItem('pw-set') || '{}') as Partial<GameSettings>;
      Object.assign(this.S, saved);
      this.mode = saved.m === 'two' ? 'two' : 'ai';
      if (saved.s) this.stage = saved.s;
      if (saved.g != null) this.gfx = saved.g;
      if (saved.mu != null) this.mute = saved.mu;
    } catch {
      // Ignore storage errors
    }

    try {
      const p = JSON.parse(localStorage.getItem('pw-prog') || '{}') as Partial<CampaignProgress>;
      this.prog = {u: p.u ?? 0, s: Array.isArray(p.s) ? p.s : []};
    } catch {
      // Ignore storage errors
    }

    try {
      this.dly = JSON.parse(localStorage.getItem('pw-daily') || '{}') as DailyProgress;
    } catch {
      // Ignore storage errors
    }
  }

  private save() {
    if (this.camp != null) return;
    this.S.m = this.mode === 'online' ? 'ai' : this.mode;
    this.S.s = this.stage;
    this.S.g = this.gfx;
    this.S.mu = this.mute;
    try {
      localStorage.setItem('pw-set', JSON.stringify(this.S));
    } catch {
      // Ignore storage errors
    }
  }

  private saveProg() {
    try {
      localStorage.setItem('pw-prog', JSON.stringify(this.prog));
    } catch {
      // Ignore storage errors
    }
  }

  private trackTimeout(fn: () => void, ms: number) {
    const id = window.setTimeout(() => {
      this.timers.delete(id);
      if (!this.destroyed) fn();
    }, ms);
    this.timers.add(id);
    return id;
  }

  private later(fn: () => void, ms: number) {
    const g = this.gid;
    return this.trackTimeout(() => {
      if (g === this.gid) fn();
    }, ms);
  }

  private au() {
    try {
      if (!this.AC) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
        this.AC = new AudioCtx();
      }
      if (this.AC.state === 'suspended') {
        void this.AC.resume();
      }
    } catch {
      // Ignore audio init errors
    }
  }

  private tone(f: number, d: number, ty: OscillatorType = 'sine', v = 0.2, f2?: number) {
    const vol = v * this.S.vol;
    if (this.mute || !this.AC || vol < 0.003) return;
    const t = this.AC.currentTime;
    const o = this.AC.createOscillator();
    const g = this.AC.createGain();
    o.type = ty;
    o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + d);
    o.connect(g);
    g.connect(this.AC.destination);
    o.start();
    o.stop(t + d);
  }

  private noise(d: number, fq: number, v = 0.3) {
    const vol = v * this.S.vol;
    if (this.mute || !this.AC || vol < 0.003) return;
    const n = Math.floor(this.AC.sampleRate * d);
    const b = this.AC.createBuffer(1, n, this.AC.sampleRate);
    const a = b.getChannelData(0);
    for (let i = 0; i < n; i++) {
      a[i] = (Math.random() * 2 - 1) * (1 - i / n);
    }
    const s = this.AC.createBufferSource();
    s.buffer = b;
    const f = this.AC.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = fq;
    const g = this.AC.createGain();
    g.gain.value = vol;
    s.connect(f);
    f.connect(g);
    g.connect(this.AC.destination);
    s.start();
  }

  private bandNoise(
    d: number,
    fStart: number,
    fEnd: number,
    q: number,
    v = 0.25,
    delay = 0,
    attack = 0.008,
  ) {
    const vol = v * this.S.vol;
    if (this.mute || !this.AC || vol < 0.003) return;
    const t0 = this.AC.currentTime + delay;
    const n = Math.max(1, Math.floor(this.AC.sampleRate * d));
    const b = this.AC.createBuffer(1, n, this.AC.sampleRate);
    const a = b.getChannelData(0);
    for (let i = 0; i < n; i++) {
      a[i] = Math.random() * 2 - 1;
    }
    const s = this.AC.createBufferSource();
    s.buffer = b;
    const f = this.AC.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = q;
    f.frequency.setValueAtTime(Math.max(40, fStart), t0);
    if (fEnd !== fStart) {
      f.frequency.exponentialRampToValueAtTime(Math.max(40, fEnd), t0 + d);
    }
    const g = this.AC.createGain();
    g.gain.setValueAtTime(0.0008, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + Math.min(attack, d * 0.4));
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + d);
    s.connect(f);
    f.connect(g);
    g.connect(this.AC.destination);
    s.start(t0);
    s.stop(t0 + d + 0.02);
  }

  private paperFlick(v = 0.22, pitchMul = 1) {
    // Crisp tactile finger-flick / pencil tap on taut notebook paper
    this.bandNoise(0.075, 1900 * pitchMul, 920 * pitchMul, 1.8, v, 0, 0.004);
    this.tone(240 * pitchMul, 0.055, 'triangle', v * 0.42, 95 * pitchMul);
  }

  private paperWhoosh(d = 0.55, v = 0.16, pitchMul = 1) {
    // Airy sheet-of-paper glide during missile launch
    this.bandNoise(d, 460 * pitchMul, 1950 * pitchMul, 1.35, v, 0.01, Math.min(0.11, d * 0.28));
    this.bandNoise(d * 0.65, 2200 * pitchMul, 740 * pitchMul, 0.9, v * 0.45, d * 0.3, 0.05);
  }

  private paperTear(d = 0.34, v = 0.3, heavy = false) {
    // Authentic notebook paper rip with irregular jagged fiber crackles
    const vol = v * this.S.vol;
    if (this.mute || !this.AC || vol < 0.003) return;
    const t0 = this.AC.currentTime;
    const n = Math.max(1, Math.floor(this.AC.sampleRate * d));
    const b = this.AC.createBuffer(1, n, this.AC.sampleRate);
    const a = b.getChannelData(0);
    let burstEnv = 1;
    for (let i = 0; i < n; i++) {
      if (i % 190 === 0) burstEnv = 0.32 + Math.random() * 0.95;
      const p = i / n;
      const env = Math.sin(Math.min(1, p * 6) * (Math.PI / 2)) * Math.pow(1 - p, 0.72);
      a[i] = (Math.random() * 2 - 1) * burstEnv * env;
    }
    const s = this.AC.createBufferSource();
    s.buffer = b;
    const hp = this.AC.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(heavy ? 1100 : 1550, t0);
    const bp = this.AC.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = heavy ? 1.1 : 1.7;
    bp.frequency.setValueAtTime(heavy ? 2400 : 3200, t0);
    bp.frequency.exponentialRampToValueAtTime(heavy ? 1350 : 1950, t0 + d);
    const g = this.AC.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + d);
    s.connect(hp);
    hp.connect(bp);
    bp.connect(g);
    g.connect(this.AC.destination);
    s.start(t0);
    s.stop(t0 + d + 0.02);
  }

  private paperCrinkle(v = 0.2, bursts = 3) {
    // Quick crumpling paper puffs for misses and secondary debris
    for (let i = 0; i < bursts; i++) {
      const f = 1400 + Math.random() * 2200;
      this.bandNoise(0.07 + Math.random() * 0.05, f, f * 0.65, 2.2, v * (0.65 + Math.random() * 0.4), i * 0.045, 0.006);
    }
  }

  private explosionBoom(power = 1, v = 0.48) {
    // Deep punchy explosion: sub-bass thump + swept rumble + crisp debris crack
    const d = 0.55 + power * 0.45;
    this.tone(118 + power * 18, 0.34 + power * 0.2, 'sine', v * 0.82, 24);
    this.tone(72, 0.48 + power * 0.25, 'triangle', v * 0.42, 22);
    this.bandNoise(d, 380 + power * 160, 82, 0.65, v * 0.9, 0, 0.008);
    this.bandNoise(0.24 + power * 0.14, 2400, 680, 1.0, v * 0.45, 0.012, 0.005);
    this.noise(d * 0.9, 520 + power * 260, v * 0.72);
  }

  private sfxPut() {
    this.paperFlick(0.22, 1.15);
    this.tone(420, 0.045, 'triangle', 0.07, 290);
  }

  private sfxWin() {
    [523, 659, 784, 1047].forEach((f, i) =>
      this.trackTimeout(() => this.tone(f, 0.3, 'square', 0.15), i * 140),
    );
  }

  private sfxLose() {
    [300, 250, 200, 150].forEach((f, i) =>
      this.trackTimeout(() => this.tone(f, 0.35, 'sawtooth', 0.15), i * 200),
    );
  }

  private startMusic() {
    if (!this.AC) return;
    const g = this.AC.createGain();
    g.connect(this.AC.destination);
    const n = this.AC.sampleRate * 2;
    const b = this.AC.createBuffer(1, n, this.AC.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;

    const src = this.AC.createBufferSource();
    src.buffer = b;
    src.loop = true;

    const f = this.AC.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 500;
    f.Q.value = 0.6;

    const lf = this.AC.createOscillator();
    const lg = this.AC.createGain();
    lf.frequency.value = 0.15;
    lg.gain.value = 300;
    lf.connect(lg);
    lg.connect(f.frequency);
    lf.start();

    const wg = this.AC.createGain();
    wg.gain.value = 0.6;
    src.connect(f);
    f.connect(wg);
    wg.connect(g);
    src.start();

    const sc = [196, 220, 261.6, 293.7, 329.6, 392];
    const sq = [0, 2, 4, 2, 1, 3, 5, 3];
    let i = 0;
    const iv = window.setInterval(() => {
      if (!this.AC || this.destroyed) return;
      const o = this.AC.createOscillator();
      const e = this.AC.createGain();
      const t = this.AC.currentTime;
      o.type = 'triangle';
      o.frequency.value = sc[sq[i % 8]] * (i % 16 > 7 ? 1.5 : 1);
      e.gain.setValueAtTime(0.5, t);
      e.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
      o.connect(e);
      e.connect(g);
      o.start();
      o.stop(t + 0.75);
      i++;
    }, 420);

    this.mus = {g, src, lf, iv};
  }

  private stopMusic() {
    if (!this.mus) return;
    window.clearInterval(this.mus.iv);
    try {
      this.mus.src.stop();
      this.mus.lf.stop();
      this.mus.g.disconnect();
    } catch {
      // Ignore already stopped audio nodes
    }
    this.mus = null;
  }

  private syncMusic() {
    const on = this.S.music > 0 && !this.mute && !!this.AC && this.AC.state === 'running';
    if (on && !this.mus) this.startMusic();
    else if (!on && this.mus) this.stopMusic();
    if (this.mus) this.mus.g.gain.value = 0.07 * this.S.music;
  }

  private NF() {
    return Math.min(this.S.n, TYPES.length * this.S.max);
  }

  private cur() {
    return this.who === 'p1' ? this.mine : this.enemy;
  }

  private area(): [number, number] {
    return this.who === 'p1' ? [M + 40, H - 40] : [40, M - 40];
  }

  private iconScale(): number {
    return clamp(this.S.iconScale ?? DEFAULT_SETTINGS.iconScale, 0.45, 1.45);
  }

  private bgOpacity(): number {
    return clamp(this.S.bgOpacity ?? DEFAULT_SETTINGS.bgOpacity, 0, 1);
  }

  private free(L: Figure[], x: number, y: number, ex?: Figure) {
    const sc = clamp(this.iconScale(), 0.55, 1.12);
    return (
      !this.S.noOv ||
      L.every((f) => f === ex || Math.abs(f.x - x) >= 80 * sc || Math.abs(f.y - y) >= 56 * sc)
    );
  }

  private cnt(k: FigType) {
    return this.cur().filter((f) => f.t === k).length;
  }

  private isD() {
    return this.camp === 'd';
  }

  private scatter(arr: Figure[], y0: number, y1: number) {
    for (let g = 0; g < 30 && arr.length < this.NF(); g++) {
      arr.length = 0;
      const pool: FigType[] = [];
      TYPES.forEach(([k]) => {
        for (let i = 0; i < this.S.max; i++) pool.push(k);
      });
      pool.sort(() => this.rng() - 0.5);
      for (const k of pool) {
        if (arr.length >= this.NF()) break;
        for (let i = 0; i < 60; i++) {
          const x = 55 + this.rng() * 290;
          const y = y0 + 45 + this.rng() * (y1 - y0 - 90);
          if (this.free(arr, x, y)) {
            arr.push({t: k, x, y, dead: 0, c: 0});
            break;
          }
        }
      }
    }
  }

  public reset() {
    this.phase = 'place';
    this.who = 'p1';
    this.turn = 'me';
    this.sel = 'tank';
    this.mine = [];
    this.enemy = [];
    this.marks = [];
    this.parts = [];
    this.rings = [];
    this.shot = null;
    this.busy = false;
    this.lastHit = null;
    this.overText = '';
    this.overExtra = '';
    this.showOver = false;
    this.drag = null;
    this.pk = {me: 0, ai: 0};
    this.gid++;
    this.bolts = [];
    this.rev = 0;
    this.peekUntil = 0;
    this.left = this.S.shots;
    this.aiT = [];
    this.pu = this.S.pu
      ? {me: {d: 1, s: 1, c: 1, r: 1}, ai: {d: 1, s: 1, c: 1, r: 1}}
      : {me: {}, ai: {}};
    this.puMode = null;
    this.radarP = null;
    this.myShots = 0;
    this.matchRecorded = false;
    this.newAchievements = [];
    this.lastMatchSummary = null;
    this.placeHistory = [];
    this.dragStart = null;

    if (this.mode === 'ai') {
      if (this.isD()) this.rng = createSeededRng();
      this.scatter(this.enemy, 0, M);
      if (this.S.pu && this.S.iq >= 50 && this.enemy.length) {
        this.enemy[Math.floor(this.rng() * this.enemy.length)].sh = 1;
      }
      this.rng = Math.random;
    }

    this.emitSnapshot();
  }

  private emitSnapshot() {
    this.save();
    this.syncMusic();

    const two = this.mode === 'two';
    const online = this.mode === 'online';
    const L = this.cur();

    if (this.phase === 'place' && this.cnt(this.sel) >= this.S.max) {
      const nextType = TYPES.find(([k]) => this.cnt(k) < this.S.max);
      if (nextType) this.sel = nextType[0];
    }

    const counts: Record<FigType, number> = {
      tank: this.cnt('tank'),
      plane: this.cnt('plane'),
      heli: this.cnt('heli'),
      man: this.cnt('man'),
      truck: this.cnt('truck'),
    };

    let statusText = '';
    const hum = two || this.turn === 'me';

    if (online && this.onlineRoom) {
      if (this.onlineRoom.status === 'waiting') {
        statusText = `منتظر حریف… کد اتاق: ${this.onlineRoom.roomId}`;
      } else if (this.phase === 'place' && this.onlineMyReady) {
        statusText = 'منتظر چیدمان حریف…';
      } else if (this.phase === 'place') {
        statusText =
          L.length < this.NF()
            ? `شکل بگذار (${L.length}/${this.NF()}، حداکثر ${this.S.max})`
            : 'آماده‌ای! روی «شروع بازی» بزن';
      } else if (this.phase === 'play') {
        if (this.puMode === 'shield') {
          statusText = 'روی یک شکل خودت بزن تا سپر بگیرد';
        } else if (this.puMode === 'cluster') {
          statusText = 'هدف بمب خوشه‌ای (۳ انفجار) را بزن';
        } else if (this.busy) {
          statusText = now() < this.rev ? `نتیجهٔ شلیک (${this.S.reveal} ثانیه)…` : 'موشک در پرواز است…';
        } else if (this.turn !== 'me') {
          statusText = 'نوبت حریف…';
        } else if (this.stage === 2 && !this.pk.me) {
          statusText = `مشاهدهٔ حریف (${this.S.peek} ثانیه)`;
        } else if (this.stage === 2 && now() < this.peekUntil) {
          statusText = 'به صفحهٔ حریف نگاه کن…';
        } else {
          statusText = (this.left > 1 ? `[${this.left} تیر] ` : '') + 'نوبت تو: روی کاغذ خودت بزن';
        }
      }
    } else if (this.phase === 'place') {
      const whoLabel = two ? `بازیکن ${this.who === 'p1' ? '۱' : '۲'}: ` : '';
      statusText =
        whoLabel +
        (L.length < this.NF()
          ? `شکل بگذار (${L.length}/${this.NF()}، حداکثر ${this.S.max})`
          : 'آماده‌ای! با کشیدن جابه‌جا کن');
    } else if (this.phase === 'play') {
      const hint = 'روی کاغذ خودت بزن';
      const pn =
        (two ? (this.turn === 'me' ? 'نوبت بازیکن ۱: ' : 'نوبت بازیکن ۲: ') : 'نوبت تو: ') +
        (this.S.shots > 1 ? `[${this.left} تیر] ` : '');

      if (this.puMode === 'shield') {
        statusText = 'روی یک شکل خودت بزن تا سپر بگیرد';
      } else if (this.puMode === 'cluster') {
        statusText = 'هدف بمب خوشه‌ای (۳ انفجار) را بزن';
      } else if (this.busy) {
        statusText =
          now() < this.rev
            ? `نتیجهٔ شلیک (${this.S.reveal} ثانیه)…`
            : 'موشک در پرواز است…';
      } else if (!hum) {
        statusText = 'حریف شلیک می‌کند…';
      } else if (this.stage === 2 && !this.pk[this.turn]) {
        statusText = pn + `مشاهدهٔ حریف (${this.S.peek} ثانیه)`;
      } else if (this.stage === 2 && now() < this.peekUntil) {
        statusText = pn + 'به صفحهٔ حریف نگاه کن…';
      } else if (this.stage === 2) {
        statusText = pn + 'از حافظه شلیک کن؛ ' + hint;
      } else {
        statusText = pn + hint;
      }
    }

    const q = this.pu[this.turn];
    const canAct = online
      ? this.phase === 'play' && this.turn === 'me' && !this.busy
      : this.phase === 'play' && hum && !this.busy;
    const overButtonLabel = online
      ? 'بازی دوباره'
      : this.isD()
        ? this.lastWin
          ? 'بستن'
          : 'تلاش دوباره'
        : this.camp != null
          ? this.lastWin
            ? (this.camp as number) < CAMPAIGN_LEVELS.length - 1
              ? 'مرحلهٔ بعد'
              : 'پایان کمپین 🏁'
            : 'تلاش دوباره'
          : 'بازی دوباره';

    this.onChange({
      phase: this.phase,
      mode: this.mode,
      stage: this.stage,
      who: this.who,
      turn: this.turn,
      sel: this.sel,
      wins: [this.wins[0], this.wins[1]],
      camp: this.camp,
      isDaily: this.isD(),
      lastWin: this.lastWin,
      gfx: this.gfx,
      mute: this.mute,
      busy: this.busy,
      left: this.left,
      nf: this.NF(),
      curLen: L.length,
      canUndo: this.placeHistory.some((h) => h.who === this.who) || L.length > 0,
      counts,
      statusText,
      canPeek: canAct && this.stage === 2 && !this.pk[this.turn],
      canDoubleMissile: canAct && !!this.S.pu && !!q.d && this.left === this.S.shots,
      canShield: canAct && !!this.S.pu && !!q.s,
      canClusterBomb: canAct && !!this.S.pu && !!q.c && this.left > 0,
      canRadar: false,
      puMode: this.puMode,
      overText: this.overText,
      overExtra: this.overExtra,
      overButtonLabel,
      showOver: this.showOver,
      newAchievements: this.newAchievements,
      lastMatchSummary: this.lastMatchSummary,
      settings: {...this.S},
      progress: {u: this.prog.u, s: [...this.prog.s]},
      onlineRoomId: this.onlineRoomId,
      onlineRole: this.onlineRole,
      onlineStatus: this.onlineRoom?.status ?? null,
      onlineMyReady: this.onlineMyReady,
      onlineLastShotId: this.lastSeenShotId,
      onlineLastShotHit: this.lastShotHit,
    });
  }

  public enterOnlineRoom(roomId: string, role: OnlineRole, initialRoom?: OnlineRoomDoc) {
    this.onlineUnsub?.();
    this.onlineRoomId = roomId;
    this.onlineRole = role;
    this.onlineMyReady = false;
    this.onlineLoadedPlay = false;
    this.lastSeenShotId = null;
    this.mode = 'online';
    this.camp = null;
    this.who = 'p1';
    this.wins = [0, 0];
    this.reset();

    if (initialRoom) {
      this.applyOnlineRoom(initialRoom);
    }

    this.onlineUnsub = subscribeOnlineRoom(
      roomId,
      (room) => this.applyOnlineRoom(room),
      (err) => {
        console.error('Online room error:', err);
      },
    );
  }

  public leaveOnlineRoom() {
    this.onlineUnsub?.();
    this.onlineUnsub = null;
    this.onlineRoomId = null;
    this.onlineRole = null;
    this.onlineRoom = null;
    this.onlineMyReady = false;
    this.onlineLoadedPlay = false;
    this.lastSeenShotId = null;
    this.lastShotHit = null;
    this.mode = 'ai';
    this.wins = [0, 0];
    this.reset();
  }

  private applyOnlineRoom(room: OnlineRoomDoc) {
    const role = this.onlineRole;
    if (!role) return;

    this.onlineRoom = room;
    this.stage = room.stage;
    this.S.n = room.n;
    this.S.max = room.maxPerType;
    this.wins = role === 'p1' ? [room.winsP1, room.winsP2] : [room.winsP2, room.winsP1];

    const myReady = role === 'p1' ? room.p1Ready : room.p2Ready;
    this.onlineMyReady = myReady;
    const myPu = role === 'p1' ? room.p1Pu : room.p2Pu;
    this.pu.me = {
      d: myPu.d ? 1 : 0,
      s: myPu.s ? 1 : 0,
      c: myPu.c === false ? 0 : 1,
    };

    if (room.status === 'waiting') {
      this.phase = 'place';
      this.onlineLoadedPlay = false;
      this.emitSnapshot();
      return;
    }

    if (room.status === 'placing') {
      if (this.phase !== 'place' || this.onlineLoadedPlay) {
        this.onlineLoadedPlay = false;
        this.lastSeenShotId = null;
        this.phase = 'place';
        this.showOver = false;
        this.overText = '';
        this.overExtra = '';
        this.marks = [];
        this.parts = [];
        this.rings = [];
        this.bolts = [];
        this.shot = null;
        this.busy = false;
        this.pk = {me: 0, ai: 0};
        if (!myReady) {
          this.mine = [];
          this.enemy = [];
        }
      }
      this.emitSnapshot();
      return;
    }

    if (room.status === 'playing' || room.status === 'finished') {
      const myRaw = role === 'p1' ? room.p1Figures : room.p2Figures;
      const opRaw = role === 'p1' ? room.p2Figures : room.p1Figures;

      const isNewShot = Boolean(room.lastShot && room.lastShot.id !== this.lastSeenShotId);
      const isFirstSync =
        isNewShot && this.lastSeenShotId === null && room.lastShot?.by === role;
      const isNewRemoteShot = Boolean(
        isNewShot && !isFirstSync && room.lastShot && room.lastShot.by !== role,
      );

      if (!this.onlineLoadedPlay) {
        this.onlineLoadedPlay = true;
        this.matchRecorded = false;
        this.phase = 'play';
        this.showOver = false;
        this.overText = '';
        this.mine = myRaw.map((f) => ({t: f.t, x: f.x, y: f.y, dead: f.dead, c: f.dead ? now() : 0, sh: f.sh}));
        this.enemy = opRaw.map((f) => ({
          t: f.t,
          x: f.x,
          y: 2 * M - f.y,
          dead: f.dead,
          c: f.dead ? now() : 0,
          sh: f.sh,
        }));
      } else if (!isNewRemoteShot && !this.busy) {
        // Only sync death/shield states when no missile is currently flying
        this.syncOnlineFigures(myRaw, opRaw);
      }

      if (isNewShot && room.lastShot) {
        this.lastSeenShotId = room.lastShot.id;
        if (isNewRemoteShot) {
          this.playRemoteOnlineShot(room.lastShot, room, myRaw, opRaw);
          return;
        }
        this.lastShotHit = !!room.lastShot.hit;
      }

      if (!this.busy) {
        this.turn = room.turn === role ? 'me' : 'ai';
        this.left = room.shotsLeft || 1;
        if (room.status === 'finished') {
          const iWon = room.winner === role;
          this.end(iWon ? 'برنده شدی! 🎉' : 'باختی… 💥', iWon);
          return;
        }
      }
      this.emitSnapshot();
    }
  }

  private syncOnlineFigures(myRaw: OnlineFigure[], opRaw: OnlineFigure[]) {
    myRaw.forEach((f, idx) => {
      if (this.mine[idx]) {
        this.mine[idx].sh = f.sh;
        if (f.dead && !this.mine[idx].dead) {
          this.mine[idx].dead = 1;
          this.mine[idx].c = now();
        }
      }
    });
    opRaw.forEach((f, idx) => {
      if (this.enemy[idx]) {
        this.enemy[idx].sh = f.sh;
        if (f.dead && !this.enemy[idx].dead) {
          this.enemy[idx].dead = 1;
          this.enemy[idx].c = now();
        }
      }
    });
  }

  private playRemoteOnlineShot(
    remote: OnlineShot,
    room: OnlineRoomDoc,
    myRaw: OnlineFigure[],
    opRaw: OnlineFigure[],
  ) {
    const role = this.onlineRole;
    if (!role) return;
    this.busy = true;
    const mt = MT.find((m) => m.n === remote.mt) || MT[0];
    const dur = this.S.speed * mt.sp;

    // Mirror shot vertically so opponent fires from top half toward player's bottom half
    const x0 = remote.x;
    const y0 = 2 * M - remote.y;
    const tx = remote.tx;
    const ty = 2 * M - remote.ty;
    const ay = Math.min(ty + mt.ap, H + 25);

    this.marks.push({x: x0, y: y0, t: now()});

    let resolved = false;
    const resolveImpact = () => {
      if (resolved || this.destroyed) return;
      resolved = true;
      this.shot = null;
      this.lastShotHit = !!remote.hit;

      // Apply target cross-out & shield break strictly at missile impact
      this.syncOnlineFigures(myRaw, opRaw);

      this.marks.push({x: tx, y: ty, t: now()});
      if (remote.shieldBreak) {
        this.burst(tx, ty, 18, ['#6cf', '#fff', '#8af'], 150);
        this.tone(900, 0.3, 'square', 0.15, 300);
      }
      try {
        if (navigator.vibrate && !this.mute) {
          navigator.vibrate(remote.hit ? [60, 30, 60] : 15);
        }
      } catch {
        // Ignore vibration failures
      }
      this.playExplosion(mt.ex, tx, ty, remote.hit);

      const finish = () => {
        this.busy = false;
        this.turn = room.turn === role ? 'me' : 'ai';
        this.left = room.shotsLeft || 1;
        if (room.status === 'finished') {
          const iWon = room.winner === role;
          this.end(iWon ? 'برنده شدی! 🎉' : 'باختی… 💥', iWon);
        } else {
          this.emitSnapshot();
        }
      };

      if (this.stage === 2) {
        this.rev = now() + this.S.reveal * 1000;
        this.emitSnapshot();
        this.later(finish, this.S.reveal * 1000);
      } else {
        finish();
      }
    };

    this.shot = {side: 'ai', x0, y0, tx, ty, ay, t0: now(), mt, dur, onImpact: resolveImpact};
    this.playLaunch(mt.n);
    this.emitSnapshot();

    // Fallback timer only in case rAF is paused while tab/app is backgrounded
    this.later(resolveImpact, dur + 250);
  }

  public setMode(m: GameMode) {
    if (this.mode !== m) {
      this.mode = m;
      this.wins = [0, 0];
      this.reset();
    }
  }

  public setStage(st: number) {
    if (this.stage !== st) {
      this.stage = st;
      this.reset();
    }
  }

  public selectType(k: FigType) {
    this.sel = k;
    this.emitSnapshot();
  }

  private cloneFigs(list: Figure[]): Figure[] {
    return list.map((f) => ({t: f.t, x: f.x, y: f.y, dead: f.dead, c: f.c, sh: f.sh}));
  }

  private pushPlaceHistory() {
    this.placeHistory.push({who: this.who, figs: this.cloneFigs(this.cur())});
    if (this.placeHistory.length > 30) this.placeHistory.shift();
  }

  public randomizePlacement() {
    this.pushPlaceHistory();
    if (this.who === 'p1') this.scatter(this.mine, M, H);
    else this.scatter(this.enemy, 0, M);
    this.sfxPut();
    this.emitSnapshot();
  }

  public undoPlacement() {
    for (let i = this.placeHistory.length - 1; i >= 0; i--) {
      if (this.placeHistory[i].who === this.who) {
        const entry = this.placeHistory.splice(i, 1)[0];
        if (this.who === 'p1') this.mine = this.cloneFigs(entry.figs);
        else this.enemy = this.cloneFigs(entry.figs);
        this.sfxPut();
        this.emitSnapshot();
        return;
      }
    }
    if (this.cur().length > 0) {
      this.cur().pop();
      this.sfxPut();
      this.emitSnapshot();
    }
  }

  public clearPlacement() {
    if (this.cur().length === 0) return;
    this.pushPlaceHistory();
    this.cur().length = 0;
    this.sfxPut();
    this.emitSnapshot();
  }

  public confirmPlacement() {
    if (this.cur().length < this.NF()) return;
    this.au();
    if (this.mode === 'online') {
      if (!this.onlineRoomId || !this.onlineRole || !this.onlineRoom || this.onlineMyReady) return;
      if (this.onlineRoom.status !== 'placing') return;
      this.onlineMyReady = true;
      const figs: OnlineFigure[] = this.mine.map((f) => ({
        t: f.t,
        x: Math.round(f.x),
        y: Math.round(f.y),
        dead: 0,
        sh: f.sh ? 1 : 0,
      }));
      const otherReady = this.onlineRole === 'p1' ? this.onlineRoom.p2Ready : this.onlineRoom.p1Ready;
      void submitOnlinePlacement(this.onlineRoomId, this.onlineRole, figs, otherReady);
      this.emitSnapshot();
      return;
    }
    if (this.mode === 'two' && this.who === 'p1') {
      this.who = 'p2';
      this.sel = 'tank';
    } else {
      this.phase = 'play';
      this.turn = 'me';
      this.left = this.S.shots;
      if (this.mode === 'ai' && this.stage === 2 && this.S.auto) {
        this.later(() => this.startPeek(), 400);
      }
    }
    this.emitSnapshot();
  }

  public startPeek() {
    if (this.pk[this.turn] || this.busy || this.phase !== 'play' || this.stage !== 2) return;
    this.au();
    this.pk[this.turn] = 1;
    this.peekUntil = now() + this.S.peek * 1000;
    this.emitSnapshot();
    this.later(() => this.emitSnapshot(), this.S.peek * 1000 + 50);
  }

  public useDoubleMissile() {
    const q = this.pu[this.turn];
    if (!q.d || this.left !== this.S.shots || this.busy) return;
    q.d = 0;
    this.left++;
    if (this.mode === 'online' && this.onlineRoomId && this.onlineRole) {
      void updateOnlinePowerUp(
        this.onlineRoomId,
        this.onlineRole,
        {d: false, s: !!q.s, c: !!q.c},
        this.left,
      );
    }
    this.emitSnapshot();
  }

  public useShield() {
    const q = this.pu[this.turn];
    if (!q.s || this.busy) return;
    q.s = 0;
    const L = this.turn === 'me' ? this.mine : this.enemy;
    const alive = L.filter((f) => !f.dead && !f.sh);
    if (!alive.length) {
      if (this.mode === 'online' && this.onlineRoomId && this.onlineRole) {
        void updateOnlinePowerUp(this.onlineRoomId, this.onlineRole, {
          d: !!q.d,
          s: false,
          c: !!q.c,
        });
      }
      this.emitSnapshot();
      return;
    }
    const ownVis = this.stage === 1 || this.mode === 'ai' || this.mode === 'online';
    if (ownVis) {
      this.puMode = 'shield';
    } else {
      alive[Math.floor(rnd() * alive.length)].sh = 1;
      this.sfxPut();
    }
    this.emitSnapshot();
  }

  public useClusterBomb() {
    const q = this.pu[this.turn];
    if (!q.c || this.busy) return;
    q.c = 0;
    this.puMode = 'cluster';
    if (this.mode === 'online' && this.onlineRoomId && this.onlineRole) {
      void updateOnlinePowerUp(this.onlineRoomId, this.onlineRole, {
        d: !!q.d,
        s: !!q.s,
        c: false,
      });
    }
    this.emitSnapshot();
  }

  public useRadar() {
    const q = this.pu[this.turn];
    if (!q.r || this.stage !== 2 || this.busy) return;
    q.r = 0;
    const L = this.turn === 'me' ? this.enemy : this.mine;
    const alive = L.filter((f) => !f.dead);
    if (alive.length) {
      const f = alive[Math.floor(rnd() * alive.length)];
      this.radarP = {x: f.x, y: f.y, t: now()};
      this.tone(1200, 0.2, 'sine', 0.2, 1600);
      this.trackTimeout(() => this.tone(1500, 0.2, 'sine', 0.2, 1900), 220);
    }
    this.emitSnapshot();
  }

  public toggleGfx() {
    this.gfx = 1 - this.gfx;
    this.emitSnapshot();
  }

  public toggleMute() {
    this.au();
    this.mute = !this.mute;
    this.emitSnapshot();
  }

  public startLevel(i: number) {
    if (this.camp == null) {
      this.backup = {S: {...this.S}, m: this.mode, s: this.stage};
    }
    this.camp = i;
    const c = CAMPAIGN_LEVELS[i];
    Object.assign(this.S, {
      n: c.n,
      iq: c.iq,
      peek: c.peek || 3,
      reveal: c.rv || 2,
      spread: c.sp || 0,
      shots: 1,
      auto: 1,
      max: 2,
      noOv: 1,
      hit: 1,
    });
    this.mode = 'ai';
    this.stage = c.st;
    this.wins = [0, 0];
    this.reset();
  }

  public startDaily() {
    if (this.camp == null) {
      this.backup = {S: {...this.S}, m: this.mode, s: this.stage};
    }
    this.camp = 'd';
    Object.assign(this.S, {
      n: 6,
      iq: 70,
      peek: 3,
      reveal: 2,
      spread: 0,
      shots: 1,
      auto: 1,
      max: 2,
      noOv: 1,
      hit: 1,
    });
    this.mode = 'ai';
    this.stage = 2;
    this.wins = [0, 0];
    this.reset();
  }

  public exitCamp() {
    if (this.camp == null || !this.backup) return;
    Object.assign(this.S, this.backup.S);
    this.mode = this.backup.m;
    this.stage = this.backup.s;
    this.camp = null;
    this.backup = null;
    this.wins = [0, 0];
    this.reset();
  }

  public again() {
    if (this.mode === 'online' && this.onlineRoomId) {
      void requestOnlineRematch(this.onlineRoomId);
      return;
    }
    if (this.camp == null) {
      this.reset();
      return;
    }
    if (this.isD()) {
      if (this.lastWin) this.exitCamp();
      else this.startDaily();
      return;
    }
    if (this.lastWin && (this.camp as number) < CAMPAIGN_LEVELS.length - 1) {
      this.startLevel((this.camp as number) + 1);
    } else if (this.lastWin) {
      this.exitCamp();
    } else {
      this.startLevel(this.camp as number);
    }
  }

  public updateSetting(key: SettingKey, value: string | number, resetOnChange = false) {
    let changed = false;
    if (key === 'mode') {
      const m = value as GameMode;
      changed = this.mode !== m;
      this.mode = m;
      if (changed) this.wins = [0, 0];
    } else if (key === 'stage') {
      const st = Number(value);
      changed = this.stage !== st;
      this.stage = st;
    } else if (key === 'gfx') {
      this.gfx = Number(value);
    } else {
      const curVal = this.S[key];
      changed = curVal !== value;
      (this.S as unknown as Record<string, string | number>)[key] = value;
    }

    if (resetOnChange && changed) {
      if (this.resetTimer != null) window.clearTimeout(this.resetTimer);
      this.emitSnapshot();
      this.resetTimer = window.setTimeout(() => {
        this.resetTimer = null;
        if (!this.destroyed) this.reset();
      }, 300);
    } else {
      this.emitSnapshot();
    }
  }

  public resetWins() {
    this.wins = [0, 0];
    this.emitSnapshot();
  }

  public resetDefaults() {
    Object.assign(this.S, DEFAULT_SETTINGS);
    this.mode = 'ai';
    this.stage = 1;
    this.gfx = 1;
    this.mute = false;
    this.wins = [0, 0];
    this.reset();
  }

  private vis(sd: 'me' | 'en', t: number) {
    if (this.stage === 1 || this.phase === 'over' || t < this.rev) return true;
    if (this.phase === 'place') {
      return this.mode === 'ai' || this.mode === 'online'
        ? sd === 'me'
        : sd === (this.who === 'p1' ? 'me' : 'en');
    }
    if (t < this.peekUntil) {
      return sd === (this.turn === 'me' ? 'en' : 'me');
    }
    return (this.mode === 'ai' || this.mode === 'online') && sd === 'me';
  }

  private pt(e: PointerEvent) {
    const r = this.canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) * W) / r.width,
      y: ((e.clientY - r.top) * H) / r.height,
    };
  }

  private handlePointerDown = (e: PointerEvent) => {
    this.au();
    const p = this.pt(e);
    if (this.phase === 'place') {
      if (this.mode === 'online' && (this.onlineMyReady || this.onlineRoom?.status !== 'placing')) {
        return;
      }
      const L = this.cur();
      const [a, b] = this.area();
      const sc = this.iconScale();
      const f = L.find(
        (item) =>
          Math.abs(p.x - item.x) < Math.max(22, 36 * sc) &&
          Math.abs(p.y - item.y) < Math.max(18, 28 * sc),
      );
      if (f) {
        this.drag = f;
        this.dragStart = {x: f.x, y: f.y, prev: this.cloneFigs(L)};
        f.ox = f.x - p.x;
        f.oy = f.y - p.y;
        try {
          this.canvas.setPointerCapture(e.pointerId);
        } catch {
          // Ignore capture failures
        }
        return;
      }
      if (
        L.length < this.NF() &&
        this.cnt(this.sel) < this.S.max &&
        p.y > a &&
        p.y < b &&
        p.x > 45 &&
        p.x < W - 45 &&
        this.free(L, p.x, p.y)
      ) {
        this.pushPlaceHistory();
        L.push({t: this.sel, x: p.x, y: p.y, dead: 0, c: 0});
        this.sfxPut();
        this.emitSnapshot();
      }
    } else if (this.phase === 'play' && !this.busy && (this.mode === 'two' || this.turn === 'me')) {
      if (this.puMode === 'shield') {
        const L = this.turn === 'me' ? this.mine : this.enemy;
        const sc = this.iconScale();
        const f = L.find(
          (item) =>
            !item.dead &&
            Math.abs(p.x - item.x) < Math.max(24, 40 * sc) &&
            Math.abs(p.y - item.y) < Math.max(18, 30 * sc),
        );
        if (f) {
          f.sh = 1;
          this.puMode = null;
          this.sfxPut();
          if (this.mode === 'online' && this.onlineRoomId && this.onlineRole) {
            const ownSerialized: OnlineFigure[] = this.mine.map((item) => ({
              t: item.t,
              x: Math.round(item.x),
              y: Math.round(item.y),
              dead: item.dead ? 1 : 0,
              sh: item.sh ? 1 : 0,
            }));
            void updateOnlinePowerUp(
              this.onlineRoomId,
              this.onlineRole,
              {d: !!this.pu.me.d, s: false, c: !!this.pu.me.c},
              undefined,
              ownSerialized,
            );
          }
          this.emitSnapshot();
        }
        return;
      }
      const inOwnHalf = this.turn === 'ai' ? p.y > 8 && p.y < M - 8 : p.y > M + 8 && p.y < H - 8;
      if (inOwnHalf) {
        const isCluster = this.puMode === 'cluster';
        this.puMode = null;
        this.shoot(this.turn, p.x, p.y, isCluster);
      }
    }
  };

  private handlePointerMove = (e: PointerEvent) => {
    if (!this.drag) return;
    const p = this.pt(e);
    const [a, b] = this.area();
    const L = this.cur();
    const x = clamp(p.x + (this.drag.ox ?? 0), 45, W - 45);
    const y = clamp(p.y + (this.drag.oy ?? 0), a, b);
    if (this.free(L, x, y, this.drag)) {
      this.drag.x = x;
      this.drag.y = y;
    } else if (this.free(L, x, this.drag.y, this.drag)) {
      this.drag.x = x;
    } else if (this.free(L, this.drag.x, y, this.drag)) {
      this.drag.y = y;
    }
  };

  private handlePointerUp = () => {
    if (this.drag) {
      if (this.dragStart) {
        const moved = Math.hypot(this.drag.x - this.dragStart.x, this.drag.y - this.dragStart.y) > 4;
        if (moved) {
          this.placeHistory.push({who: this.who, figs: this.dragStart.prev});
          if (this.placeHistory.length > 30) this.placeHistory.shift();
        }
      }
      this.drag = null;
      this.dragStart = null;
      this.sfxPut();
      this.emitSnapshot();
    }
  };

  private bindEvents() {
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    this.canvas.addEventListener('pointermove', this.handlePointerMove);
    this.canvas.addEventListener('pointerup', this.handlePointerUp);
    this.canvas.addEventListener('pointercancel', this.handlePointerUp);
  }

  public destroy() {
    this.destroyed = true;
    this.onlineUnsub?.();
    window.cancelAnimationFrame(this.rafId);
    if (this.resetTimer != null) window.clearTimeout(this.resetTimer);
    this.timers.forEach((id) => window.clearTimeout(id));
    this.timers.clear();
    this.stopMusic();
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('pointerup', this.handlePointerUp);
    this.canvas.removeEventListener('pointercancel', this.handlePointerUp);
    try {
      void this.AC?.close();
    } catch {
      // Ignore close errors
    }
  }

  private pickMT(): MissileType {
    let i: number;
    do {
      i = Math.floor(rnd() * MT.length);
    } while (i === this.lastMT);
    this.lastMT = i;
    return MT[i];
  }

  private playLaunch(name: MissileType['n']) {
    if (name === 'rocket') {
      this.paperFlick(0.24, 0.95);
      this.paperWhoosh(0.85, 0.2, 1.0);
      this.tone(180, 1.1, 'sawtooth', 0.055, 680);
      this.noise(1.1, 2000, 0.1);
    } else if (name === 'dart') {
      this.paperFlick(0.28, 1.45);
      this.paperWhoosh(0.5, 0.22, 1.45);
      this.tone(860, 0.85, 'sine', 0.06, 2250);
    } else if (name === 'shell') {
      this.paperFlick(0.3, 0.7);
      this.tone(145, 0.24, 'sine', 0.46, 48);
      this.paperWhoosh(0.7, 0.24, 0.72);
      this.noise(0.34, 880, 0.34);
    } else if (name === 'comet') {
      this.paperFlick(0.24, 1.25);
      this.paperWhoosh(0.75, 0.2, 1.22);
      [0, 1, 2, 3, 4].forEach((i) =>
        this.trackTimeout(() => this.tone(520 + i * 155, 0.15, 'triangle', 0.07), i * 65),
      );
    } else {
      this.paperFlick(0.32, 0.62);
      this.paperWhoosh(1.05, 0.28, 0.68);
      this.tone(72, 1.25, 'sawtooth', 0.12, 240);
      this.noise(1.2, 520, 0.28);
    }
  }

  private burst(x: number, y: number, n: number, cols: string[], sp: number) {
    for (let i = 0; i < n; i++) {
      const a = rnd() * 6.28;
      const s = 40 + rnd() * sp;
      this.parts.push({x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, l: 1, c: cols[i % cols.length]});
    }
  }

  private smokeB(x: number, y: number, n: number, c: string, r: number, g: number) {
    for (let i = 0; i < n; i++) {
      const a = rnd() * 6.28;
      const s = 10 + rnd() * 50;
      this.parts.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s - 10,
        l: 1,
        c,
        r,
        g,
        d: 0.55,
        sm: 1,
      });
    }
  }

  private addRing(x: number, y: number, c: string, R: number, d: number, w?: number) {
    if (this.S.fx) this.rings.push({x, y, t: now(), c, R, d, w});
  }

  private addBolt(x: number, y: number) {
    if (this.S.fx) {
      this.bolts.push({x, y, t: now(), a: Array.from({length: 7}, () => rnd() * 6.28)});
    }
  }

  private playExplosion(kind: MissileType['ex'], x: number, y: number, hit: boolean) {
    if (kind === 'fire') {
      if (hit) {
        this.explosionBoom(1.0, 0.56);
        this.paperTear(0.36, 0.42, true);
        this.trackTimeout(() => this.paperCrinkle(0.22, 3), 120);
      } else {
        this.paperCrinkle(0.22, 3);
        this.tone(175, 0.16, 'triangle', 0.14, 72);
        this.noise(0.22, 1100, 0.22);
      }
      this.burst(x, y, hit ? 44 : 12, ['#e67e22', '#c0392b', '#f1c40f', '#333'], 170);
      this.addRing(x, y, '243,156,18', 70, 600, 4);
      if (hit && this.S.fx) this.shk = 9;
    } else if (kind === 'zap') {
      this.tone(1750, 0.26, 'sawtooth', hit ? 0.16 : 0.09, 95);
      [0, 65, 140].forEach((d) =>
        this.trackTimeout(() => this.tone(720 + rnd() * 1200, 0.065, 'square', hit ? 0.11 : 0.055), d),
      );
      if (hit) {
        this.explosionBoom(0.7, 0.42);
        this.paperTear(0.28, 0.4, false);
      } else {
        this.paperCrinkle(0.18, 2);
      }
      this.noise(0.28, 7200, hit ? 0.26 : 0.1);
      this.burst(x, y, hit ? 36 : 10, ['#7fdcff', '#fff', '#b58cff'], 210);
      this.addBolt(x, y);
      this.addRing(x, y, '120,220,255', 60, 450, 3);
      if (hit && this.S.fx) this.shk = 6;
    } else if (kind === 'smoke') {
      if (hit) {
        this.explosionBoom(1.15, 0.6);
        this.paperTear(0.42, 0.36, true);
        this.trackTimeout(() => this.paperCrinkle(0.24, 4), 160);
      } else {
        this.paperCrinkle(0.24, 3);
        this.noise(0.35, 520, 0.26);
        this.tone(95, 0.24, 'sine', 0.22, 34);
      }
      this.smokeB(x, y, hit ? 14 : 5, '#777', 6, 28);
      this.burst(x, y, hit ? 20 : 6, ['#5a4a3a', '#444', '#8a7a6a'], 110);
      this.addRing(x, y, '150,150,150', 55, 700, 5);
      if (hit && this.S.fx) this.shk = 7;
    } else if (kind === 'firework') {
      if (hit) {
        this.explosionBoom(0.85, 0.48);
        this.paperTear(0.3, 0.38, false);
      } else {
        this.paperCrinkle(0.2, 2);
      }
      this.tone(210, 0.26, 'sine', hit ? 0.26 : 0.11, 58);
      for (let i = 0; i < (hit ? 7 : 3); i++) {
        this.trackTimeout(() => {
          this.tone(360 + rnd() * 700, 0.085, 'triangle', 0.14);
          this.bandNoise(0.075, 2200 + rnd() * 2400, 1200, 1.8, 0.2, 0, 0.004);
        }, 90 + i * 68);
      }
      const c = Array.from({length: 6}, () => `hsl(${(rnd() * 360) | 0},100%,60%)`);
      this.burst(x, y, hit ? 50 : 16, c, 210);
      this.trackTimeout(() => this.burst(x, y, hit ? 24 : 6, c, 120), 130);
    } else {
      if (hit) {
        this.explosionBoom(1.45, 0.68);
        this.paperTear(0.46, 0.46, true);
        this.trackTimeout(() => {
          this.explosionBoom(0.65, 0.34);
          this.paperCrinkle(0.28, 4);
        }, 230);
      } else {
        this.explosionBoom(0.35, 0.26);
        this.paperCrinkle(0.24, 3);
      }
      this.burst(x, y, hit ? 30 : 8, ['#f39c12', '#fff', '#e74c3c'], 150);
      this.addRing(x, y, '255,255,255', 110, 700, 6);
      this.trackTimeout(() => this.addRing(x, y, '243,156,18', 150, 900, 4), 150);
      if (hit && this.S.fx) this.shk = 14;
    }
  }

  private shoot(side: PlayerSide, cx: number, cy: number, isCluster = false) {
    this.busy = true;
    this.peekUntil = 0;
    this.pk[side] = 1;
    if (side === 'me') this.myShots++;
    const me = side === 'me';
    const mt = isCluster ? MT[4] : this.pickMT();
    const dur = this.S.speed * mt.sp;
    this.marks.push({x: cx, y: cy, t: now()});

    const sp = this.S.spread;
    const ty0 = 2 * M - cy;
    const tx = clamp(cx + (rnd() - 0.5) * sp, 12, W - 12);
    const ty = me ? clamp(ty0 + (rnd() - 0.5) * sp, 8, M - 8) : clamp(ty0 + (rnd() - 0.5) * sp, M + 8, H - 8);
    const ay = me ? Math.max(ty - mt.ap, -25) : Math.min(ty + mt.ap, H + 25);

    let resolved = false;
    const resolveImpact = () => {
      if (resolved || this.destroyed) return;
      resolved = true;
      this.shot = null;

      const figs = me ? this.enemy : this.mine;
      let hit: Figure | null = null;
      let shb: Figure | null = null;
      const blastPoints: Array<{x: number; y: number}> = isCluster
        ? [
            {x: tx, y: ty},
            {
              x: clamp(tx - 54, 16, W - 16),
              y: me ? clamp(ty - 24, 10, M - 10) : clamp(ty - 24, M + 10, H - 10),
            },
            {
              x: clamp(tx + 54, 16, W - 16),
              y: me ? clamp(ty + 28, 10, M - 10) : clamp(ty + 28, M + 10, H - 10),
            },
          ]
        : [{x: tx, y: ty}];

      blastPoints.forEach((bp, idx) => {
        this.marks.push({x: bp.x, y: bp.y, t: now()});
        if (isCluster && idx > 0) {
          this.later(() => {
            this.playExplosion('firework', bp.x, bp.y, false);
            this.addRing(bp.x, bp.y, '255,140,40', 64, 520, 4);
          }, idx * 110);
        }
        figs.forEach((f) => {
          if (!f.dead && Math.abs(bp.x - f.x) < 42 * this.S.hit && Math.abs(bp.y - f.y) < 28 * this.S.hit) {
            if (f.sh) {
              f.sh = 0;
              shb = f;
            } else {
              f.dead = 1;
              f.c = now();
              hit = f;
            }
          }
        });
      });

      if (shb) {
        const sRef = shb as Figure;
        this.burst(sRef.x, sRef.y, 18, ['#6cf', '#fff', '#8af'], 150);
        this.tone(900, 0.3, 'square', 0.15, 300);
      }

      try {
        if (navigator.vibrate && !this.mute) {
          navigator.vibrate(hit ? [60, 30, 60] : isCluster ? [40, 20, 40] : 15);
        }
      } catch {
        // Ignore vibration failures
      }

      if (hit) {
        const hRef = hit as Figure;
        this.playExplosion(mt.ex, hRef.x, hRef.y, true);
      } else {
        this.playExplosion(mt.ex, tx, ty, false);
      }

      if (!me) {
        if (hit) {
          const hRef = hit as Figure;
          this.lastHit = {x: hRef.x, y: hRef.y, n: 0};
        } else if (this.lastHit && ++this.lastHit.n > 3) {
          this.lastHit = null;
        }
      }

      if (this.mode === 'online' && this.onlineRoomId && this.onlineRole && this.onlineRoom) {
        const role = this.onlineRole;
        const targetRole: OnlineRole = role === 'p1' ? 'p2' : 'p1';
        const shotId = 's_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
        const updatedTarget: OnlineFigure[] = this.enemy.map((f) => ({
          t: f.t,
          x: Math.round(f.x),
          y: Math.round(2 * M - f.y),
          dead: f.dead ? 1 : 0,
          sh: f.sh ? 1 : 0,
        }));
        const allDead = this.enemy.every((f) => f.dead);
        const nextLeft = this.left - 1;
        const nextTurn: OnlineRole = allDead ? role : nextLeft > 0 ? role : targetRole;
        const nextShotsLeft = allDead ? 0 : nextLeft > 0 ? nextLeft : 1;
        const winsP1 = this.onlineRoom.winsP1 + (allDead && role === 'p1' ? 1 : 0);
        const winsP2 = this.onlineRoom.winsP2 + (allDead && role === 'p2' ? 1 : 0);
        this.lastSeenShotId = shotId;
        this.lastShotHit = !!hit;
        void commitOnlineShot(
          this.onlineRoomId,
          targetRole,
          updatedTarget,
          {
            id: shotId,
            by: role,
            x: Math.round(cx),
            y: Math.round(cy),
            tx: Math.round(tx),
            ty: Math.round(ty),
            mt: mt.n,
            hit: !!hit,
            shieldBreak: !!shb,
          },
          nextTurn,
          nextShotsLeft,
          allDead ? role : '',
          winsP1,
          winsP2,
        );
      }

      if (this.stage === 2) {
        this.rev = now() + this.S.reveal * 1000;
        this.emitSnapshot();
        this.later(() => {
          this.busy = false;
          this.next();
        }, this.S.reveal * 1000);
      } else {
        this.busy = false;
        this.next();
      }
    };

    this.shot = {side, x0: cx, y0: cy, tx, ty, ay, t0: now(), mt, dur, onImpact: resolveImpact};
    this.playLaunch(mt.n);
    this.emitSnapshot();

    // Fallback timer only in case rAF is paused while tab/app is backgrounded
    this.later(resolveImpact, dur + 250);
  }

  private next() {
    if (this.mode === 'online') {
      if (this.enemy.every((f) => f.dead)) {
        this.end('برنده شدی! 🎉', true);
        return;
      }
      if (--this.left > 0) {
        this.emitSnapshot();
        return;
      }
      this.turn = 'ai';
      this.left = 1;
      this.emitSnapshot();
      return;
    }
    if (this.enemy.every((f) => f.dead)) {
      this.wins[0]++;
      this.end(this.mode === 'ai' ? 'برنده شدی! 🎉' : 'بازیکن ۱ برنده شد! 🎉', true);
      return;
    }
    if (this.mine.every((f) => f.dead)) {
      this.wins[1]++;
      this.end(this.mode === 'ai' ? 'باختی… 💥' : 'بازیکن ۲ برنده شد! 🎉', this.mode === 'two');
      return;
    }
    if (--this.left > 0) {
      this.emitSnapshot();
      if (this.turn === 'ai' && this.mode === 'ai') this.later(() => this.aiShot(), 700);
      return;
    }
    this.turn = this.turn === 'me' ? 'ai' : 'me';
    this.left = this.S.shots;
    this.emitSnapshot();
    if (this.turn === 'ai' && this.mode === 'ai') this.later(() => this.aiShot(), 900);
  }

  private aiShot() {
    const q = this.S.iq / 100;
    const R = Math.random;
    const live = this.mine.filter((f) => !f.dead);
    let x: number;
    let y: number;

    if (this.lastHit && R() < 0.25 + 0.65 * q) {
      const k = 110 * (1 - q) + 25;
      x = this.lastHit.x + (R() - 0.5) * k;
      y = this.lastHit.y + (R() - 0.5) * k * 0.7;
    } else if (live.length && R() < q * q * 0.95) {
      const f = live[Math.floor(R() * live.length)];
      const k = 70 * (1 - q) + 4;
      x = f.x + (R() - 0.5) * k;
      y = f.y + (R() - 0.5) * k * 0.7;
    } else {
      let best = {x: 200, y: M + 150};
      let bestDist = -1;
      for (let i = 0; i < 1 + Math.floor(q * 8); i++) {
        const cx = 30 + R() * 340;
        const cy = M + 25 + R() * (M - 50);
        const d = Math.min(999, ...this.aiT.map((a) => Math.hypot(a.x - cx, a.y - cy)));
        if (d > bestDist) {
          bestDist = d;
          best = {x: cx, y: cy};
        }
      }
      x = best.x;
      y = best.y;
    }

    x = clamp(x, 20, W - 20);
    y = clamp(y, M + 20, H - 20);
    this.aiT.push({x, y});
    this.shoot('ai', x, 2 * M - y);
  }

  private dailyWin(sc: number) {
    const k = dayKey();
    const y = new Date();
    y.setDate(y.getDate() - 1);
    if (this.dly.k !== k) {
      this.dly.streak = (this.dly.last === dayKey(y) ? this.dly.streak || 0 : 0) + 1;
      this.dly.last = k;
      this.dly.k = k;
      this.dly.best = 0;
    }
    this.dly.best = Math.max(this.dly.best || 0, sc);
    try {
      localStorage.setItem('pw-daily', JSON.stringify(this.dly));
    } catch {
      // Ignore storage errors
    }
    return `امتیاز: ${sc} | بهترین امروز: ${this.dly.best} | روز پیاپی: ${this.dly.streak}`;
  }

  private end(t: string, w: boolean) {
    this.phase = 'over';
    this.overText = t;
    this.lastWin = w;
    let ex = '';
    const lost = this.mine.filter((f) => f.dead).length;
    const enemyLost = this.enemy.filter((f) => f.dead).length;
    if (typeof this.camp === 'number' && w) {
      const st = lost === 0 ? 3 : lost <= Math.floor(this.NF() / 2) ? 2 : 1;
      this.prog.s[this.camp] = Math.max(this.prog.s[this.camp] || 0, st);
      this.prog.u = Math.max(this.prog.u, Math.min(this.camp + 1, CAMPAIGN_LEVELS.length - 1));
      this.saveProg();
      ex = ' ' + '⭐'.repeat(st);
    }
    if (this.isD() && w) {
      ex = '\n' + this.dailyWin(Math.max(0, 1000 - this.myShots * 40 - lost * 80));
    }
    if (!this.matchRecorded) {
      this.matchRecorded = true;
      const {profile, record} = recordCompletedMatch({
        mode: this.mode,
        stage: this.stage,
        won: w,
        shots: this.myShots,
        lost,
        enemyLost,
      });
      this.lastMatchSummary = {
        shots: record.shots,
        accuracy: record.accuracy,
        score: record.score,
        streak: profile.currentStreak,
      };
      const unlocked = evaluateAchievements({
        profile,
        won: w,
        mode: this.mode,
        stage: this.stage,
        shots: this.myShots,
        lost,
        enemyLost,
        campaign: this.prog,
        daily: this.dly,
        totalCampaignLevels: CAMPAIGN_LEVELS.length,
      });
      this.newAchievements = unlocked.map((a) => ({id: a.id, title: a.title, icon: a.icon}));
    }
    this.overExtra = ex;
    this.emitSnapshot();

    this.later(() => {
      this.showOver = true;
      this.emitSnapshot();
      if (w) this.sfxWin();
      else this.sfxLose();
    }, 900);
  }

  // ---- Canvas Drawing Helpers ----

  private gv(y: number, h: number, a: string, b: string) {
    const g = this.ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, a);
    g.addColorStop(1, b);
    return g;
  }

  private rr(x: number, y: number, w: number, h: number, r: number, f: string | CanvasGradient) {
    const X = this.ctx;
    X.beginPath();
    X.roundRect(x, y, w, h, r);
    X.fillStyle = f;
    X.fill();
  }

  private el(x: number, y: number, a: number, b: number, f: string | CanvasGradient) {
    const X = this.ctx;
    X.fillStyle = f;
    X.beginPath();
    X.ellipse(x, y, a, b, 0, 0, 6.3);
    X.fill();
  }

  private wheel(cx: number, cy: number, r: number, a: number) {
    const X = this.ctx;
    this.el(cx, cy, r, r, '#2a2a2a');
    this.el(cx, cy, r * 0.55, r * 0.55, '#888');
    X.strokeStyle = '#eee';
    X.lineWidth = 1.2;
    X.beginPath();
    X.moveTo(cx + r * 0.5 * Math.cos(a), cy + r * 0.5 * Math.sin(a));
    X.lineTo(cx - r * 0.5 * Math.cos(a), cy - r * 0.5 * Math.sin(a));
    X.stroke();
  }

  private fig(t: FigType, x: number, y: number, col: string) {
    const X = this.ctx;
    const sc = this.iconScale();
    X.save();
    X.translate(x, y);
    X.scale(sc, sc);
    X.strokeStyle = col;
    X.lineWidth = 2.2;
    X.lineCap = 'round';
    X.lineJoin = 'round';
    X.beginPath();
    const L = (a: number, b: number, c: number, d: number) => {
      X.moveTo(a, b);
      X.lineTo(c, d);
    };
    const R = (a: number, b: number, w: number, h: number) => X.rect(a, b, w, h);
    const O = (a: number, b: number, r: number) => {
      X.moveTo(a + r, b);
      X.arc(a, b, r, 0, 6.3);
    };
    if (t === 'tank') {
      R(-26, -2, 52, 12);
      R(-12, -12, 24, 10);
      L(12, -7, 36, -7);
      O(-18, 14, 4);
      O(0, 14, 4);
      O(18, 14, 4);
    } else if (t === 'plane') {
      X.moveTo(-34, -4);
      X.lineTo(16, -6);
      X.quadraticCurveTo(38, -3, 38, 1);
      X.quadraticCurveTo(30, 7, 10, 7);
      X.lineTo(-34, 3);
      X.closePath();
      L(-34, -4, -42, -20);
      L(-42, -20, -30, -19);
      L(-30, -19, -20, -5);
      L(-32, 1, -42, 10);
      L(-42, 10, -30, 10);
      L(-30, 10, -20, 4);
      L(-6, 2, -18, 22);
      L(-18, 22, -8, 22);
      L(-8, 22, 10, 4);
      L(-4, -6, -14, -22);
      L(-14, -22, -6, -22);
      L(-6, -22, 10, -6);
      X.moveTo(4, -6);
      X.quadraticCurveTo(12, -14, 20, -6);
      L(40, -9, 40, 9);
      O(-8, -1, 1.5);
      O(-1, -1, 1.5);
      O(6, -1, 1.5);
    } else if (t === 'heli') {
      X.ellipse(0, 0, 17, 10, 0, 0, 6.3);
      L(14, 0, 38, -5);
      L(-26, -15, 26, -15);
      L(0, -10, 0, -15);
      L(-12, 14, 12, 14);
      L(-8, 10, -8, 14);
      L(8, 10, 8, 14);
    } else if (t === 'man') {
      O(0, -15, 6);
      L(0, -9, 0, 10);
      L(-12, 0, 12, 0);
      L(0, 10, -8, 24);
      L(0, 10, 8, 24);
    } else {
      R(-32, -12, 36, 24);
      R(4, -4, 24, 16);
      O(-20, 14, 5);
      O(18, 14, 5);
    }
    X.stroke();
    X.restore();
  }

  private fig3(f: Figure, side: 'me' | 'en', t: number) {
    const k = f.t;
    const img = this.spriteImgs[k];
    if (!this.spriteReady[k] || !img) {
      this.fig(k, f.x, f.y, side === 'me' ? '#1f4fa8' : '#b0263a');
      return;
    }

    const X = this.ctx;
    const al = !f.dead;
    const ph = f.x * 0.037 + f.y * 0.019;
    const isMe = side === 'me';
    const fl = k === 'plane' || k === 'heli';

    const dims: Record<FigType, [number, number]> = {
      tank: [84, 58],
      plane: [88, 62],
      heli: [80, 69],
      man: [49, 76],
      truck: [80, 71],
    };
    const [dw, dh] = dims[k];
    const shadowScale = fl && al ? 1 - Math.sin(t * 0.0046 + ph) * 0.1 : 1;

    const sc = this.iconScale();
    X.save();
    X.translate(f.x, f.y);
    X.scale(sc, sc);
    X.lineCap = 'round';
    X.lineJoin = 'round';

    // Animated dashed placement ring matching the user's reference style
    if (this.phase === 'place' && isMe && al) {
      const dashShift = (t * 0.015) % 14;
      X.save();
      X.strokeStyle = 'rgba(116, 146, 174, 0.78)';
      X.lineWidth = 1.7;
      X.setLineDash([7, 5]);
      X.lineDashOffset = -dashShift;
      X.beginPath();
      X.ellipse(0, k === 'man' ? 24 : 14, k === 'man' ? 29 : 41, k === 'man' ? 11 : 17, 0, 0, 6.2832);
      X.stroke();
      X.restore();
    }

    // Soft team-tinted ground shadow oval so player vs enemy reads instantly
    const shadowY = fl ? 27 : k === 'man' ? 26 : 20;
    const srx = (k === 'man' ? 21 : 34) * shadowScale;
    const sry = (k === 'man' ? 8 : 11.5) * shadowScale;
    this.el(
      0,
      shadowY,
      srx,
      sry,
      al
        ? isMe
          ? 'rgba(31, 79, 168, 0.14)'
          : 'rgba(176, 38, 58, 0.14)'
        : 'rgba(20, 22, 26, 0.24)',
    );
    if (al && this.phase !== 'place') {
      X.strokeStyle = isMe ? 'rgba(31, 79, 168, 0.26)' : 'rgba(176, 38, 58, 0.28)';
      X.lineWidth = 1.2;
      X.beginPath();
      X.ellipse(0, shadowY, srx, sry, 0, 0, 6.2832);
      X.stroke();
    }

    // Sweeping ambient ground cones placed behind sprite
    if (al && k === 'heli') {
      const sw = Math.sin(t * 0.0028 + ph) * 11;
      X.fillStyle = 'rgba(255, 240, 150, 0.18)';
      X.beginPath();
      X.moveTo(14, 10);
      X.lineTo(-10 + sw, 52);
      X.lineTo(36 + sw, 52);
      X.lineTo(24, 9);
      X.closePath();
      X.fill();
    } else if (al && k === 'truck') {
      const flk = 0.15 + Math.sin(t * 0.016 + ph) * 0.03;
      X.fillStyle = `rgba(255, 240, 150, ${flk})`;
      X.beginPath();
      X.moveTo(-29, 16);
      X.lineTo(-68, 30);
      X.lineTo(-46, 44);
      X.lineTo(-16, 23);
      X.closePath();
      X.fill();
    }

    // Unit-specific lively 3D motion transform
    const tankFire = k === 'tank' && al && Math.sin(t * 0.0038 + ph * 3.1) > 0.962;
    const manFire = k === 'man' && al && Math.sin(t * 0.0085 + ph * 2.7) > 0.945;

    if (al) {
      if (k === 'plane') {
        X.translate(Math.sin(t * 0.0029 + ph) * 2.6, Math.sin(t * 0.0046 + ph) * 4.4 - 4);
        X.rotate(Math.sin(t * 0.0032 + ph) * 0.06);
      } else if (k === 'heli') {
        X.translate(Math.sin(t * 0.0023 + ph) * 2.2, Math.sin(t * 0.0052 + ph) * 4.6 - 4);
        X.rotate(Math.sin(t * 0.003 + ph) * 0.045);
      } else if (k === 'tank') {
        const rumble = Math.sin(t * 0.02 + ph) * 0.65;
        X.translate(0, rumble);
      } else if (k === 'truck') {
        const rumble = Math.sin(t * 0.026 + ph) * 0.7;
        X.translate(0, rumble);
        X.rotate(Math.sin(t * 0.013 + ph) * 0.012);
      } else if (k === 'man') {
        const breath = Math.sin(t * 0.0075 + ph) * 0.024;
        X.translate(manFire ? 2.2 : 0, 26);
        X.scale(1 - breath * 0.6, 1 + breath);
        X.rotate(Math.sin(t * 0.0038 + ph) * 0.028);
        X.translate(0, -26);
      }
    }

    // ---- Articulated TANK (hull + moving treads + spinning road wheels + rotating turret) ----
    if (k === 'tank' && this.spriteReady.tank_hull && this.spriteReady.tank_turret) {
      const hullSrc = f.dead
        ? this.spriteDead.tank_hull || this.spriteImgs.tank_hull
        : this.spriteImgs.tank_hull;
      const turSrc = f.dead
        ? this.spriteDead.tank_turret || this.spriteImgs.tank_turret
        : this.spriteImgs.tank_turret;

      if (f.dead && !this.spriteDead.tank_hull) X.globalAlpha = 0.52;
      X.drawImage(hullSrc, -dw / 2, -dh / 2, dw, dh);
      X.globalAlpha = 1;

      if (al) {
        // Animated scrolling track tread cleats along bottom-left track curve
        X.fillStyle = '#6c735e';
        for (let i = 0; i < 7; i++) {
          const u = ((i / 7) + t * 0.0007) % 1;
          const tx = (-0.42 + u * 0.44) * dw + (0.04 * (1 - u)) * dw;
          const ty = (-0.02 + u * 0.45) * dh + Math.sin(u * Math.PI) * 3.8;
          X.save();
          X.translate(tx, ty);
          X.rotate(0.55);
          X.fillRect(-1.8, -1, 3.6, 2);
          X.restore();
        }
        // Moving tread links on visible front-right track underside
        for (let i = 0; i < 4; i++) {
          const u = ((i / 4) + t * 0.0009) % 1;
          const tx = (0.08 + u * 0.14) * dw;
          const ty = (0.39 - u * 0.08) * dh;
          X.fillRect(tx - 1.4, ty - 0.8, 2.8, 1.6);
        }

        // 4 spinning road wheel spokes anchored squarely inside each wheel hub
        const wheelNorms: Array<[number, number]> = [
          [0.148, 0.644],
          [0.247, 0.686],
          [0.352, 0.769],
          [0.461, 0.859],
        ];
        const wa = -t * 0.011 + ph;
        for (let i = 0; i < wheelNorms.length; i++) {
          const [nx, ny] = wheelNorms[i];
          const wx = (nx - 0.5) * dw;
          const wy = (ny - 0.5) * dh;
          X.save();
          X.translate(wx, wy);
          X.rotate(-0.2);
          const a = wa + i * 0.6;
          X.strokeStyle = '#1b2436';
          X.lineWidth = 1.4;
          X.beginPath();
          X.moveTo(-2.6 * Math.cos(a), -3.2 * Math.sin(a));
          X.lineTo(2.6 * Math.cos(a), 3.2 * Math.sin(a));
          X.moveTo(-2.6 * Math.cos(a + 1.57), -3.2 * Math.sin(a + 1.57));
          X.lineTo(2.6 * Math.cos(a + 1.57), 3.2 * Math.sin(a + 1.57));
          X.stroke();
          X.fillStyle = '#dce6ef';
          X.beginPath();
          X.arc(Math.cos(a) * 1.9, Math.sin(a) * 2.2, 0.9, 0, 6.2832);
          X.fill();
          X.restore();
        }
      }

      // Rotating real illustrated tank turret seated squarely on hull turret ring
      const ringX = (0.525 - 0.5) * dw;
      const ringY = (0.383 - 0.5) * dh;
      const tw = 69;
      const th = 38;
      const turRot = al ? Math.sin(t * 0.0019 + ph) * 0.24 : 0.08;
      const recoil = tankFire ? -3.4 : 0;

      X.save();
      X.translate(ringX, ringY);
      X.rotate(turRot);
      X.translate(recoil * 0.85, recoil * 0.42);
      if (f.dead && !this.spriteDead.tank_turret) X.globalAlpha = 0.52;
      // Offset so turret bottom center sits directly over ring pivot (0,0)
      X.drawImage(turSrc, -tw * 0.36, -th * 0.58, tw, th);
      X.globalAlpha = 1;

      if (tankFire) {
        const fx = tw * 0.62;
        const fy = th * 0.34;
        X.save();
        X.translate(fx, fy);
        X.rotate(0.45);
        X.fillStyle = '#ffd659';
        X.strokeStyle = '#d9532f';
        X.lineWidth = 1.2;
        X.beginPath();
        X.moveTo(0, 0);
        X.lineTo(14, -7);
        X.lineTo(9, -1);
        X.lineTo(18, 0.5);
        X.lineTo(9, 2.5);
        X.lineTo(13, 8);
        X.closePath();
        X.fill();
        X.stroke();
        X.restore();
      }
      X.restore();
      X.restore();
      return;
    }

    // ---- Articulated HELICOPTER (blade-free body + REAL spinning tail & main rotors) ----
    if (k === 'heli' && this.spriteReady.heli_body) {
      const bodySrc = f.dead
        ? this.spriteDead.heli_body || this.spriteImgs.heli_body
        : this.spriteImgs.heli_body;

      // Tail rotor behind/on exact axle pin (norm 0.033, 0.238)
      const tailX = (0.033 - 0.5) * dw;
      const tailY = (0.238 - 0.5) * dh;
      const tailSpin = al ? t * 0.075 + ph : 0.6;

      if (f.dead && !this.spriteDead.heli_body) X.globalAlpha = 0.52;
      X.drawImage(bodySrc, -dw / 2, -dh / 2, dw, dh);
      X.globalAlpha = 1;

      // Real spinning 2-blade tail rotor attached right on the axle pin
      X.save();
      X.translate(tailX, tailY);
      if (al) {
        X.fillStyle = 'rgba(27, 36, 54, 0.14)';
        X.beginPath();
        X.ellipse(0, 0, 4.6, 11.2, 0.28, 0, 6.2832);
        X.fill();
      }
      X.rotate(0.28);
      for (const off of [0, 3.1416]) {
        const rx = Math.cos(tailSpin + off) * 3.8;
        const ry = Math.sin(tailSpin + off) * 10.6;
        X.strokeStyle = '#1b2436';
        X.lineWidth = 3.2;
        X.beginPath();
        X.moveTo(0, 0);
        X.lineTo(rx, ry);
        X.stroke();
        X.strokeStyle = f.dead ? '#646870' : '#4a607a';
        X.lineWidth = 1.4;
        X.beginPath();
        X.moveTo(rx * 0.25, ry * 0.25);
        X.lineTo(rx * 0.9, ry * 0.9);
        X.stroke();
      }
      this.el(0, 0, 2.2, 2.2, '#7d8a98');
      X.strokeStyle = '#1b2436';
      X.lineWidth = 1.2;
      X.beginPath();
      X.arc(0, 0, 2.2, 0, 6.2832);
      X.stroke();
      X.restore();

      // Real spinning 4-blade isometric main rotor mounted right on mast cap (norm 0.645, 0.216)
      const mastX = (0.645 - 0.5) * dw;
      const mastY = (0.216 - 0.5) * dh;
      const mainSpin = al ? t * 0.044 + ph : 0.48;
      X.save();
      X.translate(mastX, mastY);
      X.rotate(-0.08);
      if (al) {
        X.fillStyle = 'rgba(27, 36, 54, 0.09)';
        X.beginPath();
        X.ellipse(0, 0, 39, 13, 0, 0, 6.2832);
        X.fill();
        X.strokeStyle = 'rgba(255, 255, 255, 0.42)';
        X.lineWidth = 1.8;
        X.beginPath();
        X.ellipse(0, 0, 37, 12, 0, mainSpin, mainSpin + 1.15);
        X.stroke();
        X.beginPath();
        X.ellipse(0, 0, 37, 12, 0, mainSpin + 3.1416, mainSpin + 4.2916);
        X.stroke();
      }
      for (const off of [0, 1.5708, 3.1416, 4.7124]) {
        const bx = Math.cos(mainSpin + off) * 38;
        const by = Math.sin(mainSpin + off) * 12.2;
        const px = -Math.sin(mainSpin + off) * 2.2;
        const py = Math.cos(mainSpin + off) * 0.9;
        X.fillStyle = f.dead ? '#4a4e54' : '#263854';
        X.strokeStyle = '#1b2436';
        X.lineWidth = 1.4;
        X.beginPath();
        X.moveTo(-px * 0.6, -py * 0.6);
        X.lineTo(bx - px, by - py);
        X.lineTo(bx + px, by + py);
        X.lineTo(px * 0.6, py * 0.6);
        X.closePath();
        X.fill();
        X.stroke();
      }
      // Center mast cap nut
      X.fillStyle = '#7f8c9a';
      X.strokeStyle = '#1b2436';
      X.lineWidth = 1.4;
      X.beginPath();
      X.ellipse(0, 0, 4.2, 2.3, 0, 0, 6.2832);
      X.fill();
      X.stroke();
      X.restore();

      X.restore();
      return;
    }

    // ---- Draw standard crisp isometric sprite (plane, man, truck, or fallbacks) ----
    const src = f.dead ? this.spriteDead[k] || img : img;
    if (f.dead && !this.spriteDead[k]) X.globalAlpha = 0.52;
    X.drawImage(src, -dw / 2, -dh / 2, dw, dh);
    X.globalAlpha = 1;

    // Live animated mechanical overlays anchored exactly to the sprite pixels
    if (al) {
      if (k === 'plane') {
        const px = (0.14 - 0.5) * dw;
        const py = (0.66 - 0.5) * dh;
        const spin = t * 0.062 + ph;
        X.save();
        X.translate(px, py);
        X.rotate(-0.48);
        X.fillStyle = 'rgba(27, 36, 54, 0.14)';
        X.beginPath();
        X.ellipse(0, 0, 4.8, 15.5, 0, 0, 6.2832);
        X.fill();
        for (const off of [0, 3.1416]) {
          const by = Math.sin(spin + off) * 15;
          const bx = Math.cos(spin + off) * 2.8;
          X.strokeStyle = '#1b2436';
          X.lineWidth = 3;
          X.beginPath();
          X.moveTo(0, 0);
          X.lineTo(bx, by);
          X.stroke();
          X.strokeStyle = '#dbe7f5';
          X.lineWidth = 1.1;
          X.beginPath();
          X.moveTo(bx * 0.25, by * 0.25);
          X.lineTo(bx * 0.9, by * 0.9);
          X.stroke();
        }
        this.el(0, 0, 2.4, 2.4, '#b8293d');
        X.restore();

        this.el(
          (0.86 - 0.5) * dw,
          (0.68 - 0.5) * dh,
          2.1,
          2.1,
          Math.sin(t * 0.011 + ph) > 0.25 ? '#ff4444' : 'rgba(90,25,25,0.4)',
        );
      } else if (k === 'man' && manFire) {
        const gx = (0.04 - 0.5) * dw;
        const gy = (0.36 - 0.5) * dh;
        X.fillStyle = '#ffd659';
        X.strokeStyle = '#d9532f';
        X.lineWidth = 1;
        X.beginPath();
        X.moveTo(gx, gy);
        X.lineTo(gx - 11, gy - 5);
        X.lineTo(gx - 7, gy);
        X.lineTo(gx - 12, gy + 4);
        X.closePath();
        X.fill();
        X.stroke();
      } else if (k === 'truck') {
        // Spinning wheel spokes & tire lugs inside all 3 exact red-hub isometric wheels
        const truckWheels: Array<[number, number, number, number]> = [
          [0.404, 0.896, 4.8, 6.2],
          [0.656, 0.692, 4.5, 6.0],
          [0.805, 0.677, 4.5, 6.0],
        ];
        const wa = -t * 0.016 + ph;
        for (let i = 0; i < truckWheels.length; i++) {
          const [nx, ny, rx, ry] = truckWheels[i];
          const wx = (nx - 0.5) * dw;
          const wy = (ny - 0.5) * dh;
          const a = wa + i * 0.5;
          X.save();
          X.translate(wx, wy);
          X.rotate(0.28);
          // Rotating crisp dark tire-tread dots around the rubber rim
          for (let s = 0; s < 4; s++) {
            const sa = a + s * 1.5708;
            X.fillStyle = '#738294';
            X.beginPath();
            X.arc(Math.cos(sa) * rx, Math.sin(sa) * ry, 1.05, 0, 6.2832);
            X.fill();
          }
          // Rotating bright spoke line across the red hub cap
          X.strokeStyle = '#ffd9dd';
          X.lineWidth = 1.25;
          X.beginPath();
          X.moveTo(-Math.cos(a) * rx * 0.55, -Math.sin(a) * ry * 0.55);
          X.lineTo(Math.cos(a) * rx * 0.55, Math.sin(a) * ry * 0.55);
          X.stroke();
          X.strokeStyle = '#4a1520';
          X.lineWidth = 1;
          X.beginPath();
          X.moveTo(-Math.cos(a + 1.57) * rx * 0.45, -Math.sin(a + 1.57) * ry * 0.45);
          X.lineTo(Math.cos(a + 1.57) * rx * 0.45, Math.sin(a + 1.57) * ry * 0.45);
          X.stroke();
          X.restore();
        }

        // Subtle twin headlights glow
        const on = Math.sin(t * 0.01 + ph) > -0.2;
        if (on) {
          this.el((0.12 - 0.5) * dw, (0.76 - 0.5) * dh, 2.2, 2.2, '#fff7ad');
          this.el((0.26 - 0.5) * dw, (0.84 - 0.5) * dh, 2.2, 2.2, '#fff7ad');
        }
      }
    }

    X.restore();
  }

  private emit(f: Figure) {
    const R = Math.random;
    const sc = this.iconScale();
    const sp = (
      x: number,
      y: number,
      c: string,
      r: number,
      g: number,
      vy: number,
      d: number,
      vx?: number,
    ) =>
      this.parts.push({
        x: f.x + x * sc,
        y: f.y + y * sc,
        vx: vx ?? -8 + R() * 10,
        vy,
        l: 1,
        c,
        r,
        g,
        d,
        sm: 1,
      });

    if (f.dead) {
      if (R() < 0.5) sp(R() * 20 - 10, -6, '#222', 4, 9, -35, 0.55);
      if (R() < 0.25) sp(R() * 16 - 8, 0, '#f39c12', 3, 4, -30, 1.8);
      return;
    }
    if (f.t === 'tank') {
      if (R() < 0.2) sp(-24, -14, '#8894a0', 2.4, 5, -20, 0.95);
      if (R() < 0.14) sp(-26, 12, '#c9b48a', 2, 4.5, -6, 1.2, -18);
    } else if (f.t === 'truck') {
      if (R() < 0.22) sp(31, -4, '#6e7782', 2.3, 5.5, -24, 0.85);
      if (R() < 0.12) sp(24, 16, '#c9b48a', 2, 4, -6, 1.2, 16);
    } else if (f.t === 'plane') {
      if (R() < 0.42) sp(24, -14, '#8592a6', 2.6, 6.5, -10, 0.78, 20);
      if (R() < 0.18) {
        this.parts.push({
          x: f.x + 22,
          y: f.y - 10,
          vx: 30 + R() * 25,
          vy: -14 + (R() - 0.5) * 20,
          l: 0.45,
          c: '#ffd24a',
        });
      }
    } else if (f.t === 'heli' && R() < 0.12) {
      sp(-32, -16, '#a0aab5', 2, 4, -10, 1.0);
    }
  }

  private cross(f: Figure, col: string, p: number) {
    const X = this.ctx;
    const sc = this.iconScale();
    const hx = 40 * sc;
    const hy = 30 * sc;
    const a = clamp(p * 2, 0, 1);
    const b = clamp(p * 2 - 1, 0, 1);
    X.strokeStyle = col;
    X.lineWidth = Math.max(2, 3 * sc);
    X.beginPath();
    X.moveTo(f.x - hx, f.y - hy);
    X.lineTo(f.x - hx + hx * 2 * a, f.y - hy + hy * 2 * a);
    if (b > 0) {
      X.moveTo(f.x + hx, f.y - hy);
      X.lineTo(f.x + hx - hx * 2 * b, f.y - hy + hy * 2 * b);
    }
    X.stroke();
  }

  private bz(s: Shot, q: number) {
    const u = 1 - q;
    return {
      x: u * u * u * s.x0 + 3 * u * u * q * s.x0 + 3 * u * q * q * s.tx + q * q * q * s.tx,
      y: u * u * u * s.y0 + 3 * u * u * q * s.ay + 3 * u * q * q * s.ay + q * q * q * s.ty,
    };
  }

  private drawMissile(q: number) {
    if (!this.shot) return;
    const X = this.ctx;
    const s = this.shot;
    const mt = s.mt;
    const n = mt.n;
    const p = this.bz(s, q);
    const p2 = this.bz(s, Math.min(1, q + 0.01));
    const a = Math.atan2(p2.y - p.y, p2.x - p.x);
    const col = s.side === 'me' ? '#1f4fa8' : '#b0263a';

    for (let i = 0; i < (this.gfx ? 3 : 1); i++) {
      this.parts.push({
        x: p.x,
        y: p.y,
        vx: (rnd() - 0.5) * 16,
        vy: (rnd() - 0.5) * 16,
        l: 1,
        c: i ? mt.tr[1] : mt.tr[0],
        r: this.gfx ? (n === 'heavy' ? 4.5 : 3) : 2,
        g: this.gfx ? 5 : 0,
        d: this.gfx ? 1.1 : 2.2,
        sm: 1,
      });
    }
    if (n === 'comet' && rnd() < 0.6) {
      this.parts.push({
        x: p.x,
        y: p.y,
        vx: (rnd() - 0.5) * 50,
        vy: (rnd() - 0.5) * 50,
        l: 0.6,
        c: '#ffe27a',
      });
    }

    X.save();
    X.translate(p.x, p.y);
    X.rotate(a);
    X.strokeStyle = '#222';
    X.lineWidth = 1.3;

    if (n === 'rocket' || n === 'heavy') {
      if (n === 'heavy') X.scale(1.5, 1.5);
      X.fillStyle = this.gfx ? this.gv(-4, 8, '#fff', '#9aa0aa') : '#e8e8ee';
      X.beginPath();
      X.rect(-12, -3.5, 22, 7);
      X.fill();
      X.stroke();
      if (n === 'heavy') {
        X.fillStyle = '#e74c3c';
        X.fillRect(-5, -3.5, 4, 7);
        X.fillRect(2, -3.5, 3, 7);
      }
      X.fillStyle = col;
      X.beginPath();
      X.moveTo(10, -3.5);
      X.lineTo(19, 0);
      X.lineTo(10, 3.5);
      X.fill();
      X.beginPath();
      X.moveTo(-12, -3.5);
      X.lineTo(-17, -8);
      X.lineTo(-7, -3.5);
      X.moveTo(-12, 3.5);
      X.lineTo(-17, 8);
      X.lineTo(-7, 3.5);
      X.fill();
      X.fillStyle = '#f39c12';
      X.beginPath();
      X.moveTo(-12, -2.5);
      X.lineTo(-22 - rnd() * (this.gfx ? 14 : 8), 0);
      X.lineTo(-12, 2.5);
      X.fill();
      if (n === 'heavy') {
        X.beginPath();
        X.moveTo(-12, -3.5);
        X.lineTo(-18 - rnd() * 8, -6);
        X.lineTo(-12, -1);
        X.moveTo(-12, 3.5);
        X.lineTo(-18 - rnd() * 8, 6);
        X.lineTo(-12, 1);
        X.fill();
      }
    } else if (n === 'dart') {
      X.fillStyle = this.gfx ? this.gv(-2.5, 5, '#e8f6ff', '#6fa3c7') : '#cfe6f5';
      X.beginPath();
      X.rect(-14, -2.5, 24, 5);
      X.fill();
      X.stroke();
      X.fillStyle = col;
      X.beginPath();
      X.moveTo(10, -2.5);
      X.lineTo(22, 0);
      X.lineTo(10, 2.5);
      X.fill();
      X.beginPath();
      X.moveTo(-14, -2.5);
      X.lineTo(-20, -6);
      X.lineTo(-10, -2.5);
      X.moveTo(-14, 2.5);
      X.lineTo(-20, 6);
      X.lineTo(-10, 2.5);
      X.fill();
      X.fillStyle = '#8be3ff';
      X.beginPath();
      X.moveTo(-14, -1.5);
      X.lineTo(-30 - rnd() * 10, 0);
      X.lineTo(-14, 1.5);
      X.fill();
    } else if (n === 'shell') {
      X.rotate(q * 16);
      X.fillStyle = this.gfx ? this.gv(-8, 16, '#7a808a', '#30343b') : '#555';
      X.beginPath();
      X.ellipse(0, 0, 11, 8, 0, 0, 6.3);
      X.fill();
      X.stroke();
      X.fillStyle = '#f1c40f';
      X.fillRect(-2, -8, 4, 16);
      X.fillStyle = col;
      X.beginPath();
      X.arc(9, 0, 3, 0, 6.3);
      X.fill();
    } else {
      const g = X.createRadialGradient(0, 0, 1, 0, 0, 14);
      g.addColorStop(0, '#fff');
      g.addColorStop(0.4, 'rgba(255,220,90,.9)');
      g.addColorStop(1, 'rgba(255,140,0,0)');
      X.fillStyle = g;
      X.beginPath();
      X.arc(0, 0, 14, 0, 6.3);
      X.fill();
      X.fillStyle = '#fffbe0';
      X.beginPath();
      X.arc(0, 0, 4, 0, 6.3);
      X.fill();
    }

    X.restore();
  }

  private drawDesertBackdrop(t: number, vis: number) {
    if (vis <= 0.005) return;
    const X = this.ctx;
    X.save();
    X.lineCap = 'round';
    X.lineJoin = 'round';

    // Real aerial desert sand dune photograph with user-adjustable clarity/color intensity
    if (this.desertBgReady && this.desertBgImg) {
      X.save();
      X.globalAlpha = vis;
      X.drawImage(this.desertBgImg, -4, -4, W + 8, H + 8);
      X.restore();
    } else {
      X.save();
      X.globalAlpha = vis * 0.4;
      X.fillStyle = '#e7c896';
      X.fillRect(0, 0, W, H);
      X.restore();
    }

    // Scale live animated doodle elements gracefully with background clarity
    const elAlpha = clamp(0.32 + vis * 0.68, 0, 1);

    // Gentle soft sunlight glow in the upper-left corner near the childlike sun
    const sunX = 58;
    const sunY = 54;
    const sunGlow = X.createRadialGradient(sunX, sunY, 8, sunX, sunY, 96);
    sunGlow.addColorStop(0, `rgba(255, 226, 92, ${0.26 * elAlpha})`);
    sunGlow.addColorStop(0.55, `rgba(255, 234, 140, ${0.09 * elAlpha})`);
    sunGlow.addColorStop(1, 'rgba(255, 234, 140, 0)');
    X.fillStyle = sunGlow;
    X.beginPath();
    X.arc(sunX, sunY, 96, 0, 6.2832);
    X.fill();

    // Subtle warm sunlit dune ridge highlight curves for extra depth over the real photo
    X.save();
    X.strokeStyle = `rgba(255, 240, 200, ${0.28 * elAlpha})`;
    X.lineWidth = 1.6;
    const ridges: Array<[number, number, number, number, number, number]> = [
      [18, 178, 152, 154, 290, 184],
      [92, 344, 240, 316, 386, 352],
      [8, 492, 180, 466, 362, 504],
    ];
    for (const [x0, y0, cx, cy, x1, y1] of ridges) {
      X.beginPath();
      X.moveTo(x0, y0);
      X.quadraticCurveTo(cx, cy, x1, y1);
      X.stroke();
    }
    X.restore();

    // Faint meandering desert footprints / convoy tracks across the sand
    X.save();
    X.strokeStyle = `rgba(118, 84, 46, ${0.15 * elAlpha})`;
    X.fillStyle = `rgba(118, 84, 46, ${0.16 * elAlpha})`;
    X.lineWidth = 1.1;
    X.setLineDash([4, 6]);
    X.beginPath();
    X.moveTo(18, 608);
    X.bezierCurveTo(110, 560, 150, 452, 232, 412);
    X.stroke();
    X.beginPath();
    X.moveTo(26, 616);
    X.bezierCurveTo(118, 568, 158, 460, 240, 420);
    X.stroke();
    X.setLineDash([]);
    // Tiny soldier boot prints meandering upper-right
    for (let i = 0; i < 8; i++) {
      const fx = 342 - i * 11;
      const fy = 148 + i * 9 + (i % 2 === 0 ? -2.5 : 2.5);
      X.beginPath();
      X.ellipse(fx, fy, 2.1, 1.15, -0.65, 0, 6.2832);
      X.fill();
    }
    X.restore();

    // Tiny desert pebbles & stones grounding the landscape
    X.save();
    const pebbles: Array<[number, number, number, number]> = [
      [82, 230, 3.2, 1.8], [89, 232, 2.0, 1.2], [295, 292, 3.6, 2.0], [278, 290, 2.1, 1.3],
      [124, 374, 2.8, 1.6], [338, 398, 3.1, 1.7], [78, 518, 3.4, 1.9], [234, 548, 2.5, 1.5],
      [182, 428, 2.2, 1.3], [312, 212, 2.4, 1.4],
    ];
    for (const [px, py, rx, ry] of pebbles) {
      X.fillStyle = `rgba(92, 64, 32, ${0.18 * elAlpha})`;
      X.beginPath();
      X.ellipse(px + 1, py + 1.2, rx, ry, 0.2, 0, 6.2832);
      X.fill();
      X.fillStyle = `rgba(154, 118, 76, ${0.38 * elAlpha})`;
      X.beginPath();
      X.ellipse(px, py, rx, ry, 0.2, 0, 6.2832);
      X.fill();
    }
    X.restore();

    // Gentle wind breeze streaks + heat shimmer ripples drifting left-to-right across the desert
    X.strokeStyle = `rgba(255, 248, 228, ${0.36 * elAlpha})`;
    X.lineWidth = 1.1;
    const gusts: Array<[number, number, number, number]> = [
      [118, 0.024, 52, 0],
      [252, 0.032, 64, 140],
      [414, 0.027, 56, 260],
      [548, 0.036, 62, 70],
    ];
    for (const [gy, sp, len, off] of gusts) {
      const gx = ((t * sp + off) % (W + 140)) - 70;
      const wave = Math.sin(t * 0.002 + off) * 3.2;
      X.beginPath();
      X.moveTo(gx, gy + wave);
      X.quadraticCurveTo(gx + len * 0.45, gy - 5 + wave, gx + len, gy + 2 + wave);
      X.stroke();
    }

    // Subtle sunlit heat shimmer along upper horizon
    X.strokeStyle = `rgba(255, 244, 210, ${0.2 * elAlpha})`;
    X.lineWidth = 1;
    for (let i = 0; i < 3; i++) {
      const sy = 104 + i * 24;
      const sx = 128 + i * 48 + Math.sin(t * 0.0016 + i * 1.9) * 14;
      const wv = Math.sin(t * 0.004 + i) * 2;
      X.beginPath();
      X.moveTo(sx, sy);
      X.quadraticCurveTo(sx + 26, sy - 2 + wv, sx + 54, sy);
      X.stroke();
    }

    // Drifting golden sand/dust motes carried by the desert wind
    for (let i = 0; i < 16; i++) {
      const sp = 0.018 + (i % 5) * 0.006;
      const dx = ((t * sp + i * 71) % (W + 30)) - 15;
      const dy = ((i * 43 + 90) % (H - 80)) + 40 + Math.sin(t * 0.0022 + i * 1.4) * 9;
      const dr = 0.8 + (i % 3) * 0.45;
      X.fillStyle = `rgba(214, 174, 108, ${(0.22 + (i % 3) * 0.08) * elAlpha})`;
      X.beginPath();
      X.arc(dx, dy, dr, 0, 6.2832);
      X.fill();
    }

    // Rooted desert thorn bushes perched organically on the real dunes, swaying with the wind
    const drawThornBush = (bx: number, by: number, scale: number, seed: number) => {
      const sway = Math.sin(t * 0.0024 + seed) * 0.22 + 0.16 + Math.sin(t * 0.0056 + seed * 1.7) * 0.07;
      X.save();
      X.translate(bx, by);
      X.scale(scale, scale);
      // Tiny grounding shadow on sand
      X.fillStyle = `rgba(92, 62, 28, ${0.18 * elAlpha})`;
      X.beginPath();
      X.ellipse(2, 1.5, 8.5, 2.8, 0, 0, 6.2832);
      X.fill();
      X.strokeStyle = `rgba(96, 74, 42, ${0.5 * elAlpha})`;
      X.lineWidth = 1.35;
      const branches: Array<[number, number, number]> = [
        [-0.56, 11, -3],
        [-0.18, 15, 0],
        [0.24, 14, 2],
        [0.62, 10, 4],
      ];
      for (const [ang, len, ox] of branches) {
        const a = ang + sway;
        const ex = ox + Math.sin(a) * len;
        const ey = -Math.cos(a) * len;
        X.beginPath();
        X.moveTo(ox * 0.3, 0);
        X.quadraticCurveTo(ox * 0.6 + sway * 5, -len * 0.45, ex, ey);
        X.stroke();
        const mx = (ox * 0.3 + ex) * 0.55;
        const my = ey * 0.55;
        X.beginPath();
        X.moveTo(mx, my);
        X.lineTo(mx + Math.sin(a + 0.85) * 4.2, my - Math.cos(a + 0.85) * 4.2);
        X.moveTo(mx, my);
        X.lineTo(mx + Math.sin(a - 0.85) * 3.8, my - Math.cos(a - 0.85) * 3.8);
        X.stroke();
      }
      X.restore();
    };

    const bushes: Array<[number, number, number, number]> = [
      [168, 140, 0.58, 0.4],
      [72, 224, 0.82, 1.2],
      [332, 206, 0.72, 2.3],
      [286, 286, 0.86, 0.9],
      [112, 368, 0.9, 3.1],
      [348, 392, 0.78, 1.7],
      [66, 512, 0.96, 0.2],
      [246, 542, 0.88, 2.6],
      [344, 578, 0.92, 3.9],
    ];
    for (const [bx, by, sc, sd] of bushes) {
      drawThornBush(bx, by, sc, sd);
    }

    // Two tiny tumbleweeds (thorn balls) rolling & hopping across the sand with the wind
    const tumbleweeds: Array<[number, number, number, number]> = [
      [272, 0.028, 6.4, 12],
      [564, 0.034, 7.6, 190],
    ];
    for (const [baseY, sp, r, off] of tumbleweeds) {
      const tx = ((t * sp + off) % (W + 44)) - 22;
      const bounce = Math.abs(Math.sin(t * 0.0048 + off)) * 5;
      const ty = baseY - bounce - Math.sin(tx * 0.028) * 5;
      const rot = tx * 0.15;
      // Ground shadow under hopping tumbleweed
      X.fillStyle = `rgba(92, 62, 28, ${0.15 * elAlpha})`;
      X.beginPath();
      X.ellipse(tx + 1, baseY - Math.sin(tx * 0.028) * 5 + 4, r * 0.9, r * 0.3, 0, 0, 6.2832);
      X.fill();

      X.save();
      X.translate(tx, ty);
      X.rotate(rot);
      X.strokeStyle = `rgba(104, 76, 40, ${0.52 * elAlpha})`;
      X.lineWidth = 1.05;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * 6.2832;
        X.beginPath();
        X.arc(Math.cos(a) * r * 0.35, Math.sin(a) * r * 0.35, r * 0.55, a, a + 2.3);
        X.stroke();
      }
      X.restore();
    }

    // Gliding flapping crows flying across the sky/desert
    const crows: Array<[number, number, number, number, number]> = [
      [108, 0.019, 1, 0.95, 20],
      [92, 0.022, 1, 0.78, 165],
      [126, 0.016, -1, 0.85, 290],
      [386, 0.02, -1, 0.82, 85],
      [414, 0.016, 1, 0.74, 240],
    ];
    for (const [baseY, sp, dir, sc, off] of crows) {
      const raw = (t * sp + off) % (W + 64);
      const cx = dir > 0 ? raw - 32 : W + 32 - raw;
      const cy = baseY + Math.sin(t * 0.0018 + off) * 7;
      const flap = Math.sin(t * 0.0085 + off) * 4.2;
      X.save();
      X.translate(cx, cy);
      X.scale(sc * dir, sc);
      X.strokeStyle = `rgba(38, 36, 36, ${0.46 * elAlpha})`;
      X.lineWidth = 1.65;
      X.beginPath();
      X.moveTo(-9, -1 - flap);
      X.quadraticCurveTo(-4, -5 - flap * 0.4, 0, 0);
      X.quadraticCurveTo(4, -5 - flap * 0.4, 9, -1 - flap);
      X.stroke();
      X.fillStyle = `rgba(38, 36, 36, ${0.42 * elAlpha})`;
      X.beginPath();
      X.ellipse(0, 0.5, 2.2, 1.3, 0, 0, 6.2832);
      X.fill();
      X.restore();
    }

    // Childlike hand-drawn yellow sun — ONLY in the top-left corner
    X.save();
    X.translate(sunX, sunY);
    X.rotate(Math.sin(t * 0.0005) * 0.08);
    const pulse = 1 + Math.sin(t * 0.0018) * 0.035;
    X.scale(pulse, pulse);

    const rayAngles = [0.05, 0.58, 1.16, 1.72, 2.26, 2.86, 3.38, 3.92, 4.48, 5.06, 5.66];
    for (let i = 0; i < rayAngles.length; i++) {
      const a = rayAngles[i];
      const inner = 19.5 + (i % 2) * 1.2;
      const outer = i % 2 === 0 ? 31 : 26;
      const wobble = Math.sin(i * 2.3 + t * 0.0012) * 1.6;
      X.strokeStyle = `rgba(248, 194, 24, ${0.78 * elAlpha})`;
      X.lineWidth = 2.6;
      X.beginPath();
      X.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
      X.quadraticCurveTo(
        Math.cos(a + 0.08) * ((inner + outer) * 0.5) + wobble * 0.4,
        Math.sin(a + 0.08) * ((inner + outer) * 0.5) - wobble * 0.4,
        Math.cos(a) * outer,
        Math.sin(a) * outer,
      );
      X.stroke();
    }

    X.fillStyle = `rgba(255, 224, 58, ${0.76 * elAlpha})`;
    X.beginPath();
    for (let i = 0; i <= 18; i++) {
      const a = (i / 18) * 6.2832;
      const r = 16.5 + Math.sin(a * 3 + 0.4) * 0.9 + Math.cos(a * 5) * 0.5;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) X.moveTo(px, py);
      else X.lineTo(px, py);
    }
    X.closePath();
    X.fill();

    X.strokeStyle = `rgba(218, 146, 16, ${0.78 * elAlpha})`;
    X.lineWidth = 2;
    X.stroke();

    X.beginPath();
    X.ellipse(0.6, -0.5, 15.6, 16.2, 0.3, 0, 6.2832);
    X.strokeStyle = `rgba(235, 178, 32, ${0.46 * elAlpha})`;
    X.lineWidth = 1.2;
    X.stroke();

    X.restore();
    X.restore();
  }

  private loop = () => {
    if (this.destroyed) return;
    const X = this.ctx;
    const t = now();
    const dt = Math.min(0.05, (t - this.lastFrame) / 1000);
    this.lastFrame = t;
    this.shk *= 0.9;

    X.setTransform(2, 0, 0, 2, (Math.random() - 0.5) * this.shk * 2, (Math.random() - 0.5) * this.shk * 2);
    X.fillStyle = '#fbfbf6';
    X.fillRect(-10, -10, W + 20, H + 20);

    const bgVis = this.bgOpacity();
    this.drawDesertBackdrop(t, bgVis);

    if (this.S.paper !== 'blank') {
      X.save();
      X.globalAlpha = clamp(1 - bgVis * 0.55, 0.2, 1);
      X.strokeStyle = '#bcd3ea';
      X.lineWidth = 1;
      X.beginPath();
      for (let y = 28; y < H; y += 24) {
        X.moveTo(0, y);
        X.lineTo(W, y);
      }
      if (this.S.paper === 'grid') {
        for (let x = 10; x < W; x += 24) {
          X.moveTo(x, 0);
          X.lineTo(x, H);
        }
      }
      X.stroke();
      if (this.S.paper === 'lined') {
        X.strokeStyle = '#e6a5a5';
        X.beginPath();
        X.moveTo(34, 0);
        X.lineTo(34, H);
        X.stroke();
      }
      X.restore();
    }

    X.fillStyle = '#8a97a8';
    X.font = '12px Tahoma,sans-serif';
    X.textAlign = 'center';
    X.fillText('سمت حریف', W / 2 + 90, 14);
    X.fillText('سمت تو', W / 2 + 90, H - 6);

    const g = X.createLinearGradient(0, M - 14, 0, M + 14);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.5, 'rgba(0,0,0,.18)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    X.fillStyle = g;
    X.fillRect(0, M - 14, W, 28);

    this.marks.forEach((m) => {
      const k = clamp((t - m.t) / 200, 0, 1);
      if (this.gfx) {
        const r = X.createRadialGradient(m.x, m.y, 1, m.x, m.y, 14 * k + 1);
        r.addColorStop(0, 'rgba(20,20,25,.9)');
        r.addColorStop(1, 'rgba(20,20,25,0)');
        X.fillStyle = r;
        X.beginPath();
        X.arc(m.x, m.y, 14 * k + 1, 0, 6.3);
        X.fill();
      } else {
        X.fillStyle = '#15151c';
        X.beginPath();
        X.arc(m.x, m.y, 3 + 5 * k, 0, 6.3);
        X.fill();
      }
    });

    const all: Array<[Figure, 'en' | 'me']> = [
      ...this.enemy.map((f): [Figure, 'en' | 'me'] => [f, 'en']),
      ...this.mine.map((f): [Figure, 'en' | 'me'] => [f, 'me']),
    ].sort((a, b) => a[0].y - b[0].y);

    all.forEach(([f, sd]) => {
      if (!f.dead && !this.vis(sd, t)) return;
      const isDragging = this.phase === 'place' && this.drag === f;
      if (isDragging) {
        X.save();
        // Ground contact shadow beneath lifted figure
        X.fillStyle = 'rgba(29,42,68,0.22)';
        X.beginPath();
        X.ellipse(f.x, f.y + 8 * this.iconScale(), 28 * this.iconScale(), 10 * this.iconScale(), 0, 0, 6.2832);
        X.fill();
        // Dashed placement focus ring
        X.strokeStyle = '#1f4fa8';
        X.lineWidth = 2;
        X.setLineDash([5, 4]);
        X.beginPath();
        X.arc(f.x, f.y, 34 * this.iconScale() + Math.sin(t * 0.01) * 1.5, 0, 6.2832);
        X.stroke();
        X.setLineDash([]);
        X.translate(f.x, f.y - 6);
        X.scale(1.08, 1.08);
        X.translate(-f.x, -f.y);
      }
      if (this.gfx) {
        this.fig3(f, sd, t);
        if (this.S.fx && Math.random() < 0.5) this.emit(f);
      } else {
        this.fig(f.t, f.x, f.y, sd === 'me' ? '#1f4fa8' : '#b0263a');
      }
      if (isDragging) {
        X.restore();
      }
    });

    all.forEach(([f, sd]) => {
      if (f.sh && !f.dead && this.vis(sd, t)) {
        X.strokeStyle = 'rgba(80,170,255,.85)';
        X.lineWidth = 2.5;
        X.fillStyle = 'rgba(80,170,255,.13)';
        X.beginPath();
        X.arc(f.x, f.y, 35 * this.iconScale() + Math.sin(t * 0.006) * 1.5, 0, 6.3);
        X.fill();
        X.stroke();
      }
    });

    all.forEach(([f]) => {
      if (f.dead) this.cross(f, '#111', clamp((t - f.c) / 450, 0, 1));
    });

    if (this.stage === 2 && this.phase !== 'over' && t >= this.rev) {
      for (const [sd, y] of [
        ['en', M / 2],
        ['me', M * 1.5],
      ] as Array<['en' | 'me', number]>) {
        if (!this.vis(sd, t)) {
          X.save();
          X.globalAlpha = 0.1;
          X.fillStyle = '#1d2a44';
          X.font = 'bold 90px Tahoma,sans-serif';
          X.textAlign = 'center';
          X.fillText('؟', W / 2, y + 30);
          X.restore();
        }
      }
    }

    const cd = t < this.peekUntil ? this.peekUntil - t : t < this.rev ? this.rev - t : 0;
    if (cd > 0) {
      X.save();
      X.fillStyle = 'rgba(192,57,43,.9)';
      X.font = 'bold 28px Tahoma,sans-serif';
      X.textAlign = 'right';
      X.fillText(String(Math.ceil(cd / 1000)), W - 12, t < this.peekUntil ? (this.turn === 'me' ? 34 : M + 34) : 34);
      X.restore();
    }

    if (this.radarP && t - this.radarP.t < 2500) {
      const q = ((t - this.radarP.t) % 800) / 800;
      X.strokeStyle = `rgba(60,220,120,${1 - q})`;
      X.lineWidth = 3;
      X.beginPath();
      X.arc(this.radarP.x, this.radarP.y, 10 + 40 * q, 0, 6.3);
      X.stroke();
      X.fillStyle = 'rgba(60,220,120,.9)';
      X.beginPath();
      X.arc(this.radarP.x, this.radarP.y, 4, 0, 6.3);
      X.fill();
    }

    this.rings = this.rings.filter((r) => t - r.t < r.d);
    this.rings.forEach((r) => {
      const q = (t - r.t) / r.d;
      X.strokeStyle = `rgba(${r.c},${1 - q})`;
      X.lineWidth = (r.w || 4) * (1 - q) + 1;
      X.beginPath();
      X.arc(r.x, r.y, 8 + r.R * q, 0, 6.3);
      X.stroke();
    });

    this.bolts = this.bolts.filter((b) => t - b.t < 350);
    this.bolts.forEach((b) => {
      const q = (t - b.t) / 350;
      X.strokeStyle = `rgba(140,225,255,${1 - q})`;
      X.lineWidth = 2.5;
      b.a.forEach((a) => {
        let px = b.x;
        let py = b.y;
        X.beginPath();
        X.moveTo(px, py);
        for (let k = 0; k < 5; k++) {
          px += Math.cos(a) * 11 + (rnd() - 0.5) * 10;
          py += Math.sin(a) * 11 + (rnd() - 0.5) * 10;
          X.lineTo(px, py);
        }
        X.stroke();
      });
    });

    if (this.shot) {
      const p = (t - this.shot.t0) / this.shot.dur;
      if (p >= 1) {
        const impact = this.shot.onImpact;
        if (impact) impact();
      } else if (p > 0) {
        this.drawMissile(Math.pow(p, 1.25));
      }
    }

    this.parts = this.parts.filter((p) => p.l > 0);
    this.parts.forEach((p) => {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (!p.sm) p.vy += 120 * dt;
      p.l -= dt * (p.d || 1.3);
      if (p.r) p.r += (p.g || 0) * dt;
      X.globalAlpha = Math.max(0, p.l) * (p.sm ? 0.55 : 1);
      X.fillStyle = p.c;
      if (p.r) {
        X.beginPath();
        X.arc(p.x, p.y, p.r, 0, 6.3);
        X.fill();
      } else {
        X.fillRect(p.x, p.y, 4, 4);
      }
    });
    X.globalAlpha = 1;

    this.rafId = window.requestAnimationFrame(this.loop);
  };
}
