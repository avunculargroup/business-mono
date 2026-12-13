/**
 * Minute's information architecture, in one place.
 *
 * Three places — The Brief, Reference, Prepare — plus Account. The desktop
 * nav, the phone tab bar, the Reference sub-nav and the `/reference` hub all
 * read from here, so a section added later appears everywhere or nowhere.
 *
 * Routes stay flat (`/register`, not `/reference/register`). Grouping is a
 * navigation concern, not a URL concern: existing links, `CiteInAPack` round
 * trips and middleware all use the flat paths, and moving them would cost
 * redirects for no subscriber benefit.
 *
 * Each entry names its `route`, and an edition shows only the entries it
 * allows (`lib/client-editions/`). This stays the catalogue; editions select
 * from it. A `null` route is never gated by edition — the Reference hub.
 *
 * Spec: `docs/features/client-app/edition-navigation-spec.md`, and
 * `client-edition-config-spec.md` for the edition filter.
 */

import { allows, type ClientEditionConfig, type RouteKey } from './client-editions';

export type PrimaryKey = 'brief' | 'reference' | 'prepare' | 'account';

export const PRIMARY: ReadonlyArray<{
  key: PrimaryKey;
  href: string;
  label: string;
  route: RouteKey | null;
}> = [
  { key: 'brief', href: '/', label: 'The Brief', route: 'brief' },
  { key: 'reference', href: '/reference', label: 'Reference', route: null },
  { key: 'prepare', href: '/prepare', label: 'Prepare', route: 'prepare' },
  { key: 'account', href: '/account', label: 'Account', route: 'account' },
];

export type ReferenceGroup = 'markets' | 'precedent' | 'ecosystem';

export const REFERENCE_GROUPS: ReadonlyArray<{
  key: ReferenceGroup;
  title: string;
  caption: string;
}> = [
  { key: 'markets', title: 'Markets', caption: 'What the numbers did, and when' },
  {
    key: 'precedent',
    title: 'Precedent',
    caption: 'How others handled accounting, custody and disclosure',
  },
  { key: 'ecosystem', title: 'Ecosystem', caption: 'Who provides what' },
];

export interface ReferenceSection {
  href: string;
  label: string;
  group: ReferenceGroup;
  route: RouteKey | null;
  description: string;
}

export const REFERENCE_SECTIONS: ReadonlyArray<ReferenceSection> = [
  {
    href: '/editions',
    route: 'editions',
    label: 'Editions',
    group: 'markets',
    description: 'Every past Brief, by date.',
  },
  {
    href: '/indicators',
    route: 'indicators',
    label: 'Indicators',
    group: 'markets',
    description: 'Each series with its source and update cadence.',
  },
  {
    href: '/signals',
    route: 'signals',
    label: 'Signals',
    group: 'markets',
    description: 'Changes on the registers and provider pages Minute watches.',
  },
  {
    href: '/register',
    route: 'register',
    label: 'Register',
    group: 'precedent',
    description: 'Entities holding bitcoin: what each disclosed, and where.',
  },
  {
    href: '/library',
    route: 'library',
    label: 'Library',
    group: 'precedent',
    description: 'Dated, reviewed reference material for your role.',
  },
  {
    href: '/directory',
    route: null,
    label: 'Directory',
    group: 'ecosystem',
    description: 'Providers, their registrations and published fees.',
  },
];

export const REFERENCE_HUB = '/reference';

/** True when an edition shows this entry. A null route is shown to every edition. */
export function shownIn(edition: ClientEditionConfig, entry: { route: RouteKey | null }): boolean {
  return entry.route === null || allows(edition, entry.route);
}

/**
 * True when `pathname` is `href` or a sub-path of it.
 *
 * Segment boundaries, not `startsWith`: `/registers` is not under `/register`.
 */
function within(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** The REFERENCE_SECTIONS entry a pathname is in, or null (the hub returns null). */
export function referenceSectionFor(pathname: string): ReferenceSection | null {
  return REFERENCE_SECTIONS.find((section) => within(pathname, section.href)) ?? null;
}

/** True for /reference and every REFERENCE_SECTIONS href, including sub-paths. */
export function isReferencePath(pathname: string): boolean {
  return within(pathname, REFERENCE_HUB) || referenceSectionFor(pathname) !== null;
}

/** Which primary place a pathname belongs to, or null for a path in none of them. */
export function primaryFor(pathname: string): PrimaryKey | null {
  if (pathname === '/') return 'brief';
  if (isReferencePath(pathname)) return 'reference';
  if (within(pathname, '/prepare')) return 'prepare';
  if (within(pathname, '/account')) return 'account';
  return null;
}
