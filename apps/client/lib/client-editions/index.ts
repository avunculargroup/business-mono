import type { ClientType } from '@platform/data';
import type { ClientEditionConfig, RouteKey } from './types';
import { CORPORATE } from './corporate';
import { SMSF } from './smsf';

export type {
  ClientEditionConfig,
  EmptyStateKey,
  NoteKey,
  PageKey,
  ReferenceGroupKey,
  RouteKey,
} from './types';
export { fill } from './fill';

/**
 * One config per Minute edition, keyed by `client_accounts.client_type`.
 *
 * Spec: `docs/features/client-app/client-edition-config-spec.md`. Not to be
 * confused with `lib/edition.ts`, where an edition is one issue of the Brief.
 */
export const CLIENT_EDITIONS: Readonly<Record<ClientType, ClientEditionConfig>> = {
  corporate: CORPORATE,
  smsf: SMSF,
};

/**
 * The edition for a `client_type`, or null.
 *
 * Never defaults. The column is `NOT NULL`, so a missing value means a missing
 * session, and a missing session must not render as somebody's edition.
 */
export function toClientEdition(
  clientType: string | null | undefined,
): ClientEditionConfig | null {
  if (clientType === 'corporate' || clientType === 'smsf') return CLIENT_EDITIONS[clientType];
  return null;
}

export function allows(edition: ClientEditionConfig, route: RouteKey): boolean {
  return edition.routes.includes(route);
}

const ROUTE_PATHS: ReadonlyArray<readonly [string, RouteKey]> = [
  ['/editions', 'editions'],
  ['/indicators', 'indicators'],
  ['/signals', 'signals'],
  ['/register', 'register'],
  ['/library', 'library'],
  ['/glossary', 'glossary'],
  ['/law', 'law'],
  ['/reports', 'reports'],
  ['/prepare', 'prepare'],
  ['/account', 'account'],
];

/**
 * The RouteKey a pathname belongs to, or null for a path no edition gates.
 *
 * Segment boundaries, as in `navigation.ts`: `/registers` is not `/register`.
 */
export function routeFor(pathname: string): RouteKey | null {
  if (pathname === '/') return 'brief';
  const match = ROUTE_PATHS.find(
    ([href]) => pathname === href || pathname.startsWith(`${href}/`),
  );
  return match ? match[1] : null;
}
