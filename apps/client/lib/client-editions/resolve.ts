import { cache } from 'react';
import { redirect } from 'next/navigation';
import { requireClientRepositories, readContext } from '@/lib/repositories';
import { toClientEdition } from './index';
import type { ClientEditionConfig } from './types';

/**
 * The subscriber's edition, for a server component.
 *
 * Read once per request — `cache()` lets the layout and the page share one
 * session read — and fails closed: a session with no edition goes to
 * `/no-access`, the same place as a signed-in user who is not a subscriber.
 * It never falls back to an edition.
 */
export const requireClientEdition = cache(async (): Promise<ClientEditionConfig> => {
  const repositories = await requireClientRepositories();
  const session = await repositories.session.current(readContext());
  const edition = toClientEdition(session?.clientType);
  if (!edition) redirect('/no-access');
  return edition;
});
