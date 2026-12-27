import {
  addDoc,
  collection,
  doc,
  getDoc,
  limitToLast,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import {FigType} from '../game/types';
import {db, ensureFirestoreOnline, handleFirestoreError, OperationType} from './firebase';
import {getLiaraWsUrl, isUsingLiaraServer, LIARA_SERVER_URL} from './onlineConfig';

async function liaraFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${LIARA_SERVER_URL}${path}`, {
    headers: {'Content-Type': 'application/json', ...(init?.headers || {})},
    ...init,
  });
  let body: Record<string, unknown> = {};
  try {
    body = (await res.json()) as Record<string, unknown>;
  } catch {
    // Non-JSON response
  }
  if (!res.ok) {
    throw new Error(
      typeof body.error === 'string' && body.error
        ? body.error
        : 'خطا در ارتباط با سرور داخلی بازی.',
    );
  }
  return body as T;
}

function subscribeLiaraChannel<T>(
  roomId: string,
  channel: 'sub-room' | 'sub-messages',
  msgType: 'room' | 'messages',
  restPath: string,
  extract: (payload: Record<string, unknown>) => T | undefined,
  onData: (data: T) => void,
  onError: (err: Error) => void,
): () => void {
  let closed = false;
  let ws: WebSocket | null = null;
  let reconnectTimer: number | null = null;
  let pingTimer: number | null = null;
  let pollTimer: number | null = null;
  let wsConnected = false;

  const pullRest = () => {
    if (closed) return;
    void liaraFetch<Record<string, unknown>>(restPath)
      .then((json) => {
        const val = extract(json);
        if (!closed && val !== undefined) onData(val);
      })
      .catch((err: unknown) => {
        if (!closed) onError(err instanceof Error ? err : new Error('خطای شبکه'));
      });
  };

  const stopPolling = () => {
    if (pollTimer != null) {
      window.clearInterval(pollTimer);
      pollTimer = null;
    }
  };

  const startPolling = () => {
    if (closed || pollTimer != null) return;
    pollTimer = window.setInterval(pullRest, 2500);
  };

  const connect = () => {
    if (closed) return;
    try {
      const url = getLiaraWsUrl();
      ws = new WebSocket(url);
      ws.onopen = () => {
        if (closed) {
          ws?.close();
          return;
        }
        wsConnected = true;
        stopPolling();
        ws?.send(JSON.stringify({type: channel, roomId}));
        if (pingTimer != null) window.clearInterval(pingTimer);
        pingTimer = window.setInterval(() => {
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({type: 'ping'}));
          }
        }, 20000);
      };
      ws.onmessage = (ev) => {
        if (closed) return;
        try {
          const payload = JSON.parse(String(ev.data)) as Record<string, unknown>;
          if (payload.type === msgType) {
            const val = extract(payload);
            if (val !== undefined) onData(val);
          }
        } catch {
          // Ignore malformed WS packets
        }
      };
      const scheduleReconnect = () => {
        wsConnected = false;
        if (pingTimer != null) {
          window.clearInterval(pingTimer);
          pingTimer = null;
        }
        if (closed) return;
        startPolling();
        if (reconnectTimer != null) window.clearTimeout(reconnectTimer);
        reconnectTimer = window.setTimeout(connect, 2000);
      };
      ws.onclose = scheduleReconnect;
      ws.onerror = () => {
        if (!wsConnected) startPolling();
      };
    } catch {
      startPolling();
      reconnectTimer = window.setTimeout(connect, 2500);
    }
  };

  pullRest();
  connect();

  return () => {
    closed = true;
    stopPolling();
    if (reconnectTimer != null) window.clearTimeout(reconnectTimer);
    if (pingTimer != null) window.clearInterval(pingTimer);
    try {
      ws?.close();
    } catch {
      // Ignore close errors
    }
  };
}

export type OnlineRole = 'p1' | 'p2';
export type OnlineStatus = 'waiting' | 'placing' | 'playing' | 'finished';

export interface OnlineFigure {
  t: FigType;
  x: number;
  y: number;
  dead: number;
  sh: number;
}

export interface OnlineShot {
  id: string;
  by: OnlineRole;
  x: number;
  y: number;
  tx: number;
  ty: number;
  mt: 'rocket' | 'dart' | 'shell' | 'comet' | 'heavy';
  hit: boolean;
  shieldBreak: boolean;
}

export interface OnlinePuState {
  d: boolean;
  s: boolean;
  c?: boolean;
}

export interface OnlineRoomDoc {
  roomId: string;
  hostToken: string;
  guestToken: string;
  status: OnlineStatus;
  stage: 1 | 2;
  n: number;
  maxPerType: number;
  turn: OnlineRole;
  p1Ready: boolean;
  p2Ready: boolean;
  p1Figures: OnlineFigure[];
  p2Figures: OnlineFigure[];
  p1Pu: OnlinePuState;
  p2Pu: OnlinePuState;
  shotsLeft: number;
  lastShot: OnlineShot | null;
  winner: '' | OnlineRole;
  winsP1: number;
  winsP2: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

const TOKEN_KEY = 'pw-player-token';

export function getPlayerToken(): string {
  try {
    let tok = localStorage.getItem(TOKEN_KEY);
    if (!tok || tok.length < 8) {
      tok = 'pw_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
      localStorage.setItem(TOKEN_KEY, tok);
    }
    return tok;
  } catch {
    return 'pw_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
  }
}

export function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export function normalizeRoomCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

export async function createOnlineRoom(
  stage: 1 | 2,
  n: number,
  maxPerType: number,
): Promise<{roomId: string; token: string}> {
  if (isUsingLiaraServer()) {
    const token = getPlayerToken();
    const res = await liaraFetch<{roomId: string; token: string}>('/api/rooms', {
      method: 'POST',
      body: JSON.stringify({stage, n, maxPerType, token}),
    });
    return {roomId: res.roomId, token: res.token};
  }
  await ensureFirestoreOnline();
  const token = getPlayerToken();
  let roomId = generateRoomCode();

  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const existingSnap = await getDoc(doc(db, 'rooms', roomId));
      if (!existingSnap.exists()) break;
      roomId = generateRoomCode();
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `rooms/${roomId}`);
    }
  }

  const path = `rooms/${roomId}`;
  try {
    await setDoc(doc(db, 'rooms', roomId), {
      roomId,
      hostToken: token,
      guestToken: '',
      status: 'waiting',
      stage,
      n: Math.min(8, Math.max(1, Math.round(n))),
      maxPerType: Math.min(8, Math.max(1, Math.round(maxPerType))),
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
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {roomId, token};
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function joinOnlineRoom(
  rawCode: string,
): Promise<{roomId: string; role: OnlineRole; room: OnlineRoomDoc}> {
  const roomId = normalizeRoomCode(rawCode);
  if (roomId.length < 4) {
    throw new Error('کد اتاق نامعتبر است.');
  }
  if (isUsingLiaraServer()) {
    const token = getPlayerToken();
    return liaraFetch<{roomId: string; role: OnlineRole; room: OnlineRoomDoc}>(
      `/api/rooms/${roomId}/join`,
      {
        method: 'POST',
        body: JSON.stringify({token}),
      },
    );
  }
  await ensureFirestoreOnline();
  const token = getPlayerToken();
  const path = `rooms/${roomId}`;
  const ref = doc(db, 'rooms', roomId);

  let snap;
  try {
    snap = await getDoc(ref);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }

  if (!snap.exists()) {
    throw new Error('اتاقی با این کد پیدا نشد.');
  }

  const data = snap.data() as OnlineRoomDoc;
  if (data.hostToken === token) {
    return {roomId, role: 'p1', room: data};
  }
  if (data.guestToken === token) {
    return {roomId, role: 'p2', room: data};
  }
  if (data.status !== 'waiting' || data.guestToken !== '') {
    throw new Error('این اتاق پر است.');
  }

  try {
    await updateDoc(ref, {
      guestToken: token,
      status: 'placing',
      updatedAt: serverTimestamp(),
    });
    return {roomId, role: 'p2', room: {...data, guestToken: token, status: 'placing'}};
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export function subscribeOnlineRoom(
  roomId: string,
  onData: (room: OnlineRoomDoc) => void,
  onError: (err: Error) => void,
): () => void {
  if (isUsingLiaraServer()) {
    return subscribeLiaraChannel<OnlineRoomDoc>(
      roomId,
      'sub-room',
      'room',
      `/api/rooms/${roomId}`,
      (payload) => payload.room as OnlineRoomDoc | undefined,
      onData,
      onError,
    );
  }
  return onSnapshot(
    doc(db, 'rooms', roomId),
    (snap) => {
      if (snap.exists()) {
        onData(snap.data() as OnlineRoomDoc);
      }
    },
    (err) => {
      onError(err);
    },
  );
}

export async function submitOnlinePlacement(
  roomId: string,
  role: OnlineRole,
  figures: OnlineFigure[],
  otherReady: boolean,
): Promise<void> {
  if (isUsingLiaraServer()) {
    await liaraFetch(`/api/rooms/${roomId}/placement`, {
      method: 'POST',
      body: JSON.stringify({token: getPlayerToken(), figures}),
    });
    return;
  }
  const path = `rooms/${roomId}`;
  const patch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (role === 'p1') {
    patch.p1Figures = figures;
    patch.p1Ready = true;
  } else {
    patch.p2Figures = figures;
    patch.p2Ready = true;
  }
  if (otherReady) {
    patch.status = 'playing';
    patch.turn = 'p1';
    patch.shotsLeft = 1;
  }
  try {
    await updateDoc(doc(db, 'rooms', roomId), patch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateOnlinePowerUp(
  roomId: string,
  role: OnlineRole,
  pu: OnlinePuState,
  shotsLeft?: number,
  ownFigures?: OnlineFigure[],
): Promise<void> {
  if (isUsingLiaraServer()) {
    await liaraFetch(`/api/rooms/${roomId}/powerup`, {
      method: 'POST',
      body: JSON.stringify({token: getPlayerToken(), pu, shotsLeft, ownFigures}),
    });
    return;
  }
  const path = `rooms/${roomId}`;
  const patch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (role === 'p1') {
    patch.p1Pu = pu;
    if (ownFigures) patch.p1Figures = ownFigures;
  } else {
    patch.p2Pu = pu;
    if (ownFigures) patch.p2Figures = ownFigures;
  }
  if (shotsLeft != null) {
    patch.shotsLeft = shotsLeft;
  }
  try {
    await updateDoc(doc(db, 'rooms', roomId), patch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function commitOnlineShot(
  roomId: string,
  targetRole: OnlineRole,
  updatedTargetFigures: OnlineFigure[],
  lastShot: OnlineShot,
  nextTurn: OnlineRole,
  nextShotsLeft: number,
  finishedWinner: '' | OnlineRole,
  winsP1: number,
  winsP2: number,
): Promise<void> {
  if (isUsingLiaraServer()) {
    await liaraFetch(`/api/rooms/${roomId}/shot`, {
      method: 'POST',
      body: JSON.stringify({
        token: getPlayerToken(),
        targetRole,
        updatedTargetFigures,
        lastShot,
        nextTurn,
        nextShotsLeft,
        finishedWinner,
        winsP1,
        winsP2,
      }),
    });
    return;
  }
  const path = `rooms/${roomId}`;
  const patch: Record<string, unknown> = {
    lastShot,
    turn: nextTurn,
    shotsLeft: nextShotsLeft,
    updatedAt: serverTimestamp(),
  };
  if (targetRole === 'p1') patch.p1Figures = updatedTargetFigures;
  else patch.p2Figures = updatedTargetFigures;

  if (finishedWinner) {
    patch.status = 'finished';
    patch.winner = finishedWinner;
    patch.winsP1 = winsP1;
    patch.winsP2 = winsP2;
  }

  try {
    await updateDoc(doc(db, 'rooms', roomId), patch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function requestOnlineRematch(roomId: string): Promise<void> {
  if (isUsingLiaraServer()) {
    await liaraFetch(`/api/rooms/${roomId}/rematch`, {
      method: 'POST',
      body: JSON.stringify({token: getPlayerToken()}),
    });
    return;
  }
  const path = `rooms/${roomId}`;
  try {
    await updateDoc(doc(db, 'rooms', roomId), {
      status: 'placing',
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
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export type RoomMessageType = 'text' | 'emoji' | 'voice';

export interface RoomMessage {
  id: string;
  roomId: string;
  senderRole: OnlineRole;
  senderToken: string;
  type: RoomMessageType;
  text: string;
  emoji: string;
  audioData: string;
  durationSec: number;
  shotId: string;
  createdAt?: Timestamp;
}

export const QUICK_EMOJIS: readonly string[] = ['🔥', '😂', '😱', '🎯', '😎', '💥', '👏', '😢'];

export function subscribeRoomMessages(
  roomId: string,
  onData: (messages: RoomMessage[]) => void,
  onError: (err: Error) => void,
): () => void {
  if (isUsingLiaraServer()) {
    return subscribeLiaraChannel<RoomMessage[]>(
      roomId,
      'sub-messages',
      'messages',
      `/api/rooms/${roomId}/messages`,
      (payload) => (Array.isArray(payload.messages) ? (payload.messages as RoomMessage[]) : undefined),
      onData,
      onError,
    );
  }
  const q = query(
    collection(db, 'rooms', roomId, 'messages'),
    orderBy('createdAt', 'asc'),
    limitToLast(50),
  );
  return onSnapshot(
    q,
    (snap) => {
      const items: RoomMessage[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<RoomMessage, 'id'>),
      }));
      onData(items);
    },
    (err) => {
      onError(err);
    },
  );
}

export async function sendRoomTextMessage(
  roomId: string,
  role: OnlineRole,
  rawText: string,
): Promise<void> {
  const text = rawText.trim().slice(0, 300);
  if (!text) return;
  if (isUsingLiaraServer()) {
    await liaraFetch(`/api/rooms/${roomId}/messages`, {
      method: 'POST',
      body: JSON.stringify({token: getPlayerToken(), type: 'text', text}),
    });
    return;
  }
  const path = `rooms/${roomId}/messages`;
  try {
    await addDoc(collection(db, 'rooms', roomId, 'messages'), {
      roomId,
      senderRole: role,
      senderToken: getPlayerToken(),
      type: 'text',
      text,
      emoji: '',
      audioData: '',
      durationSec: 0,
      shotId: '',
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function sendRoomEmojiReaction(
  roomId: string,
  role: OnlineRole,
  emoji: string,
  shotId = '',
): Promise<void> {
  const safeEmoji = emoji.trim().slice(0, 16);
  if (!safeEmoji) return;
  if (isUsingLiaraServer()) {
    await liaraFetch(`/api/rooms/${roomId}/messages`, {
      method: 'POST',
      body: JSON.stringify({
        token: getPlayerToken(),
        type: 'emoji',
        emoji: safeEmoji,
        shotId: shotId.slice(0, 40),
      }),
    });
    return;
  }
  const path = `rooms/${roomId}/messages`;
  try {
    await addDoc(collection(db, 'rooms', roomId, 'messages'), {
      roomId,
      senderRole: role,
      senderToken: getPlayerToken(),
      type: 'emoji',
      text: '',
      emoji: safeEmoji,
      audioData: '',
      durationSec: 0,
      shotId: shotId.slice(0, 40),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function sendRoomVoiceMessage(
  roomId: string,
  role: OnlineRole,
  audioData: string,
  durationSec: number,
): Promise<void> {
  if (!audioData.startsWith('data:audio/') || audioData.length > 220000) {
    throw new Error('حجم پیام صوتی بیش از حد مجاز است.');
  }
  if (isUsingLiaraServer()) {
    await liaraFetch(`/api/rooms/${roomId}/messages`, {
      method: 'POST',
      body: JSON.stringify({
        token: getPlayerToken(),
        type: 'voice',
        audioData,
        durationSec: Math.min(30, Math.max(0.5, Math.round(durationSec * 10) / 10)),
      }),
    });
    return;
  }
  const path = `rooms/${roomId}/messages`;
  try {
    await addDoc(collection(db, 'rooms', roomId, 'messages'), {
      roomId,
      senderRole: role,
      senderToken: getPlayerToken(),
      type: 'voice',
      text: '',
      emoji: '',
      audioData,
      durationSec: Math.min(30, Math.max(0.5, Math.round(durationSec * 10) / 10)),
      shotId: '',
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function reportRoomMessage(
  roomId: string,
  messageId: string,
  reason = 'inappropriate',
): Promise<void> {
  if (isUsingLiaraServer()) {
    await liaraFetch('/api/reports', {
      method: 'POST',
      body: JSON.stringify({
        roomId: normalizeRoomCode(roomId),
        messageId: messageId.slice(0, 64),
        reporterToken: getPlayerToken(),
        reason: reason.slice(0, 40),
      }),
    });
    return;
  }
  const path = 'reports';
  try {
    await addDoc(collection(db, 'reports'), {
      roomId: normalizeRoomCode(roomId),
      messageId: messageId.slice(0, 64),
      reporterToken: getPlayerToken(),
      reason: reason.slice(0, 40),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

