'use client';

import { createContext, useContext } from 'react';
import type { ClientEditionConfig } from './types';

const ClientEditionContext = createContext<ClientEditionConfig | null>(null);

/**
 * Hands the edition the server layout resolved down to client components.
 *
 * The layout calls `requireClientEdition()` once and wraps the shell in this,
 * so `Nav`, `TabBar` and `ReferenceNav` never read the session themselves.
 */
export function ClientEditionProvider({
  edition,
  children,
}: {
  edition: ClientEditionConfig;
  children: React.ReactNode;
}) {
  return <ClientEditionContext.Provider value={edition}>{children}</ClientEditionContext.Provider>;
}

/**
 * The current edition. Throws outside the provider: a component rendering
 * without an edition is a bug, and it should fail loudly in tests rather than
 * quietly show some edition's nav.
 */
export function useClientEdition(): ClientEditionConfig {
  const edition = useContext(ClientEditionContext);
  if (!edition) throw new Error('useClientEdition() called outside ClientEditionProvider');
  return edition;
}
