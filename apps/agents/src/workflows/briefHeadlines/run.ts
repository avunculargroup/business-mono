/**
 * briefHeadlines: copies the morning's curated stories into a dated, client-
 * safe edition of Minute's "In the news".
 *
 * Started at the end of the news curation routine, after the team email. It
 * selects nothing: the editor already chose the stories. It filters, checks
 * and copies, with exactly one model call (Lex over the titles), so it is a
 * plain async function rather than an agent. It is not a Mastra workflow
 * either: the founder's approval is a review queue in HQ (/news/daily) backed
 * by the edition's own `pending` status, so there is no suspended run to keep.
 *
 * Steps: open the edition → eligibility and top-up → Lex → publish now, or
 * leave pending for a founder when review mode is on → log to agent_activity
 * and email the team. Never throws into the routine.
 *
 * Spec: "Feature Spec — Headlines in The Brief (Minute)", Pipeline.
 */
import { BRIEF_NO_CREDIT_NOTE, BRIEF_NO_CREDIT_SKIPPED, cleanNewsTitle } from '@platform/shared';
import { isOutOfCreditError } from '../../lib/llmErrors.js';
import { createLogger } from '../../lib/logger.js';
import { buildClassifyPrompt, verdictsByIndex, type ComplianceClass } from './classify.js';
import { eligibilityOf, type Eligibility, type HeadlineCandidate } from './eligibility.js';
import { buildQuotePrompt, decideQuotes, findQuoteCandidates, type QuoteStory, type QuoteVerdict } from './quote.js';

const log = createLogger('brief-headlines');

export interface BriefHeadlinesSettings {
  enabled: boolean;
  /** When on, an edition waits in HQ for a founder to publish it. */
  review_mode: boolean;
  /** Top up from the same window when fewer than this many curated stories pass. */
  min_items: number;
  max_items: number;
  /** Team members emailed when a day's picks include a site nobody has vetted. */
  vet_notify_ids: string[];
  /** Look for a quote of the day in the day's stories. On unless set to false. */
  quote_of_the_day?: boolean;
}

export const DEFAULT_SETTINGS: BriefHeadlinesSettings = {
  enabled: false,
  review_mode: true,
  min_items: 3,
  max_items: 6,
  vet_notify_ids: [],
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The curation routine's `action_config.brief_headlines`, or null when off. */
export function parseSettings(raw: unknown): BriefHeadlinesSettings | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r['enabled'] !== true) return null;
  const int = (v: unknown, fallback: number, max: number) =>
    typeof v === 'number' && Number.isInteger(v) && v >= 0 ? Math.min(v, max) : fallback;
  return {
    enabled: true,
    // Review mode is the default and stays on unless switched off explicitly.
    review_mode: r['review_mode'] !== false,
    min_items: int(r['min_items'], DEFAULT_SETTINGS.min_items, 6),
    max_items: int(r['max_items'], DEFAULT_SETTINGS.max_items, 6),
    vet_notify_ids: Array.isArray(r['vet_notify_ids'])
      ? r['vet_notify_ids'].filter((v): v is string => typeof v === 'string' && UUID.test(v))
      : [],
    quote_of_the_day: r['quote_of_the_day'] !== false,
  };
}

export interface CuratedRef {
  kind: 'news' | 'podcast';
  id: string;
  editor_position: number;
}

export interface BriefHeadlinesInput {
  editionDate: string;
  windowStart: string;
  windowEnd: string;
  curated: CuratedRef[];
  settings: BriefHeadlinesSettings;
}

export type LoadedCandidate = HeadlineCandidate & { publisher_name: string | null };

export interface ReviewRow {
  edition_id: string;
  news_item_id: string | null;
  episode_id: string | null;
  origin: 'curated' | 'top_up';
  editor_position: number | null;
  eligibility: Eligibility;
  compliance_class: ComplianceClass | null;
  compliance_notes: string | null;
  verdict: 'neutral' | 'withheld' | 'dropped';
  title: string | null;
  /** For a story from a site nobody has vetted: the site, and Lex's view of it. */
  site_host?: string | null;
  site_suggestion?: 'approve' | 'ignore' | null;
  site_name?: string | null;
  site_reason?: string | null;
}

