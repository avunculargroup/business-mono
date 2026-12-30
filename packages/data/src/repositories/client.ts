/**
 * The client app's repository contracts — Minute, `apps/client`.
 *
 * Every interface here is read-only by construction. There is no method
 * anywhere in this file that writes subscriber content, and that is the
 * enforcement mechanism for the not-advice boundary rather than a convention
 * anyone has to remember.
 *
 * Two exceptions exist in the whole app, both narrow, both at the bottom of
 * this file: acknowledging a disclosure, and recording that a document pack was
 * generated. Neither accepts free text.
 *
 * Conformance suite: `../testing/client.ts`. Every implementation must pass it.
 *
 * Reads take `ReadContext` first, writes do not — the house convention, and the
 * reason no method here takes a principal: scoping is a constructor argument or
 * it does not exist. See `docs/features/demo-app/repository-contract.md`.
 */
import type { Paginated, QueryOptions, ReadContext } from '../context';

// ============================================================
// Shared types
// ============================================================

export type ClientType = 'corporate' | 'smsf';

/**
 * There is deliberately no `ClientClassification`.
 *
 * Retail and wholesale are distinctions inside a regime this service is not in:
 * BTS does not give financial advice and holds no AFS authorisation. A type
 * recording the distinction would imply the app had a reason to care, and the
 * next question after that is which behaviour changes — to which the answer
 * must always be none.
 */

export type ComplianceClass =
  | 'neutral'
  | 'valuation_adjacent'
  | 'advice_adjacent'
  | 'solvency_adjacent';

/** How a fact came to be known. Mirrors the register's own vocabulary. */
export type FactBasis = 'reported' | 'observed' | 'derived';

/**
 * A single fact served to a client surface.
 *
 * `value` is a PRE-FORMATTED STRING and never a number. A number in the browser
 * invites arithmetic; arithmetic on facts is derivation; derivation is a basis
 * claim. The platform rule is no basis, no comparison, and the type system is
 * the cheapest place to enforce it. Anything genuinely derived arrives with
 * `basis: 'derived'`, computed server-side by a view where it can be reviewed.
 */
export interface Fact {
  key: string;
  label: string;
  value: string;
  unit?: string;
  /** ISO 8601. */
  asAt: string;
  sourceName: string;
  sourceUrl?: string;
  basis: FactBasis;
  complianceClass: ComplianceClass;
  /** Expected update cadence in days. Drives the freshness indicator. */
  expectedCadenceDays?: number;
  /** Client-safe note only. Never the internal curator note. */
  note?: string;
}

/**
 * A fact that was requested but is unavailable.
 *
 * Returned rather than omitted, because absence is a fact. The template renders
 * "not available as at this date" instead of silently closing the gap, same as
 * the register and the signals feed.
 */
export interface AbsentFact {
  key: string;
  label: string;
  reason: 'not_cleared' | 'no_data' | 'source_unavailable';
  asAt: string;
}

export interface ClientProvenance {
  sourceName: string;
  sourceUrl?: string;
  asAt: string;
  basis: FactBasis;
}

// ============================================================
// Session
// ============================================================

export interface ClientSession {
  userId: string;
  accountId: string;
  clientType: ClientType;
  displayName: string;
  /** False blocks every route except the Service Statement gate. */
  disclosureCurrent: boolean;
}

export interface ClientSessionRepository {
  current(ctx: ReadContext): Promise<ClientSession | null>;
}

// ============================================================
// The Brief
// ============================================================

export type FindingType =
  | 'anomaly'
  | 'divergence'
  | 'inflection'
  | 'streak'
  | 'threshold'
  | 'staleness';

/**
 * One measured quantity behind a finding.
 *
 * `value` is a pre-formatted string for the same reason `Fact.value` is: a
 * number in the browser invites arithmetic, arithmetic on a served figure is a
 * derivation, and a derivation nobody reviewed is a basis claim. Every figure
 * here was computed server-side by the findings engine and is read back, never
 * recomputed on the way out.
 */
export interface FindingEvidence {
  label: string;
  value: string;
}

