import { createServerClient } from '@supabase/ssr';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export async function middleware(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value);
          }
          supabaseResponse = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) {
            supabaseResponse.cookies.set(name, value, options);
          }
        },
      },
    }
  );

  // getClaims checks the session's signed token. Where the project signs with
  // an asymmetric key it does so here, with the cached public key, instead of a
  // round trip to Supabase Auth on every request and every link prefetch; with
  // a shared-secret key it falls back to asking the server, as getUser did. It
  // refreshes an expiring session either way. Pages still read the verified
  // user through getPrincipal.
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims ?? null;

  const isLoginPage = request.nextUrl.pathname === '/login';
  // Public share links (/share/<id>) resolve files for unauthenticated
  // visitors; RLS keeps them limited to files marked public.
  const isPublicShare = request.nextUrl.pathname.startsWith('/share/');
  // The Treasury Block's unsubscribe page: readers aren't HQ users. Only a
  // signed token from their own email can take them off the list.
  const isUnsubscribe = request.nextUrl.pathname === '/unsubscribe';

  if (!user && !isLoginPage && !isPublicShare && !isUnsubscribe) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('redirect', request.nextUrl.pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (user && isLoginPage) {
    return NextResponse.redirect(new URL('/', request.url));
  }

  return supabaseResponse;
}

export const config = {
  // email-assets/ holds pictures that subscriber emails load (the newsletter
  // header icon), so readers' mail apps fetch them without signing in.
  // logos/ holds the product logos, public brand marks that load anywhere.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|email-assets/|logos/).*)'],
};