/** One line considered for the quote of the day, as Lex left it. */
export interface QuoteCandidateRow {
  edition_id: string;
  news_item_id: string;
  quote_text: string;
  speaker_name: string | null;
  speaker_role: string | null;
  compliance_class: ComplianceClass | null;
  notes: string | null;
  verdict: QuoteVerdict;
}

export interface ActivityRow {
  agent_name: 'lex';
  action: string;
  status: 'pending' | 'auto' | 'error';
  trigger_type: 'scheduled';
  trigger_ref: string;
  entity_type: 'brief_headline_editions';
  entity_id: string | null;
  notes: string;
  proposed_actions: unknown;
}

export interface EditionNotice {
  editionDate: string;
  reviewMode: boolean;
  status: 'pending' | 'published' | 'empty';
  ready: Array<{ title: string; publisher: string; origin: 'curated' | 'top_up' }>;
  withheld: Array<{ title: string; publisher: string; complianceClass: ComplianceClass | null; notes: string }>;
  dropped: Array<{ title: string; eligibility: Eligibility; notes?: string | null }>;
  toVet: Array<{ title: string; host: string; platform: boolean }>;
  /** The quote of the day, when one was chosen. */
  quote?: { text: string; speaker: string; title: string } | null;
  /** Lex could not run because the model provider is out of credit. */
  noCredit?: boolean;
}

/** Sites behind today's picks that have no publisher yet, one entry per site. */
export interface VetNotice {
  editionDate: string;
  sites: Array<{ host: string; platform: boolean; suggestion: 'approve' | 'ignore' | null; titles: string[] }>;
}

export interface BriefHeadlinesStore {
  /**
   * Opens today's edition. Returns `existing` with its status when the date
   * already has a published, empty or withdrawn edition, which is left alone.
   * A pending edition is reopened: its reviews are cleared and redone.
   */
  openEdition(input: BriefHeadlinesInput): Promise<{ id: string; status: string; existing: boolean }>;
  loadCandidates(ids: string[]): Promise<LoadedCandidate[]>;
  /** Strongest items in the window from approved publishers, excluding `excludeIds`. */
  loadTopUps(windowStart: string, excludeIds: string[], limit: number): Promise<LoadedCandidate[]>;
  podcastTitles(ids: string[]): Promise<Map<string, string>>;
  insertReviews(rows: ReviewRow[]): Promise<void>;
  publish(editionId: string): Promise<{ status: string; headlines: number }>;
  logActivity(row: ActivityRow): Promise<void>;
  /** The stories' text for the quote of the day, paywalled ones left out. */
  loadQuoteStories?(ids: string[]): Promise<QuoteStory[]>;
  insertQuoteCandidates?(rows: QuoteCandidateRow[]): Promise<void>;
}

export interface BriefHeadlinesDeps {
  store: BriefHeadlinesStore;
  /**
   * Lex's structured answer for the prompt, or null when the call failed.
   * Throws when the provider is out of credit, so the run can say so.
   */
  classify: (prompt: string) => Promise<unknown>;
  notify: (notice: EditionNotice) => Promise<void>;
  /** Emails the settings' vet_notify_ids. Optional so a run without it still works. */
  notifyVet?: (notice: VetNotice, recipientIds: string[]) => Promise<void>;
  /** Lex's structured answer on the quote candidates, or null when the call failed. */
  judgeQuotes?: (prompt: string) => Promise<unknown>;
}

export interface BriefHeadlinesResult {
  editionId: string | null;
  status: 'skipped' | 'pending' | 'published' | 'empty';
  ready: number;
  withheld: number;
  dropped: number;
  /** Lex could not run for want of model credit. */
  noCredit?: boolean;
}

