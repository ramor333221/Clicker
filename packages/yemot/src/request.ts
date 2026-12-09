/**
 * A request from a Yemot API extension, parsed into typed fields.
 *
 * On every step Yemot sends the call's identifiers plus every value collected so far in
 * the call, each under the name we gave it in an earlier `read` command.
 */
export interface YemotRequest {
  /** Yemot's call identifier: stable for the whole call. */
  callId: string;
  /** Caller's number as digits, or null when the number is hidden. */
  phone: string | null;
  /** The number the caller dialled. */
  dialled: string | null;
  /** The final request of a call, sent after the caller hangs up. */
  hangup: boolean;
  /** Values collected in this call, by name. A timeout reads as an empty string. */
  values: Record<string, string>;
}

export class YemotRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'YemotRequestError';
  }
}

/** What `read` sends back when the caller pressed nothing before the timeout. */
export const EMPTY_VALUE = 'TIMEOUT';

/** Parameter names Yemot itself sends, and our own token. None of them is a collected value. */
const RESERVED = /^(Api[A-Za-z]*|token|hangup)$/;

type Query = Record<string, string | string[] | undefined>;

function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[v.length - 1] : v;
}

/** Keeps digits only; an Israeli number of 9-10 digits, or null for hidden or junk values. */
export function normalisePhone(raw: string | undefined): string | null {
  if (!raw) return null;
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('972')) digits = `0${digits.slice(3)}`;
  return /^0\d{8,9}$/.test(digits) ? digits : null;
}

export function parseYemotRequest(query: Query): YemotRequest {
  const callId = first(query.ApiCallId)?.trim();
  if (!callId || callId.length > 128) throw new YemotRequestError('Missing or invalid ApiCallId');

  const values: Record<string, string> = {};
  for (const [key, raw] of Object.entries(query)) {
    if (RESERVED.test(key)) continue;
    if (!/^[A-Za-z][A-Za-z0-9_]{0,31}$/.test(key)) continue;
    const v = first(raw) ?? '';
    values[key] = v === EMPTY_VALUE || v === 'None' ? '' : v.slice(0, 32);
  }

  return {
    callId,
    phone: normalisePhone(first(query.ApiPhone)),
    dialled: first(query.ApiDID)?.replace(/\D/g, '') || null,
    hangup: first(query.hangup) === 'yes',
    values,
  };
}