export interface Finding {
  id: string;
  findingType: FindingType;
  headline: string;
  detail: string;
  /**
   * The numbers the finding rests on — what was observed, and the trailing
   * distribution it was judged against.
   *
   * On the read model rather than folded into `detail`, because a subscriber
   * paying to be told what changed is owed the measurement and not only the
   * sentence about it. A finding that arrives with an empty array is one whose
   * stored shape carried no figures, and the page says so rather than
   * rendering a card that looks complete.
   */
  evidence: FindingEvidence[];
  asAt: string;
  provenance: ClientProvenance[];
  /**
   * The findings engine's key for the indicator this finding is about: an
   * onchain key such as `mayer_multiple`, or `macro:<slug>`. The glossary
   * links a finding to its entry by it. Absent when the stored finding names
   * no indicator.
   */
  metricKey?: string;
}

export interface Brief {
  id: string;
  publishedAt: string;
  narration: string;
  findings: Finding[];
  /**
   * True when nothing cleared the materiality floor.
   *
   * This is a first-class state, not an empty list to be styled later. If the
   * system has nothing to say it says so, rather than manufacturing insight to
   * fill the page. Backed by `market_reports.report_mode = 'quiet'`, which is a
   * column rather than an inference — a quiet day is a published report that
   * says nothing happened.
   */
  isQuietDay: boolean;
}

/** The four categories headlines are grouped under, in display order. */
export const HEADLINE_CATEGORIES = ['regulatory', 'corporate', 'macro', 'international'] as const;
export type HeadlineCategory = (typeof HEADLINE_CATEGORIES)[number];

/**
 * One third-party headline, as its publisher wrote it.
 *
 * Title and link only: no summary, no image, no BTS sentence about it. What a
 * subscriber reads here is what was reported, attributed and unaltered.
 */
export interface BriefHeadline {
  id: string;
  title: string;
  sourceName: string;
  sourceUrl: string;
  category: HeadlineCategory;
  publishedAt: string | null;
  /** The linked page is behind a paywall; Minute says so beside the publisher. */
  paywalled: boolean;
  /**
   * Published glossary slugs the story's internal summary uses, matched where
   * the summary is stored so the summary itself never reaches a subscriber.
   * Adds to what the title matches; never shown as text. Empty when none.
   */
  glossarySlugs?: string[];
}

/**
 * The quote of the day: one line a named person said, word for word as one of
 * the edition's headlines' stories has it. It hangs off that headline, which
 * carries the publisher, link and date, so a quote never shows without the
 * story it came from. Most days have none.
 */
export interface BriefQuote {
  id: string;
  /** The words as the article has them, without the quote marks around them. */
  text: string;
  speakerName: string;
  speakerRole: string | null;
  /** One of the edition's `headlines`. */
  headlineId: string;
}

/**
 * The day's headlines, as one of three states.
 *
 * A union rather than null, for the same reason `latest()` keeps `null` apart
 * from `isQuietDay`: "not yet" and "nothing today" are different statements.
 * `empty` is a published edition in which no headline met the standard; it
 * carries the window it covered so the page can say so with a time.
 */
export type BriefHeadlines =
  | { state: 'populated'; editionDate: string; asAt: string; headlines: BriefHeadline[]; quote: BriefQuote | null }
  | { state: 'empty'; editionDate: string; asAt: string }
  | { state: 'not_yet' };

/**
 * How old the newest published edition may be and still be shown. Older than
 * this, the section says today's headlines have not published yet.
 */
export const HEADLINES_STALE_AFTER_DAYS = 3;

/**
 * Display order for headlines: category in `HEADLINE_CATEGORIES` order, then
 * newest first, then title so equal times sort the same way every render.
 * Shared by both adapters so the order is a property of the contract.
 */
export function compareHeadlines(a: BriefHeadline, b: BriefHeadline): number {
  const byCategory = HEADLINE_CATEGORIES.indexOf(a.category) - HEADLINE_CATEGORIES.indexOf(b.category);
  if (byCategory !== 0) return byCategory;
  const byTime = (b.publishedAt ?? '').localeCompare(a.publishedAt ?? '');
  if (byTime !== 0) return byTime;
  return a.title.localeCompare(b.title);
}

