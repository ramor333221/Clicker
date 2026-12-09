/** The phone number callers dial, shown on the projector. Set NEXT_PUBLIC_DIAL_NUMBER at build time. */
export const DIAL_NUMBER = process.env.NEXT_PUBLIC_DIAL_NUMBER || '[מספר הקו]';

/**
 * Where the realtime socket connects. Empty = this site (production, behind Caddy).
 * In development the API runs on its own port.
 */
export const SOCKET_URL =
  process.env.NEXT_PUBLIC_SOCKET_URL ??
  (process.env.NODE_ENV === 'development' ? 'http://localhost:3001' : '');

/** Answer-key colours, by key 1-4. */
export const KEY_COLORS = ['#6C8CFF', '#FFC94D', '#3DDBB0', '#FF7A6B'] as const;

/** 482913 -> "482 913" */
export function formatPin(pin: string): string {
  return `${pin.slice(0, 3)} ${pin.slice(3)}`;
}
