import type { ClientType } from '@platform/data';
import type { EcosystemChangeType } from '@platform/shared';

/**
 * Every route a subscriber can be granted.
 *
 * Media and the BTS services page are reserved: each gets a key here when it
 * is built, and both editions allow it. A path with no key — the Reference hub,
 * `/disclosure`, `/logout`, `/no-access`, `/not-in-edition` — is never gated by
 * edition. Spec: `docs/features/client-app/client-edition-config-spec.md`.
 */
export type RouteKey =
  | 'brief'
  | 'editions'
  | 'indicators'
  | 'signals'
  | 'register'
  | 'library'
  | 'glossary'
  | 'law'
  | 'reports'
  | 'prepare'
  | 'account';

/** Every page whose header copy the config owns. */
export type PageKey =
  | 'editions'
  | 'indicators'
  | 'signals'
  | 'register'
  | 'library'
  | 'glossary'
  | 'law'
  | 'reports'
  | 'reference'
  | 'prepare'
  | 'prepareTemplate'
  | 'account'
  | 'howWeMakeMoney'
  | 'help'
  | 'notInEdition';

/** Every empty state the config owns: a page or section with nothing to show. */
export type EmptyStateKey =
  | 'briefNone'
  | 'briefQuiet'
  | 'pastQuiet'
  | 'editionsNone'
  | 'editionsPageEmpty'
  | 'indicatorsNone'
  | 'signalsNone'
  | 'registerNone'
  | 'libraryNone'
  | 'glossaryNone'
  | 'lawNone'
  | 'reportsNone'
  | 'prepareNone';

/** Short lines inside a page: notices, section notes and one-line absences. */
export type NoteKey =
  | 'briefNoChanges'
  | 'reportWithoutFindings'
  | 'headlinesQuiet'
  | 'headlinesNotYet'
  | 'prepareStorage'
  | 'prepareNoPacks'
  | 'registerFacts'
  | 'accountInvoicing'
  | 'accountSeats'
  | 'accountAcknowledgements'
  | 'glossaryLinks'
  | 'glossaryEntry'
  | 'lawEntry'
  | 'lawSources'
  | 'reportEntry';

/** The Reference hub's groups. Ecosystem went with the Directory. */
export type ReferenceGroupKey = 'markets' | 'precedent' | 'terms';

/**
 * One Minute edition: what its subscribers see.
 *
 * Plain and serialisable — no functions, no reads — so the server layout can
 * hand it straight to client components. Copy that needs a value carries a
 * `{name}` token for `fill()`.
 *
 * Entitlement is not decided here alone. `routes` drives the nav and the
 * middleware, and RLS refuses the rows regardless: the config says what is
 * relevant, the database says what is allowed.
 */
export interface ClientEditionConfig {
  key: ClientType;
  /** Shown on Account. Placeholder until the edition names are decided. */
  name: string;
  /** Routes this edition may reach. Anything absent is refused. */
  routes: ReadonlyArray<RouteKey>;
  /**
   * Signals change types, most relevant first. Ordering only; hides nothing.
   * Typed against the `change_type` CHECK so a type the table cannot hold does
   * not compile: the first weights were invented names, and matched nothing.
   */
  signalWeights: ReadonlyArray<EcosystemChangeType>;
  copy: {
    ledes: Readonly<Record<PageKey, string>>;
    /** The Brief's margin rail, keyed by section. */
    briefMargin: Readonly<Record<'news' | 'reports' | 'report' | 'findings' | 'changes' | 'indicators', string>>;
    /** A past edition's margin: `report` also closes a quiet day. */
    pastEditionMargin: Readonly<Record<'report' | 'findings', string>>;
    /** Reference hub and sub-nav text, keyed by RouteKey. */
    referenceDescriptions: Readonly<Partial<Record<RouteKey, string>>>;
    /** Reference hub group captions. */
    referenceCaptions: Readonly<Record<ReferenceGroupKey, string>>;
    /**
     * `detail` on the two quiet-day states is a fallback: the Brief's own
     * narration is shown when there is any.
     */
    emptyStates: Readonly<Record<EmptyStateKey, { headline: string; detail: string }>>;
    notes: Readonly<Record<NoteKey, string>>;
    /** How we make money: one section per source of revenue, then what BTS does not take. */
    howWeMakeMoney: ReadonlyArray<{ heading: string; body: string }>;
  };
}