export interface ClientBriefRepository {
  /**
   * `null` means no brief has ever published. `isQuietDay` means one published
   * and said nothing happened. Different states, and the caller handles both.
   */
  latest(ctx: ReadContext): Promise<Brief | null>;
  /**
   * The newest published headlines edition on or before `ctx.asOf`, within
   * `HEADLINES_STALE_AFTER_DAYS`. Sorted by category in `HEADLINE_CATEGORIES`
   * order, then newest first. Never by the editor's order: Minute shows no
   * rankings, and the first row of a list reads as the lead story.
   */
  headlines(ctx: ReadContext): Promise<BriefHeadlines>;
  recent(ctx: ReadContext, days: number): Promise<Brief[]>;
  /**
   * The published brief for one date (`YYYY-MM-DD`, the report's `as_of`), or
   * null when none published that day. Never one dated after `ctx.asOf`, the
   * same rule as `latest()`.
   */
  byDate(ctx: ReadContext, date: string): Promise<Brief | null>;
  /**
   * Every published brief up to `ctx.asOf`, newest first. Quiet days included:
   * a run of them is information, and an archive without them would make the
   * record look busier than it was.
   */
  archive(ctx: ReadContext, opts?: QueryOptions): Promise<Paginated<Brief>>;
}

// ============================================================
// Signals
// ============================================================

export interface Signal {
  id: string;
  entityName: string;
  entityId: string | null;
  changeType: string;
  previousState: string | null;
  currentState: string;
  observedAt: string;
  complianceClass: ComplianceClass;
  /** Authored separately from the internal curator note, never derived from it. */
  clientNote: string | null;
  provenance: ClientProvenance;
  /**
   * True when the signal is the absence of an expected event — an attestation
   * that did not arrive, a registration not renewed. Frequently the most useful
   * item on the page.
   */
  isAbsenceSignal: boolean;
  /** Set on a `release` only: what the vendor published, read from the release itself. */
  release: SignalRelease | null;
  /** Set on an `advisory` only: the facts the advisory publishes. */
  advisory: SignalAdvisory | null;
}

/** A published security advisory, as its publisher wrote the fields. */
export interface SignalAdvisory {
  /** The severity the publisher assigned, such as `high`. Their word, not ours. */
  severity: string | null;
  /** The versions the advisory lists as affected, as written, e.g. `< 5.6.0`. */
  affectedRange: string | null;
  /** The versions the advisory lists as patched, as written. */
  patchedVersions: string | null;
}

/**
 * Facts about a software release. Each one is something the vendor published
 * (a pre-release flag, words in its own notes), never a view on the software:
 * "the notes mention security" is checkable on the linked page, "a security
 * fix" would be our reading of it.
 */
export interface SignalRelease {
  /** The vendor marked it a pre-release, such as a beta or release candidate. */
  prerelease: boolean;
  /** What the release notes mention. `null` when there were no notes, or they were not read. */
  notes: SignalReleaseNotes | null;
}

export interface SignalReleaseNotes {
  mentionsSecurity: boolean;
  mentionsBreakingChange: boolean;
  /** CVE and GHSA identifiers the notes name, in canonical form. */
  advisoryIds: string[];
}

export interface SignalQuery {
  since?: string;
  categories?: string[];
  limit?: number;
}

export interface ClientSignalRepository {
  /**
   * Returns only promoted signals. The gate is a `WHERE` clause in the database
   * and an RLS policy behind it, not a filter in a component.
   */
  list(ctx: ReadContext, query?: SignalQuery): Promise<Signal[]>;
  byEntity(ctx: ReadContext, entityId: string): Promise<Signal[]>;
}

// ============================================================
// Indicators
// ============================================================

export interface IndicatorPoint {
  at: string;
  /** String, per `Fact`. Same reasoning: a number invites arithmetic. */
  value: string;
}

export interface IndicatorSeries {
  key: string;
  label: string;
  unit?: string;
  sourceName: string;
  sourceUrl?: string;
  expectedCadenceDays: number;
  lastObservedAt: string;
  points: IndicatorPoint[];
}

/**
 * How far a series' latest observation moved from the one before it.
 *
 * Computed by a view, formatted once by the adapter, served as a string — the
 * same rule as every other figure here. Absolute and in the series' own unit,
 * never a percentage: a percentage change on a price is the shape of a
 * performance figure. Signed, and never coloured or given an arrow by the
 * page; a rise is a figure, not news.
 */
export interface IndicatorChange {
  /** Signed and pre-formatted: '+1,222', '-0.25', '0'. */
  value: string;
  /** The unit of the change. 'pp' for a series measured in percent. */
  unit?: string;
  /** The previous observation's date: what the change is measured from. */
  since: string;
  basis: 'derived';
}

