'use client';

/** Fired on window when safe mode is found on or switched; detail is whether it is on. */
export const SAFE_MODE_EVENT = 'klk:safe-mode';

/** Error from the API with its HTTP status and message. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Calls the API with the session cookie. A 401 sends the host to the login page,
 * remembering where they were.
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
  if (res.status === 401 && !path.startsWith('/api/auth/login')) {
    const next = encodeURIComponent(window.location.pathname);
    window.location.assign(`/login?next=${next}`);
    throw new ApiError(401, 'Not logged in');
  }
  const text = await res.text();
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
    throw new ApiError(res.status, message);
  }
  return (text ? JSON.parse(text) : undefined) as T;
}
