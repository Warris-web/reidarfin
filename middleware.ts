import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { DEMO_COOKIE, verifyDemoToken } from '@/lib/demo-session';

export async function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const demo = await verifyDemoToken(request.cookies.get(DEMO_COOKIE)?.value);
  if (demo) {
    if (path === '/login') { const target = request.nextUrl.clone(); target.pathname = '/'; target.search = ''; return NextResponse.redirect(target); }
    return NextResponse.next();
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    if (path === '/login' || path.startsWith('/auth/') || path.startsWith('/api/stripe/webhook')) return NextResponse.next();
    const target = request.nextUrl.clone(); target.pathname = '/login'; target.searchParams.set('next', path);
    return NextResponse.redirect(target);
  }
  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookies) {
        cookies.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookies.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user && path !== '/login' && !path.startsWith('/auth/') && !path.startsWith('/api/stripe/webhook')) {
    const target = request.nextUrl.clone(); target.pathname = '/login'; target.searchParams.set('next', path); return NextResponse.redirect(target);
  }
  if (user && path === '/login') { const target = request.nextUrl.clone(); target.pathname = '/'; target.search = ''; return NextResponse.redirect(target); }
  return response;
}
export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'] };