/** A series' latest observation without its history, and its change. */
export interface IndicatorReading {
  key: string;
  label: string;
  unit?: string;
  sourceName: string;
  sourceUrl?: string;
  expectedCadenceDays: number;
  lastObservedAt: string;
  /** String, per `Fact`. */
  value: string;
  /** Null when only one observation is held: no comparison is invented. */
  change: IndicatorChange | null;
}

export interface ClientIndicatorRepository {
  series(ctx: ReadContext, keys: string[], fromDate?: string): Promise<IndicatorSeries[]>;
  available(ctx: ReadContext): Promise<Array<{ key: string; label: string }>>;
  /**
   * Every available series' latest observation and its change since the
   * previous one. One row per series, so a page printing one figure does not
   * read a year of history to do it.
   */
  latest(ctx: ReadContext): Promise<IndicatorReading[]>;
}

// ============================================================
// Register
// ============================================================

/**
 * One entry in the register.
 *
 * **Implementation facts, not outcome facts.** The register exists for learning
 * and for building your own treasury case: which accounting standard, which
 * custody model, what board or deed authority, how it was disclosed and when.
 * It never answers how it went for them.
 *
 * In: accounting treatment, custody model, mandate, financing terms, identity,
 * what was done and when. Out: current holding value, unrealised gain, share
 * price since announcement.
 *
 * The moment outcome facts appear the page stops being precedent and starts
 * being performance, which is a different question about a different asset —
 * and performance figures about named listed securities, served to a paying
 * subscriber, is the one shape this product must not take.
 *
 * The rule is enforced by `field_source_minimums.client_fact_class` and the RLS
 * policy that reads it, not by this comment. The comment is here so an
 * implementer adding a field knows which way the decision goes.
 */
export interface ClientRegisterEntry {
  slug: string;
  entityName: string;
  jurisdiction: string;
  /** Ticker is never a key. Display only, and may be an empty array. */
  tickers: string[];
  tier: string;
  /**
   * The summary a person wrote when clearing the entry. Never composed from
   * internal notes. Every served entry has one, because clearance requires it
   * (`client_clearance_needs_review`); `null` only if that ever stops holding.
   */
  summary: string | null;
  position: Array<{ label: string; value: string; asAt: string }>;
  ledger: Array<{ eventDate: string; description: string; provenance: ClientProvenance }>;
  /** Explicitly stated absences. Rendered, not hidden. */
  statedAbsences: Array<{ label: string; reason: string }>;
  provenance: ClientProvenance[];
}

export interface ClientRegisterRepository {
  list(ctx: ReadContext): Promise<ClientRegisterEntry[]>;
  bySlug(ctx: ReadContext, slug: string): Promise<ClientRegisterEntry | null>;
}

// ============================================================
// Library
// ============================================================

export interface LibraryEntry {
  slug: string;
  title: string;
  body: string;
  regulatoryReferences: string[];
  lastReviewedAt: string;
  reviewDueDate: string | null;
}

export interface LibrarySection {
  key: string;
  title: string;
  entries: LibraryEntry[];
}

export interface ClientLibraryRepository {
  sections(ctx: ReadContext, clientType: ClientType): Promise<LibrarySection[]>;
  entry(ctx: ReadContext, slug: string): Promise<LibraryEntry | null>;
}

// ============================================================
// Glossary
// ============================================================

export const GLOSSARY_CATEGORIES = ['indicators', 'bitcoin', 'macro', 'treasury'] as const;
export type GlossaryCategory = (typeof GLOSSARY_CATEGORIES)[number];

/**
 * One published term, as the A to Z page and the Brief's chips need it.
 *
 * `aliases` and `metricKeys` are how a section of the Brief finds its terms:
 * a finding or indicator carrying one of the `metricKeys`, or a headline or
 * Report using one of the `aliases`. See `glossaryTermsIn` in the client app.
 */
export interface GlossaryTerm {
  slug: string;
  term: string;
  category: GlossaryCategory;
  summary: string;
  aliases: string[];
  metricKeys: string[];
}

export type GlossaryLinkKind = 'article' | 'video' | 'paper';

/**
 * An explainer another publisher wrote. Only links a founder approved reach
 * this read model, and an article only from an approved publisher's host.
 */
