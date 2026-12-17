import { NextResponse, type NextRequest } from 'next/server';
import { isAuthPath, isProtectedPath, routes } from '@/lib/routes';
import { SESSION_COOKIE_NAME } from '@/lib/session';

/**
 * Route guard. Protected routes require a session cookie; authenticated users
 * are bounced off the auth pages.
 *
 * Next.js 16 renamed the `middleware` file convention to `proxy`.
 *
 * This only checks that the cookie is present — it is a routing concern, not an
 * authorization one. Every API route and server action must still verify the
 * session itself before trusting it.
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  let hasSession = Boolean(token);

  if (token) {
    const { verifySession } = await import('@/lib/session');
    hasSession = Boolean(await verifySession(token));
  }

  if (isProtectedPath(pathname) && !hasSession) {
    const url = request.nextUrl.clone();
    url.pathname = routes.login;
    // Preserve where the user was heading so login can send them back.
    url.searchParams.set('next', `${pathname}${search}`);
    const response = NextResponse.redirect(url);
    if (token) response.cookies.delete(SESSION_COOKIE_NAME);
    return response;
  }

  if (isAuthPath(pathname) && hasSession) {
    if (pathname === routes.resetPassword || pathname.startsWith(`${routes.resetPassword}/`)) {
      return NextResponse.next();
    }
    const url = request.nextUrl.clone();
    url.pathname = routes.dashboard;
    url.search = '';
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  // Skip Next internals, the API surface, and anything with a file extension.
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico|.*\\..*).*)'],
};
