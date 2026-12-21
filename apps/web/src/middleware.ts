import { NextResponse, type NextRequest } from 'next/server';

/**
 * Sends hosts without a session cookie to the login page. This only checks that a cookie exists:
 * the API verifies it on every request, and a stale one ends in a 401 that also leads to /login.
 */
export function middleware(req: NextRequest) {
  if (req.cookies.has('klk_session')) return NextResponse.next();
  const url = req.nextUrl.clone();
  url.pathname = '/login';
  url.search = `?next=${encodeURIComponent(req.nextUrl.pathname)}`;
  return NextResponse.redirect(url);
}

export const config = {
  matcher: [
    '/quizzes/:path*',
    '/games/:path*',
    '/history/:path*',
    '/callers/:path*',
    '/help/:path*',
    '/admin/:path*',
    '/screen/:path*',
  ],
};