export interface GlossaryLink {
  kind: GlossaryLinkKind;
  title: string;
  url: string;
  sourceName: string;
  lengthNote: string | null;
  /** When someone last opened the link and found it as described. */
  checkedAt: string;
}

export interface GlossaryEntry extends GlossaryTerm {
  /** Markdown. */
  body: string;
  links: GlossaryLink[];
  /** Published related terms only: a chip to an unpublished entry would lead nowhere. */
  related: Array<{ slug: string; term: string }>;
  lastReviewedAt: string;
}

export interface ClientGlossaryRepository {
  /** Every published term, by term A to Z. */
  terms(ctx: ReadContext): Promise<GlossaryTerm[]>;
  /** One published entry with its approved links, or null. */
  entry(ctx: ReadContext, slug: string): Promise<GlossaryEntry | null>;
}

// ============================================================
// Law and rulings
// ============================================================

/** In the order the index lists them: the law, then rulings on it, then cases. */
export const LAW_KINDS = ['legislation', 'ruling', 'case'] as const;
export type LawKind = (typeof LAW_KINDS)[number];

/**
 * Where an entry stands today. Legislation is in force, not yet in force or
 * repealed; a ruling or a case is current, under appeal, overturned,
 * withdrawn or superseded. The database checks that the two fit.
 */
export const LAW_STANDINGS = [
  'in_force',
  'not_yet_in_force',
  'repealed',
  'current',
  'under_appeal',
  'overturned',
  'withdrawn',
  'superseded',
] as const;
export type LawStanding = (typeof LAW_STANDINGS)[number];

/**
 * One published entry, as the index, the Brief's chips and a pack's change
 * check need it.
 *
 * `standingCheckedAt` is when someone last checked the entry against its
 * source. A pack compares the standing it cited with this one, on the device,
 * so the list is read whole and nothing says which entries a pack holds.
 */
export interface LawItem {
  slug: string;
  kind: LawKind;
  /** The name a reader knows it by. */
  title: string;
  /** As the Australian Guide to Legal Citation writes it. */
  citation: string;
  authority: string;
  /** `YYYY-MM-DD`: decided, issued or assented to. Null when not recorded. */
  datedOn: string | null;
  summary: string;
  standing: LawStanding;
  standingNote: string | null;
  standingCheckedAt: string;
  aliases: string[];
}

export interface LawSource {
  title: string;
  url: string;
  sourceName: string;
  /** The decision, ruling or legislation itself, as against a release about it. */
  isPrimary: boolean;
}

export interface LawEvent {
  /** `YYYY-MM-DD`. */
  on: string;
  note: string;
}

export interface LawEntry extends LawItem {
  /** Markdown: what it decided or provides. */
  body: string;
  /** Markdown: what it leaves undecided. Empty when nothing is recorded. */
  stillOpen: string;
  /** Legislation only: the compilation that was checked. */
  compilation: string | null;
  /** Legislation only: `YYYY-MM-DD` it commences, for a section not yet in force. */
  inForceFrom: string | null;
  /** Oldest first. */
  history: LawEvent[];
  /** The primary source first. */
  sources: LawSource[];
  /** Published related entries only: a link to an unpublished one would lead nowhere. */
  related: Array<{ slug: string; title: string; kind: LawKind }>;
  appliesTo: ClientType | 'both';
  lastReviewedAt: string;
  /** `YYYY-MM-DD` the standing is next due to be checked. */
  standingCheckDue: string | null;
}

export interface ClientLawRepository {
  /**
   * Every published entry the edition sees: by kind in `LAW_KINDS` order,
   * then newest first by `datedOn` (undated last), then by title.
   */
  entries(ctx: ReadContext, clientType: ClientType): Promise<LawItem[]>;
  /** One published entry with its sources, or null. */
  entry(ctx: ReadContext, slug: string): Promise<LawEntry | null>;
}

/** The order `entries` promises, as a comparator both adapters use. */
export function compareLawItems(
  a: Pick<LawItem, 'kind' | 'datedOn' | 'title'>,
  b: Pick<LawItem, 'kind' | 'datedOn' | 'title'>,
): number {
  const byKind = LAW_KINDS.indexOf(a.kind) - LAW_KINDS.indexOf(b.kind);
  if (byKind !== 0) return byKind;
  if (a.datedOn !== b.datedOn) {
    if (a.datedOn === null) return 1;
    if (b.datedOn === null) return -1;
    return a.datedOn < b.datedOn ? 1 : -1;
  }
  return a.title.localeCompare(b.title);
}

