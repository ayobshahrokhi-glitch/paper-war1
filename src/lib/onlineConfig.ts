/**
 * Runtime endpoint selector for Paper War online backend.
 *
 * When VITE_LIARA_SERVER_URL is set (for example: https://paper-war-server.liara.run),
 * online rooms, chat, voice messages, reports, and leaderboard use the domestic
 * Iranian Node.js + WebSocket server hosted on Liara instead of Firebase Firestore.
 * When empty, the app seamlessly uses Firebase Firestore.
 */

const rawUrl = (import.meta.env.VITE_LIARA_SERVER_URL as string | undefined) || '';

export const LIARA_SERVER_URL = rawUrl.trim().replace(/\/+$/, '');

export function isUsingLiaraServer(): boolean {
  return /^https?:\/\//i.test(LIARA_SERVER_URL);
}

export function getLiaraWsUrl(): string {
  if (!isUsingLiaraServer()) return '';
  return LIARA_SERVER_URL.replace(/^http/i, 'ws') + '/ws';
}
