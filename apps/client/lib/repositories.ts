import { cache } from 'react';
import { redirect } from 'next/navigation';
import type { ClientDataContext, ReadContext } from '@platform/data';
import { createClientRepositories } from '@platform/data-supabase';
import { createClient } from './supabase/server';

/**
 * The client context for the current request.
 *
 * `cache()` scopes it to one render pass, which is exactly the lifetime the
 * adapter wants: its disclosure check is memoised on the context, so a bundle
 * living longer than a request would keep answering "acknowledged" after a new
 * Service Statement version went active, and the gate would stop re-triggering.
 *
 * Returns null rather than throwing when there is no session, so a public route
 * can ask without handling an exception.
 */
export const getClientRepositories = cache(async (): Promise<ClientDataContext | null> => {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  // The account is resolved here, once, and bound into the bundle. Every
  // repository closes over it and no method takes an account id, so a page has
  // no way to ask about someone else's account even by accident.
  //
  // client_gate_state() returns the seat and the Service Statement
  // acknowledgement in one read, under the caller's RLS. The acknowledgement
  // seeds the bundle's disclosure memo, so the gate on every repository read
  // costs no further query this request.
  const { data: rows } = await supabase.rpc('client_gate_state');
  const gate = rows?.[0];

  // A team member signing in here has no client_users row and gets nothing —
  // the disjointness triggers guarantee they never will. A disabled user is
  // the same: client_users_self goes through current_client_account_id(),
  // which checks status, so revoking a seat takes effect on the next request.
  if (!gate || gate.status !== 'active') return null;

  return createClientRepositories(
    supabase,
    {
      kind: 'client',
      userId: user.id,
      accountId: gate.account_id,
    },
    { disclosureCurrent: gate.disclosure_current },
  );
});

/**
 * The same, for a route that cannot render without one.
 *
 * Redirects rather than throwing: reaching a gated page without a session is an
 * ordinary thing that happens when a session expires in an open tab, and it
 * should look like being signed out rather than like an error.
 */
export async function requireClientRepositories(): Promise<ClientDataContext> {
  const repositories = await getClientRepositories();
  if (!repositories) redirect('/login');
  return repositories;
}

/**
 * `ReadContext` for a server render.
 *
 * `asOf` earns its place in the demo, where it keeps fixture dates from going
 * stale. Here it is always now, and defaulting it in one place is what stops
 * that landing as a parameter on every page.
 */
export function readContext(): ReadContext {
  return { asOf: new Date() };
}