// ============================================================
// Reports
// ============================================================

/**
 * One report another publisher released, as Minute shows it.
 *
 * The summary and key points are BTS's words, reviewed by Lex: what the report
 * says, never what a reader should do. `sourceUrl` is the publisher's own page.
 * Minute never serves BTS's stored copy of a report, so no field here points
 * at one.
 */
export interface ClientReport {
  slug: string;
  title: string;
  publisherName: string;
  /** What the publisher calls it: 'Quarterly review', 'FEDS Note'. */
  kind: string;
  /** The publisher's date (`YYYY-MM-DD`), when it gave one. */
  publishedOn: string | null;
  /** When the report was published in Minute. "Latest" and "New" read this. */
  addedAt: string;
  sourceUrl: string;
  format: 'pdf' | 'html';
  pageCount: number | null;
  summary: string;
  keyPoints: string[];
  /**
   * A short-lived link to the report's picture, or null for the drawn cover
   * alone. `coverKind` says which picture: `page` is page one of a PDF and
   * fills the cover; `share` is the image a web page names for link previews
   * and sits at the top of the drawn cover.
   */
  coverUrl: string | null;
  coverKind: 'page' | 'share' | null;
}

export interface ClientReportRepository {
  /**
   * Published reports added on or before `ctx.asOf`, newest added first, then
   * by title so equal times sort the same way every render. `limit` caps the
   * count: the Brief shows only the latest few.
   */
  list(ctx: ReadContext, opts?: { limit?: number }): Promise<ClientReport[]>;
  /** One published report, or null. */
  bySlug(ctx: ReadContext, slug: string): Promise<ClientReport | null>;
}

/** The order `list` promises, as a comparator both adapters use. */
export function compareReports(
  a: Pick<ClientReport, 'addedAt' | 'title'>,
  b: Pick<ClientReport, 'addedAt' | 'title'>,
): number {
  const byTime = b.addedAt.localeCompare(a.addedAt);
  if (byTime !== 0) return byTime;
  return a.title.localeCompare(b.title);
}

// ============================================================
// Prepare
// ============================================================

export type ArtefactType =
  | 'board_paper'
  | 'audit_committee_note'
  | 'treasury_policy'
  | 'trustee_minute'
  | 'investment_strategy_addendum'
  | 'auditor_evidence'
  | 'valuation_pack';

export interface TemplateSection {
  id: string;
  /** Always a question. Validation rejects anything that is not. */
  prompt: string;
  /** Why a board or auditor asks this. The teaching layer. */
  why: string;
  facts: string[];
  optional: boolean;
  regulatoryReference?: string;
  /**
   * The precedent section: where facts cited from `/register` land.
   *
   * At most one per template, checked by the validator. The register and
   * `/prepare` are the same feature at two stages — gathering evidence and
   * assembling it — and this is the join between them.
   */
  acceptsCitations: boolean;
  /**
   * Where findings cited from the Brief land. At most one per template. A
   * finding is a market observation, not precedent, so it has its own section.
   */
  acceptsFindings: boolean;
}

export interface PrepareTemplate {
  id: string;
  slug: string;
  version: string;
  title: string;
  artefactType: ArtefactType;
  clientType: ClientType | 'both';
  regulatoryReferences: string[];
  sections: TemplateSection[];
  factsRequired: string[];
}

export interface ResolvedFacts {
  facts: Fact[];
  absent: AbsentFact[];
  resolvedAt: string;
}

export interface ClientPrepareRepository {
  templates(ctx: ReadContext, clientType: ClientType): Promise<PrepareTemplate[]>;
  template(ctx: ReadContext, slug: string): Promise<PrepareTemplate | null>;
  /** Cleared facts only. Requested-but-uncleared keys come back in `absent`. */
  resolveFacts(ctx: ReadContext, keys: string[]): Promise<ResolvedFacts>;
}

// ============================================================
// Identity, for the export front matter
// ============================================================

