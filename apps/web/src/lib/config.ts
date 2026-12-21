/**
 * Where the realtime socket connects. Empty = this site (production, behind Caddy).
 * In development the API runs on its own port.
 */
export const SOCKET_URL =
  process.env.NEXT_PUBLIC_SOCKET_URL ??
  (process.env.NODE_ENV === 'development' ? 'http://localhost:3001' : '');

/**
 * How live screens follow a game: `socket` (pushed updates, needs a long-running API) or `poll`
 * (refresh every POLL_MS, for serverless hosting such as Vercel). Set at build time.
 */
export const LIVE_MODE: 'socket' | 'poll' =
  process.env.NEXT_PUBLIC_LIVE_MODE === 'poll' ? 'poll' : 'socket';
export const POLL_MS = 1_500;

/** Answer-key colours, by key 1-4. */
export const KEY_COLORS = ['#6C8CFF', '#FFC94D', '#3DDBB0', '#FF7A6B'] as const;

/** 482913 -> "482 913"; a code that is not open yet -> "******" */
export function formatPin(pin: string | null): string {
  if (!pin) return '******';
  return `${pin.slice(0, 3)} ${pin.slice(3)}`;
}
