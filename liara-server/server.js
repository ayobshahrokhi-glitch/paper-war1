'use strict';

const fs = require('fs');
const http = require('http');
const path = require('path');
const express = require('express');
const cors = require('cors');
const {WebSocketServer} = require('ws');

const PORT = Number(process.env.PORT) || 3000;
const MAX_ROOMS = 500;
const ROOM_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const MAX_MESSAGES_PER_ROOM = 50;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const LEADERBOARD_FILE = path.join(DATA_DIR, 'leaderboard.json');

const app = express();
app.disable('x-powered-by');
app.use(cors({origin: '*'}));
app.use(express.json({limit: '320kb'}));

// ---- Simple in-memory rate limit (per IP, per minute) ----
const rateBuckets = new Map();
setInterval(() => rateBuckets.clear(), 60 * 1000).unref();
app.use((req, res, next) => {
  if (req.path === '/' || req.path === '/health') return next();
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'anon').split(',')[0].trim();
  const count = (rateBuckets.get(ip) || 0) + 1;
  rateBuckets.set(ip, count);
  if (count > 240) {
    return res.status(429).json({error: 'تعداد درخواست‌ها زیاد است؛ کمی صبر کنید.'});
  }
  next();
});

// ---- State ----
/** @type {Map<string, any>} */
const rooms = new Map();
/** @type {Map<string, any[]>} */
const roomMessages = new Map();
/** @type {Map<string, Set<import('ws').WebSocket>>} */
const roomSubscribers = new Map();
/** @type {Map<string, Set<import('ws').WebSocket>>} */
const msgSubscribers = new Map();
/** @type {Map<string, any>} */
const leaderboard = new Map();
/** @type {any[]} */
const reports = [];

function loadLeaderboard() {
  try {
    if (fs.existsSync(LEADERBOARD_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(LEADERBOARD_FILE, 'utf8'));
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && typeof item.playerId === 'string') {
            leaderboard.set(item.playerId, item);
          }
        }
      }
    }
  } catch {
    // Fallback cleanly to empty in-memory leaderboard
  }
}

let saveTimer = null;
function scheduleSaveLeaderboard() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      fs.mkdirSync(DATA_DIR, {recursive: true});
      const items = Array.from(leaderboard.values())
        .sort((a, b) => b.wins - a.wins || b.bestScore - a.bestScore)
        .slice(0, 500);
      fs.writeFileSync(LEADERBOARD_FILE, JSON.stringify(items), 'utf8');
    } catch {
      // Optional persistent disk may not be mounted; keep running in memory
    }
  }, 1500);
}

loadLeaderboard();

// Periodic cleanup of old rooms
setInterval(() => {
  const cutoff = Date.now() - ROOM_TTL_MS;
  for (const [id, room] of rooms.entries()) {
    if ((room.updatedAtMs || 0) < cutoff) {
      rooms.delete(id);
      roomMessages.delete(id);
      roomSubscribers.delete(id);
      msgSubscribers.delete(id);
    }
  }
}, 15 * 60 * 1000).unref();

