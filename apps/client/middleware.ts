import { createServerClient } from '@supabase/ssr';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import type { ClientType } from '@platform/data';
import type { Database } from '@platform/db';
import { decideGate } from '@/lib/gates';

/**
 * The gates in sequence: authenticated, subscriber, disclosure-current, then
 * edition.
 *
 * The decision itself is in `lib/gates.ts` and is tested there. This function
 * does the I/O — refresh the session, ask the questions — and applies what
 * `decideGate` says. Keeping them apart is what makes the gate testable at all:
 * the rules are the part that must not be wrong, and they do not need a request
 * to exercise.
 *
 * The middleware is not the only enforcement. Every repository read rejects a
 * session that has not acknowledged, and every table a subscriber can reach is
 * behind an RLS policy. Three layers, because this one runs on the edge and a
 * matcher is an easy thing to get subtly wrong.
 */
export async function middleware(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient<Database>(
    process.env['NEXT_PUBLIC_SUPABASE_URL']!,
    process.env['NEXT_PUBLIC_SUPABASE_ANON_KEY']!,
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
    },
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;

  let isSubscriber = false;
  let disclosureCurrent = false;
  let edition: ClientType | null = null;

  if (user) {
    // Seat, edition and acknowledgement in one round trip. client_gate_state()
    // reads as this session under the same RLS policies the separate queries
    // did, so a disabled seat sees no row and fails every gate.
    //
    // The acknowledgement is recorded against the active Service Statement's
    // version, so a new version re-triggers the gate for everyone. None active
    // means nobody passes. That is correct while one has not been written —
    // see docs/features/client-app/build-progress.md on A4 — and it fails
    // closed rather than open. So does an error: no row, no pass.
    const { data: rows } = await supabase.rpc('client_gate_state');
    const gate = rows?.[0];

    isSubscriber = gate?.status === 'active';
    const clientType = gate?.client_type;
    edition = clientType === 'corporate' || clientType === 'smsf' ? clientType : null;
    disclosureCurrent = isSubscriber && gate?.disclosure_current === true;
  }

  const decision = decideGate({
    pathname,
    hasSession: user !== null,
    isSubscriber,
    disclosureCurrent,
    edition,
  });

  if (decision.kind === 'redirect') {
    return NextResponse.redirect(new URL(decision.to, request.url));
  }

  return supabaseResponse;
}

export const config = {
  // Static assets and the favicon are excluded; everything else passes through,
  // including routes that do not exist yet. A matcher that lists routes is a
  // matcher that forgets one.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
};