/**
 * Read from `company_profile`, which is a singleton.
 *
 * A `/prepare` export may be read by an auditor, so the front matter carries
 * the legal name and ABN rather than the trading name — see
 * `.claude/skills/bts-design/references/naming.md` on the three registers.
 *
 * No AR number and no licensee. BTS holds no AFS authorisation, so a field for
 * one could only ever be empty, and an empty licence line on an export invites
 * the reader to wonder which kind of empty it is.
 */
export interface CompanyIdentity {
  legalName: string;
  tradingName: string;
  abn: string | null;
  acn: string | null;
}

/**
 * A statement of position, served verbatim.
 *
 * `service_statement` is the blocking gate's document: what the service is and
 * is not. Deliberately not an FSG — none is required, and publishing one would
 * wrongly imply an authorisation BTS does not hold.
 *
 * `information_notice` is the standing notice in the app shell and in every
 * `/prepare` export. Not a "general advice warning": that phrase implies
 * licensed general advice, which is a different thing from factual information.
 */
export interface ComplianceDocument {
  id: string;
  docType: 'service_statement' | 'information_notice' | 'privacy_policy' | 'terms';
  title: string;
  version: string;
  body: string;
  effectiveFrom: string | null;
}

/**
 * The whole profile, for resolving a compliance document's variables.
 *
 * Distinct from `CompanyIdentity`, which is the four fields a `/prepare` export
 * puts in its front matter. The Service Statement needs registered address,
 * public contact details and complaints contact as well — and putting those in
 * `CompanyIdentity` would push nine fields into every export's front matter to
 * serve one document.
 */
export type CompanyProfile = Record<string, string | null>;

export interface ClientComplianceRepository {
  identity(ctx: ReadContext): Promise<CompanyIdentity | null>;
  /** For document variable resolution. Null when the profile is unset. */
  profile(ctx: ReadContext): Promise<CompanyProfile | null>;
  /** The active document of a type, or null when none has been drafted. */
  activeDocument(
    ctx: ReadContext,
    docType: ComplianceDocument['docType'],
  ): Promise<ComplianceDocument | null>;
  /** What the subscriber has acknowledged, newest first. Powers `/account`. */
  acknowledgements(
    ctx: ReadContext,
  ): Promise<Array<{ documentVersion: string; acknowledgedAt: string }>>;
}

// ============================================================
// Seats, for /account
// ============================================================

export interface ClientSeat {
  fullName: string;
  email: string;
  role: 'primary' | 'member';
  status: 'invited' | 'active' | 'disabled';
  lastSeenAt: string | null;
}

export interface ClientSubscription {
  displayName: string;
  clientType: ClientType;
  status: 'invited' | 'active' | 'paused' | 'lapsed' | 'cancelled';
  startedAt: string | null;
  renewsAt: string | null;
  seats: ClientSeat[];
}

export interface ClientAccountRepository {
  subscription(ctx: ReadContext): Promise<ClientSubscription | null>;
}

// ============================================================
// The only three writes in the application
// ============================================================

/**
 * The sections a visit can be recorded against: the route keys an edition
 * selects from, plus the Reference hub. A closed list, mirrored by a CHECK
 * constraint in `20261214100000_client_usage_counts.sql` —
 * `apps/client/lib/usage.test.ts` fails if the two disagree.
 */
export const CLIENT_SECTIONS = [
  'brief',
  'reference',
  'editions',
  'indicators',
  'signals',
  'register',
  'library',
  'glossary',
  'law',
  'reports',
  'prepare',
  'account',
] as const;

export type ClientSection = (typeof CLIENT_SECTIONS)[number];

/**
 * What a subscriber can tap to give feedback. Every value is a closed list,
 * mirrored by the CHECK constraints in `20261229150000_client_feedback.sql`;
 * `apps/client/lib/feedback.test.ts` fails if the two disagree.
 *
 * - `section`: one section of the Brief, useful or not quite, with optional
 *   reasons.
 * - `brief`: the Brief as a whole, with optional sections that could be better.
 * - `problem` and `idea`: picked on Account's Help and feedback page.
 */
export const CLIENT_FEEDBACK = {
  briefSections: ['news', 'report', 'findings', 'changes', 'indicators'],
  sectionRatings: ['useful', 'not_quite'],
  sectionReasons: [
    'hard_to_follow',
    'out_of_date',
    'figure_looks_wrong',
    'link_broken',
    'too_long',
    'missing_something',
  ],
  briefRatings: ['useful', 'mixed', 'not_for_me'],
  problems: ['page_wont_load', 'signing_in', 'export_or_print', 'figure_looks_wrong'],
  ideas: ['more_library', 'more_law', 'another_template'],
} as const;