export async function runBriefHeadlines(
  input: BriefHeadlinesInput,
  deps: BriefHeadlinesDeps,
): Promise<BriefHeadlinesResult> {
  const { store } = deps;
  const edition = await store.openEdition(input);
  if (edition.existing) {
    // A manual re-run from /routines never replaces what subscribers have seen.
    return { editionId: edition.id, status: 'skipped', ready: 0, withheld: 0, dropped: 0 };
  }

  const newsRefs = input.curated.filter((c) => c.kind === 'news');
  const podcastRefs = input.curated.filter((c) => c.kind === 'podcast');
  const [loaded, podcastTitles] = await Promise.all([
    store.loadCandidates(newsRefs.map((c) => c.id)),
    podcastRefs.length > 0 ? store.podcastTitles(podcastRefs.map((c) => c.id)) : Promise.resolve(new Map<string, string>()),
  ]);
  const byId = new Map(loaded.map((c) => [c.id, c]));

  type Pending = { row: Omit<ReviewRow, 'compliance_class' | 'compliance_notes' | 'verdict'>; candidate: LoadedCandidate | null };
  const pending: Pending[] = [];

  for (const ref of podcastRefs) {
    pending.push({
      candidate: null,
      row: {
        edition_id: edition.id,
        news_item_id: null,
        episode_id: ref.id,
        origin: 'curated',
        editor_position: ref.editor_position,
        eligibility: 'podcast',
        title: podcastTitles.get(ref.id) ?? null,
      },
    });
  }
  for (const ref of newsRefs) {
    const candidate = byId.get(ref.id);
    if (!candidate) continue; // deleted since curation: nothing to review
    pending.push({
      candidate,
      row: {
        edition_id: edition.id,
        news_item_id: candidate.id,
        episode_id: null,
        origin: 'curated',
        editor_position: ref.editor_position,
        eligibility: eligibilityOf(candidate),
        title: cleanNewsTitle(candidate.title),
      },
    });
  }

  // Top up deterministically when too few curated stories pass, from the
  // strongest approved items in the same window, which pass every check.
  const eligibleCount = () => pending.filter((p) => p.row.eligibility === 'eligible').length;
  if (eligibleCount() < input.settings.min_items) {
    const want = input.settings.max_items - eligibleCount();
    const exclude = pending.map((p) => p.row.news_item_id).filter((id): id is string => !!id);
    const extras = await store.loadTopUps(input.windowStart, exclude, want * 3);
    for (const candidate of extras) {
      if (eligibleCount() >= input.settings.max_items) break;
      if (eligibilityOf(candidate) !== 'eligible') continue;
      pending.push({
        candidate,
        row: {
          edition_id: edition.id,
          news_item_id: candidate.id,
          episode_id: null,
          origin: 'top_up',
          editor_position: null,
          eligibility: 'eligible',
          title: cleanNewsTitle(candidate.title),
        },
      });
    }
  }

  // Never more than max_items reach Lex; the editor's order decides which.
  let kept = 0;
  const eligible = pending.filter((p) => {
    if (p.row.eligibility !== 'eligible') return false;
    kept += 1;
    return kept <= input.settings.max_items;
  });
  // Curated stories from sites nobody has vetted go to the morning review,
  // withheld, so a founder can approve the site or keep the story. Lex judges
  // the title as usual, and the site too.
  const toVet = pending.filter((p) => p.row.eligibility === 'unvetted_publisher' && p.candidate && hostOf(p.candidate));
  const classified = [...eligible, ...toVet];

  let verdicts: ReturnType<typeof verdictsByIndex> = [];
  let noCredit = false;
  if (classified.length > 0) {
    let raw: unknown = null;
    try {
      raw = await deps.classify(
        buildClassifyPrompt(
          classified.map((p) => {
            const host = toVet.includes(p) ? hostOf(p.candidate!) : null;
            return {
              title: p.row.title ?? '',
              publisher: p.candidate?.publisher_name ?? '',
              ...(host ? { newSite: { host, platform: p.candidate!.publisher_status === 'platform' } } : {}),
            };
          }),
        ),
      );
    } catch (err) {
      raw = null; // every title withheld below: fail closed
      noCredit = isOutOfCreditError(err);
    }
    verdicts = verdictsByIndex(raw, classified.length);
  }

  const reviewRows: ReviewRow[] = pending.map((p) => {
    const index = classified.indexOf(p);
    if (index === -1) {
      // Ineligible, or eligible past max_items.
      const overLimit = p.row.eligibility === 'eligible';
      return {
        ...p.row,
        compliance_class: null,
        compliance_notes: overLimit ? 'Over the edition limit' : null,
        verdict: 'dropped',
      };
    }
    // No credit: nothing was checked. Keep only the editor's own picks for a
    // founder, unchecked, and leave out the top-ups and the stories from sites
    // nobody has vetted, which would only add to what needs vetting by hand.
    if (noCredit) {
      const keep = p.row.origin === 'curated' && !toVet.includes(p);
      return {
        ...p.row,
        compliance_class: null,
        compliance_notes: keep ? BRIEF_NO_CREDIT_NOTE : BRIEF_NO_CREDIT_SKIPPED,
        verdict: keep ? 'withheld' : 'dropped',
      };
    }
    const v = verdicts[index]!;
    if (toVet.includes(p)) {
      const platform = p.candidate!.publisher_status === 'platform';
      return {
        ...p.row,
        compliance_class: v.complianceClass,
        compliance_notes: v.complianceClass === 'neutral' ? null : v.notes || null,
        verdict: 'withheld',
        site_host: hostOf(p.candidate!),
        site_suggestion: platform ? null : v.site?.suggestion ?? null,
        site_name: platform ? p.candidate!.publisher_name : v.site?.name ?? null,
        site_reason: platform ? null : v.site?.reason ?? null,
      };
    }
    return { ...p.row, compliance_class: v.complianceClass, compliance_notes: v.notes || null, verdict: v.verdict };
  });
  await store.insertReviews(reviewRows);

  const quote = input.settings.quote_of_the_day === false ? null : await pickQuote(edition.id, reviewRows, deps);

  const publisherOf = (row: ReviewRow) =>
    pending.find((p) => p.row.news_item_id === row.news_item_id && row.news_item_id)?.candidate?.publisher_name ?? '';
  const notice: EditionNotice = {
    editionDate: input.editionDate,
    reviewMode: input.settings.review_mode,
    status: 'pending',
    ready: reviewRows
      .filter((r) => r.verdict === 'neutral')
      .map((r) => ({ title: r.title ?? '', publisher: publisherOf(r), origin: r.origin })),
    withheld: reviewRows
      .filter((r) => r.verdict === 'withheld' && !r.site_host)
      .map((r) => ({ title: r.title ?? '', publisher: publisherOf(r), complianceClass: r.compliance_class, notes: r.compliance_notes ?? '' })),
    dropped: reviewRows
      .filter((r) => r.verdict === 'dropped')
      .map((r) => ({ title: r.title ?? '(untitled)', eligibility: r.eligibility, notes: r.compliance_notes })),
    toVet: reviewRows
      .filter((r) => r.site_host)
      .map((r) => ({ title: r.title ?? '', host: r.site_host!, platform: isPlatform(r, pending) })),
    quote,
    noCredit,
  };

  // Nothing eligible publishes as a stated quiet day, review mode or not:
  // there is nothing for a founder to approve. With no credit the edition
  // always waits, so Lex can be run again on it once credit is back.
  let status: BriefHeadlinesResult['status'] = 'pending';
  if (!noCredit && ((eligible.length === 0 && toVet.length === 0) || !input.settings.review_mode)) {
    const published = await store.publish(edition.id);
    status = published.status === 'published' ? 'published' : 'empty';
  }
  notice.status = status as EditionNotice['status'];

  await store.logActivity({
    agent_name: 'lex',
    action: noCredit
      ? `Brief headlines for ${input.editionDate}: not checked, the model ran out of credit`
      : status === 'pending'
        ? `Brief headlines for ${input.editionDate}: ${notice.ready.length} ready for review`
        : `Brief headlines for ${input.editionDate}: ${status}`,
    status: status === 'pending' ? 'pending' : 'auto',
    trigger_type: 'scheduled',
    trigger_ref: `brief-headlines:${input.editionDate}`,
    entity_type: 'brief_headline_editions',
    entity_id: edition.id,
    notes: `${notice.ready.length} ready, ${notice.withheld.length} withheld, ${notice.dropped.length} dropped${quote ? ', with a quote of the day' : ''}.`,
    proposed_actions: { ready: notice.ready, withheld: notice.withheld, quote },
  });

  // Review mode always asks a founder; otherwise the team hears only when Lex
  // withheld something.
  if (status === 'pending' || notice.withheld.length > 0 || notice.toVet.length > 0) {
    await deps.notify(notice);
  }

  // One email per run, to whoever the settings name, listing each site behind
  // today's picks that kept a story out for want of a vetted publisher.
  // With no credit those stories were left out, so there is nothing to vet.
  const sites = noCredit ? [] : sitesToVet(toVet, reviewRows);
  if (sites.length > 0 && input.settings.vet_notify_ids.length > 0 && deps.notifyVet) {
    await deps.notifyVet({ editionDate: input.editionDate, sites }, input.settings.vet_notify_ids);
  }

  return {
    editionId: edition.id,
    status,
    ready: notice.ready.length,
    withheld: notice.withheld.length,
    dropped: notice.dropped.length,
    ...(noCredit ? { noCredit } : {}),
  };
}

