'use client';

/** Fired on window when safe mode is found on or switched; detail is whether it is on. */
export const SAFE_MODE_EVENT = 'klk:safe-mode';

/** Error from the API with its HTTP status, message and, for some refusals, a code. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
  ) {
    super(message);
  }
}

/** Hebrew text for the refusals a host can meet. */
const CODE_TEXT: Record<string, string> = {
  AWAITING_APPROVAL: 'המשחק ממתין לאישור המנהל',
  APPROVAL_EXPIRED: 'תוקף האישור של המשחק פג. בקשו מהמנהל לחדש אותו',
  REJECTED: 'המנהל לא אישר את המשחק',
  ALREADY_APPROVED: 'המשחק כבר אושר. אפשר לפתוח את המשחק עצמו בכפתור "הפעלה"',
  TRIAL_FULL: 'במשחק ניסיון יכולים להשתתף עד 2 שחקנים',
  ADMIN_ONLY: 'רק המנהל יכול לעשות זאת',
  EMAIL_TAKEN: 'כבר יש חשבון עם האימייל הזה',
  NOT_PLAYED: 'אפשר לחסום רק מי שהשתתף באחד המשחקים שלך. לחסימה אחרת פנו למנהל',
  ADMIN_ACCOUNT: 'אי אפשר לשנות חשבון מנהל',
};

/**
 * Calls the API with the session cookie. A 401 sends the host to the login page, remembering
 * where they were; a blocked account sees there that it has no access.
 */
export async function api<T>(
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  const res = await fetch(path, {
    method: init.method ?? 'GET',
    credentials: 'include',
    headers: init.body !== undefined ? { 'content-type': 'application/json' } : {},
    ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    cache: 'no-store',
  });
  const text = await res.text();
  if (res.status === 401 && path !== '/api/auth/login' && path !== '/api/auth/signup') {
    const next = encodeURIComponent(window.location.pathname);
    window.location.assign(text.includes('"BLOCKED"') ? '/login?blocked=1' : `/login?next=${next}`);
    throw new ApiError(401, 'Not logged in');
  }
  if (!res.ok) {
    let message = text;
    let code: string | undefined;
    try {
      const j = JSON.parse(text) as { message?: string | string[]; code?: string };
      message = Array.isArray(j.message) ? j.message.join(', ') : (j.message ?? text);
      code = j.code;
    } catch {
      // not JSON
    }
    if (res.status === 503 && code === 'SAFE_MODE') {
      window.dispatchEvent(new CustomEvent(SAFE_MODE_EVENT, { detail: true }));
      message = 'מצב בטוח פעיל: אי אפשר לשנות דבר עד שיכובה';
    }
    const known = code ? CODE_TEXT[code] : undefined;
    if (known) message = known;
    throw new ApiError(res.status, message, code);
  }
  return (text ? JSON.parse(text) : undefined) as T;
}