export type ClientBriefSection = (typeof CLIENT_FEEDBACK.briefSections)[number];
export type ClientSectionReason = (typeof CLIENT_FEEDBACK.sectionReasons)[number];

export type ClientFeedback =
  | {
      kind: 'section';
      briefId: string;
      section: ClientBriefSection;
      rating: (typeof CLIENT_FEEDBACK.sectionRatings)[number];
      reasons: ClientSectionReason[];
    }
  | {
      kind: 'brief';
      briefId: string;
      rating: (typeof CLIENT_FEEDBACK.briefRatings)[number];
      sections: ClientBriefSection[];
    }
  | { kind: 'problem'; topic: (typeof CLIENT_FEEDBACK.problems)[number] }
  | { kind: 'idea'; topic: (typeof CLIENT_FEEDBACK.ideas)[number] };

/**
 * All four are deliberately narrow, and none accepts free text.
 *
 * The third, `recordVisit`, arrived for the go/no-go usage counts (Dec 2026).
 * It passed the test the comment here used to pose — is the boundary still
 * architectural? — because its only argument is a member of a closed list and
 * the table behind it has no column a sentence could land in.
 *
 * The fourth, `recordFeedback` (Dec 2026), was asked the same question and
 * passes for the same reason: every field is a member of a list in
 * `CLIENT_FEEDBACK` or a BTS content id, and the table checks each one. A
 * fifth write is the moment to ask again.
 */
export interface ClientWriteRepository {
  acknowledgeDisclosure(input: {
    documentId: string;
    documentVersion: string;
    ipAddress?: string;
  }): Promise<void>;

  recordGeneration(input: {
    templateId: string;
    templateVersion: string;
    artefactType: ArtefactType;
    factSnapshot: Fact[];
    event: 'created' | 'facts_refreshed' | 'exported';
  }): Promise<void>;

  /**
   * That this seat opened this section today. A count, never content: no path,
   * no query string, no referrer. A repeat the same day is a no-op.
   */
  recordVisit(section: ClientSection): Promise<void>;

  /**
   * A tap on one of the fixed feedback choices. Never words: see
   * `CLIENT_FEEDBACK`. Subscribers cannot read their feedback back.
   */
  recordFeedback(feedback: ClientFeedback): Promise<void>;
}

// ============================================================
// Composite
// ============================================================

/**
 * What `apps/client` holds instead of a database client.
 *
 * Not a `Bundle<K>` slice of `RepositoryDomains`: the client domains are
 * different read models over the same spine, not the same interfaces scoped
 * differently. `ClientRegisterEntry` and the internal `RegisterEntry` share a
 * name and almost nothing else — one carries `withheld` and basis chips for a
 * director, the other carries only what cleared Lex. Collapsing them would put
 * a `mode` branch inside the register component, which is exactly the failure
 * `RepositoryMode`'s comment warns about.
 */
export interface ClientDataContext {
  session: ClientSessionRepository;
  brief: ClientBriefRepository;
  signals: ClientSignalRepository;
  indicators: ClientIndicatorRepository;
  register: ClientRegisterRepository;
  library: ClientLibraryRepository;
  glossary: ClientGlossaryRepository;
  law: ClientLawRepository;
  reports: ClientReportRepository;
  prepare: ClientPrepareRepository;
  compliance: ClientComplianceRepository;
  account: ClientAccountRepository;
  writes: ClientWriteRepository;
}

/**
 * The read domains, as data.
 *
 * The conformance suite walks this to assert assertion 1 — that no repository
 * other than `writes` exposes a mutating method — so a new domain is covered by
 * adding it here rather than by remembering to add a test.
 */
export const CLIENT_READ_DOMAINS = [
  'session',
  'brief',
  'signals',
  'indicators',
  'register',
  'library',
  'glossary',
  'law',
  'reports',
  'prepare',
  'compliance',
  'account',
] as const satisfies ReadonlyArray<Exclude<keyof ClientDataContext, 'writes'>>;

export type ClientReadDomain = (typeof CLIENT_READ_DOMAINS)[number];