// ---- Helpers ----
function normalizeRoomCode(input) {
  return String(input || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function sanitizeFigures(raw) {
  if (!Array.isArray(raw)) return [];
  const allowed = new Set(['tank', 'plane', 'heli', 'man', 'truck']);
  return raw.slice(0, 12).map((f) => ({
    t: allowed.has(f?.t) ? f.t : 'tank',
    x: Number.isFinite(f?.x) ? Math.round(Math.max(0, Math.min(400, f.x))) : 200,
    y: Number.isFinite(f?.y) ? Math.round(Math.max(0, Math.min(640, f.y))) : 320,
    dead: f?.dead ? 1 : 0,
    sh: f?.sh ? 1 : 0,
  }));
}

function sanitizePu(raw) {
  return {
    d: Boolean(raw?.d),
    s: Boolean(raw?.s),
    c: raw?.c === false ? false : true,
  };
}

function sanitizeShot(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const allowedMt = new Set(['rocket', 'dart', 'shell', 'comet', 'heavy']);
  return {
    id: String(raw.id || '').slice(0, 48),
    by: raw.by === 'p2' ? 'p2' : 'p1',
    x: Number.isFinite(raw.x) ? Math.round(raw.x) : 200,
    y: Number.isFinite(raw.y) ? Math.round(raw.y) : 320,
    tx: Number.isFinite(raw.tx) ? Math.round(raw.tx) : 200,
    ty: Number.isFinite(raw.ty) ? Math.round(raw.ty) : 320,
    mt: allowedMt.has(raw.mt) ? raw.mt : 'rocket',
    hit: Boolean(raw.hit),
    shieldBreak: Boolean(raw.shieldBreak),
  };
}

function getRoomRole(room, token) {
  if (!token || typeof token !== 'string') return null;
  if (room.hostToken === token) return 'p1';
  if (room.guestToken === token) return 'p2';
  return null;
}

function publicRoom(room) {
  return {...room};
}

function wsSend(set, payload) {
  if (!set || set.size === 0) return;
  const data = JSON.stringify(payload);
  for (const ws of set) {
    if (ws.readyState === 1) {
      try {
        ws.send(data);
      } catch {
        // Ignore broken client sockets
      }
    }
  }
}

function broadcastRoom(roomId) {
  const room = rooms.get(roomId);
  if (!room) return;
  wsSend(roomSubscribers.get(roomId), {type: 'room', room: publicRoom(room)});
}

function broadcastMessages(roomId) {
  const list = roomMessages.get(roomId) || [];
  wsSend(msgSubscribers.get(roomId), {type: 'messages', messages: list});
}

// ---- Health check ----
app.get('/', (_req, res) => {
  res.json({ok: true, service: 'paper-war-online', rooms: rooms.size, playersOnBoard: leaderboard.size});
});

app.get('/health', (_req, res) => {
  res.json({ok: true});
});

// ---- Rooms API ----
app.post('/api/rooms', (req, res) => {
  if (rooms.size >= MAX_ROOMS) {
    const oldest = Array.from(rooms.entries()).sort((a, b) => (a[1].updatedAtMs || 0) - (b[1].updatedAtMs || 0))[0];
    if (oldest) {
      rooms.delete(oldest[0]);
      roomMessages.delete(oldest[0]);
    }
  }

  const token = String(req.body?.token || '').trim().slice(0, 80);
  if (token.length < 8) {
    return res.status(400).json({error: 'شناسه بازیکن نامعتبر است.'});
  }

  let roomId = generateRoomCode();
  for (let i = 0; i < 8 && rooms.has(roomId); i++) {
    roomId = generateRoomCode();
  }

  const stage = req.body?.stage === 2 ? 2 : 1;
  const n = Math.min(8, Math.max(1, Math.round(Number(req.body?.n) || 5)));
  const maxPerType = Math.min(8, Math.max(1, Math.round(Number(req.body?.maxPerType) || 2)));
  const nowMs = Date.now();

  const room = {
    roomId,
    hostToken: token,
    guestToken: '',
    status: 'waiting',
    stage,
    n,
    maxPerType,
    turn: 'p1',
    p1Ready: false,
    p2Ready: false,
    p1Figures: [],
    p2Figures: [],
    p1Pu: {d: true, s: true, c: true},
    p2Pu: {d: true, s: true, c: true},
    shotsLeft: 1,
    lastShot: null,
    winner: '',
    winsP1: 0,
    winsP2: 0,
    createdAtMs: nowMs,
    updatedAtMs: nowMs,
  };

  rooms.set(roomId, room);
  roomMessages.set(roomId, []);
  res.status(201).json({roomId, token, room: publicRoom(room)});
});

app.post('/api/rooms/:roomId/join', (req, res) => {
  const roomId = normalizeRoomCode(req.params.roomId);
  const token = String(req.body?.token || '').trim().slice(0, 80);
  if (roomId.length < 4) return res.status(400).json({error: 'کد اتاق نامعتبر است.'});
  if (token.length < 8) return res.status(400).json({error: 'شناسه بازیکن نامعتبر است.'});

  const room = rooms.get(roomId);
  if (!room) return res.status(404).json({error: 'اتاقی با این کد پیدا نشد.'});

  if (room.hostToken === token) {
    return res.json({roomId, role: 'p1', room: publicRoom(room)});
  }
  if (room.guestToken === token) {
    return res.json({roomId, role: 'p2', room: publicRoom(room)});
  }
  if (room.status !== 'waiting' || room.guestToken !== '') {
    return res.status(409).json({error: 'این اتاق پر است.'});
  }

  room.guestToken = token;
  room.status = 'placing';
  room.updatedAtMs = Date.now();
  broadcastRoom(roomId);
  res.json({roomId, role: 'p2', room: publicRoom(room)});
});

app.get('/api/rooms/:roomId', (req, res) => {
  const roomId = normalizeRoomCode(req.params.roomId);
  const room = rooms.get(roomId);
  if (!room) return res.status(404).json({error: 'اتاق پیدا نشد.'});
  res.json({room: publicRoom(room)});
});

app.post('/api/rooms/:roomId/placement', (req, res) => {
  const roomId = normalizeRoomCode(req.params.roomId);
  const room = rooms.get(roomId);
  if (!room) return res.status(404).json({error: 'اتاق پیدا نشد.'});

  const role = getRoomRole(room, req.body?.token);
  if (!role) return res.status(403).json({error: 'دسترسی غیرمجاز.'});

  const figures = sanitizeFigures(req.body?.figures);
  if (role === 'p1') {
    room.p1Figures = figures;
    room.p1Ready = true;
  } else {
    room.p2Figures = figures;
    room.p2Ready = true;
  }

  if (room.p1Ready && room.p2Ready) {
    room.status = 'playing';
    room.turn = 'p1';
    room.shotsLeft = 1;
  }
  room.updatedAtMs = Date.now();
  broadcastRoom(roomId);
  res.json({ok: true, room: publicRoom(room)});
});

app.post('/api/rooms/:roomId/powerup', (req, res) => {
  const roomId = normalizeRoomCode(req.params.roomId);
  const room = rooms.get(roomId);
  if (!room) return res.status(404).json({error: 'اتاق پیدا نشد.'});

  const role = getRoomRole(room, req.body?.token);
  if (!role) return res.status(403).json({error: 'دسترسی غیرمجاز.'});

  const pu = sanitizePu(req.body?.pu);
  if (role === 'p1') {
    room.p1Pu = pu;
    if (Array.isArray(req.body?.ownFigures)) room.p1Figures = sanitizeFigures(req.body.ownFigures);
  } else {
    room.p2Pu = pu;
    if (Array.isArray(req.body?.ownFigures)) room.p2Figures = sanitizeFigures(req.body.ownFigures);
  }

  if (Number.isFinite(req.body?.shotsLeft)) {
    room.shotsLeft = Math.max(1, Math.min(5, Math.round(req.body.shotsLeft)));
  }
  room.updatedAtMs = Date.now();
  broadcastRoom(roomId);
  res.json({ok: true, room: publicRoom(room)});
});

app.post('/api/rooms/:roomId/shot', (req, res) => {
  const roomId = normalizeRoomCode(req.params.roomId);
  const room = rooms.get(roomId);
  if (!room) return res.status(404).json({error: 'اتاق پیدا نشد.'});

  const role = getRoomRole(room, req.body?.token);
  if (!role) return res.status(403).json({error: 'دسترسی غیرمجاز.'});

  const targetRole = req.body?.targetRole === 'p1' ? 'p1' : 'p2';
  const updatedTarget = sanitizeFigures(req.body?.updatedTargetFigures);
  if (targetRole === 'p1') room.p1Figures = updatedTarget;
  else room.p2Figures = updatedTarget;

  room.lastShot = sanitizeShot(req.body?.lastShot);
  room.turn = req.body?.nextTurn === 'p2' ? 'p2' : 'p1';
  room.shotsLeft = Math.max(0, Math.min(5, Math.round(Number(req.body?.nextShotsLeft) || 1)));

  const winner = req.body?.finishedWinner;
  if (winner === 'p1' || winner === 'p2') {
    room.status = 'finished';
    room.winner = winner;
    room.winsP1 = Math.max(0, Math.round(Number(req.body?.winsP1) || 0));
    room.winsP2 = Math.max(0, Math.round(Number(req.body?.winsP2) || 0));
  }
  room.updatedAtMs = Date.now();
  broadcastRoom(roomId);
  res.json({ok: true, room: publicRoom(room)});
});

app.post('/api/rooms/:roomId/rematch', (req, res) => {
  const roomId = normalizeRoomCode(req.params.roomId);
  const room = rooms.get(roomId);
  if (!room) return res.status(404).json({error: 'اتاق پیدا نشد.'});

  const role = getRoomRole(room, req.body?.token);
  if (!role) return res.status(403).json({error: 'دسترسی غیرمجاز.'});

  room.status = 'placing';
  room.turn = 'p1';
  room.p1Ready = false;
  room.p2Ready = false;
  room.p1Figures = [];
  room.p2Figures = [];
  room.p1Pu = {d: true, s: true, c: true};
  room.p2Pu = {d: true, s: true, c: true};
  room.shotsLeft = 1;
  room.lastShot = null;
  room.winner = '';
  room.updatedAtMs = Date.now();
  broadcastRoom(roomId);
  res.json({ok: true, room: publicRoom(room)});
});

// ---- Chat / Emoji / Voice Messages API ----
app.get('/api/rooms/:roomId/messages', (req, res) => {
  const roomId = normalizeRoomCode(req.params.roomId);
  res.json({messages: roomMessages.get(roomId) || []});
});

app.post('/api/rooms/:roomId/messages', (req, res) => {
  const roomId = normalizeRoomCode(req.params.roomId);
  const room = rooms.get(roomId);
  if (!room) return res.status(404).json({error: 'اتاق پیدا نشد.'});

  const role = getRoomRole(room, req.body?.token);
  if (!role) return res.status(403).json({error: 'دسترسی غیرمجاز.'});

  const type = req.body?.type;
  if (type !== 'text' && type !== 'emoji' && type !== 'voice') {
    return res.status(400).json({error: 'نوع پیام نامعتبر است.'});
  }

  let text = '';
  let emoji = '';
  let audioData = '';
  let durationSec = 0;

  if (type === 'text') {
    text = String(req.body?.text || '').trim().slice(0, 300);
    if (!text) return res.status(400).json({error: 'متن پیام خالی است.'});
  } else if (type === 'emoji') {
    emoji = String(req.body?.emoji || '').trim().slice(0, 16);
    if (!emoji) return res.status(400).json({error: 'ایموجی نامعتبر است.'});
  } else {
    audioData = String(req.body?.audioData || '');
    if (!audioData.startsWith('data:audio/') || audioData.length > 220000) {
      return res.status(400).json({error: 'حجم پیام صوتی بیش از حد مجاز است.'});
    }
    durationSec = Math.min(30, Math.max(0.5, Math.round((Number(req.body?.durationSec) || 1) * 10) / 10));
  }

  const msg = {
    id: 'm_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
    roomId,
    senderRole: role,
    senderToken: req.body.token,
    type,
    text,
    emoji,
    audioData,
    durationSec,
    shotId: String(req.body?.shotId || '').slice(0, 40),
    createdAtMs: Date.now(),
  };

  let list = roomMessages.get(roomId);
  if (!list) {
    list = [];
    roomMessages.set(roomId, list);
  }
  list.push(msg);
  if (list.length > MAX_MESSAGES_PER_ROOM) {
    list.splice(0, list.length - MAX_MESSAGES_PER_ROOM);
  }

  room.updatedAtMs = Date.now();
  broadcastMessages(roomId);
  res.status(201).json({ok: true, message: msg});
});

// ---- Reports ----
app.post('/api/reports', (req, res) => {
  reports.push({
    roomId: normalizeRoomCode(req.body?.roomId),
    messageId: String(req.body?.messageId || '').slice(0, 64),
    reporterToken: String(req.body?.reporterToken || '').slice(0, 80),
    reason: String(req.body?.reason || 'inappropriate').slice(0, 40),
    createdAtMs: Date.now(),
  });
  if (reports.length > 200) reports.shift();
  res.json({ok: true});
});

// ---- Leaderboard ----
app.post('/api/leaderboard', (req, res) => {
  const playerId = String(req.body?.playerId || '').trim().slice(0, 80);
  if (playerId.length < 8) return res.status(400).json({error: 'شناسه بازیکن نامعتبر است.'});
  const wins = Math.max(0, Math.floor(Number(req.body?.wins) || 0));
  const losses = Math.max(0, Math.floor(Number(req.body?.losses) || 0));
  const entry = {
    playerId,
    nickname: String(req.body?.nickname || 'فرمانده').trim().slice(0, 24) || 'فرمانده',
    wins,
    losses,
    matches: wins + losses,
    bestScore: Math.max(0, Math.floor(Number(req.body?.bestScore) || 0)),
    updatedAtMs: Date.now(),
  };
  leaderboard.set(playerId, entry);
  scheduleSaveLeaderboard();
  res.json({ok: true, entry});
});

app.get('/api/leaderboard', (req, res) => {
  const maxItems = Math.min(100, Math.max(1, Math.floor(Number(req.query.limit) || 25)));
  const items = Array.from(leaderboard.values())
    .sort((a, b) => b.wins - a.wins || b.bestScore - a.bestScore)
    .slice(0, maxItems);
  res.json({items});
});

// ---- HTTP + WebSocket Server ----
const server = http.createServer(app);
const wss = new WebSocketServer({server, path: '/ws'});

function addToSet(map, key, ws) {
  let set = map.get(key);
  if (!set) {
    set = new Set();
    map.set(key, set);
  }
  set.add(ws);
}

function removeSocket(ws) {
  for (const map of [roomSubscribers, msgSubscribers]) {
    for (const [key, set] of map.entries()) {
      set.delete(ws);
      if (set.size === 0) map.delete(key);
    }
  }
}

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => {
    ws.isAlive = true;
  });

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(String(raw));
      if (msg.type === 'sub-room' && msg.roomId) {
        const roomId = normalizeRoomCode(msg.roomId);
        addToSet(roomSubscribers, roomId, ws);
        const room = rooms.get(roomId);
        if (room) ws.send(JSON.stringify({type: 'room', room: publicRoom(room)}));
      } else if (msg.type === 'sub-messages' && msg.roomId) {
        const roomId = normalizeRoomCode(msg.roomId);
        addToSet(msgSubscribers, roomId, ws);
        ws.send(JSON.stringify({type: 'messages', messages: roomMessages.get(roomId) || []}));
      } else if (msg.type === 'ping') {
        ws.send(JSON.stringify({type: 'pong'}));
      }
    } catch {
      // Ignore malformed packets
    }
  });

  ws.on('close', () => removeSocket(ws));
  ws.on('error', () => removeSocket(ws));
});

// Heartbeat to keep Liara reverse proxy WebSockets alive
setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    try {
      ws.ping();
    } catch {
      ws.terminate();
    }
  }
}, 25000).unref();

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Paper War Liara server listening on port ${PORT}`);
});