/**
 * Finds, judges and records the day's quote candidates, from the stories Lex
 * passed. Returns the chosen one for the team email, or null. Never throws:
 * a quote is a nicety, and a failure here costs the quote, never the edition.
 */
async function pickQuote(
  editionId: string,
  reviews: ReviewRow[],
  deps: BriefHeadlinesDeps,
): Promise<EditionNotice['quote']> {
  const { store, judgeQuotes } = deps;
  if (!store.loadQuoteStories || !store.insertQuoteCandidates || !judgeQuotes) return null;
  const passed = reviews.filter((r) => r.verdict === 'neutral' && r.news_item_id);
  if (passed.length === 0) return null;
  try {
    const titles = new Map(passed.map((r) => [r.news_item_id!, r.title ?? '']));
    const stories = (await store.loadQuoteStories([...titles.keys()])).map((s) => ({
      ...s,
      title: titles.get(s.newsItemId) || s.title,
    }));
    const candidates = findQuoteCandidates(stories);
    if (candidates.length === 0) return null;

    let raw: unknown = null;
    try {
      raw = await judgeQuotes(buildQuotePrompt(candidates, stories));
    } catch (err) {
      log.warn({ err }, 'quote judging failed, no quote today');
      raw = null; // every candidate set aside below: fail closed
    }
    const decisions = decideQuotes(raw, candidates, stories);
    await store.insertQuoteCandidates(
      decisions.map((d) => ({
        edition_id: editionId,
        news_item_id: d.candidate.newsItemId,
        quote_text: d.candidate.text,
        speaker_name: d.speakerName,
        speaker_role: d.speakerRole,
        compliance_class: d.complianceClass,
        notes: d.notes,
        verdict: d.verdict,
      })),
    );
    const chosen = decisions.find((d) => d.verdict === 'chosen');
    return chosen
      ? { text: chosen.candidate.text, speaker: chosen.speakerName ?? '', title: titles.get(chosen.candidate.newsItemId) ?? '' }
      : null;
  } catch (err) {
    log.error({ err, editionId }, 'quote of the day failed, edition goes on without one');
    return null;
  }
}

function hostOf(candidate: LoadedCandidate): string | null {
  try {
    return new URL(candidate.canonical_url ?? candidate.url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return null;
  }
}

function isPlatform(row: ReviewRow, pending: Array<{ row: { news_item_id: string | null }; candidate: LoadedCandidate | null }>): boolean {
  return pending.find((p) => p.row.news_item_id === row.news_item_id)?.candidate?.publisher_status === 'platform';
}

function sitesToVet(
  rows: Array<{ row: { news_item_id: string | null; title: string | null }; candidate: LoadedCandidate | null }>,
  reviews: ReviewRow[],
): VetNotice['sites'] {
  const byHost = new Map<string, VetNotice['sites'][number]>();
  for (const { row, candidate } of rows) {
    const host = candidate ? hostOf(candidate) : null;
    if (!host || !candidate) continue;
    const review = reviews.find((r) => r.news_item_id === row.news_item_id);
    const site = byHost.get(host) ?? {
      host,
      platform: candidate.publisher_status === 'platform',
      suggestion: review?.site_suggestion ?? null,
      titles: [],
    };
    site.titles.push(row.title ?? candidate.title);
    byHost.set(host, site);
  }
  return [...byHost.values()].sort((a, b) => a.host.localeCompare(b.host));
}
