import { NextResponse, type NextRequest } from 'next/server';

/**
 * Cheap route guard: the httpOnly tokens are validated by the API; here we only
 * check the non-sensitive `labo_s` flag to avoid flashing app chrome when signed out.
 */
const APP = ['/dashboard', '/board', '/equipment', '/bookings', '/inventory', '/samples', '/storage', '/projects', '/training', '/maintenance', '/incidents', '/reports', '/audit', '/people', '/settings', '/scan'];

export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const signedIn = req.cookies.has('labo_s');
  if (APP.some((p) => pathname === p || pathname.startsWith(p + '/')) && !signedIn) {
    const url = req.nextUrl.clone();
    url.pathname = '/login';
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }
  if (pathname === '/login' && signedIn) {
    const url = req.nextUrl.clone();
    url.pathname = '/dashboard';
    url.search = '';
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ['/((?!api|_next|images|icon.svg|favicon.ico).*)'] };
