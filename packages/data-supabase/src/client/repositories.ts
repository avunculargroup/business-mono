import {
  GLOSSARY_CATEGORIES,
  HEADLINE_CATEGORIES,
  HEADLINES_STALE_AFTER_DAYS,
  LAW_KINDS,
  LAW_STANDINGS,
  compareLawItems,
  compareReports,
  compareHeadlines,
} from '@platform/data';
import type {
  Brief,
  BriefHeadline,
  BriefHeadlines,
  ClientAccountRepository,
  ClientBriefRepository,
  ClientComplianceRepository,
  ClientGlossaryRepository,
  ClientIndicatorRepository,
  ClientLawRepository,
  ClientReport,
  ClientReportRepository,
  ClientLibraryRepository,
  ClientPrepareRepository,
  ClientRegisterEntry,
  ClientRegisterRepository,
  ClientSession,
  ClientSessionRepository,
  ClientSignalRepository,
  ClientSubscription,
  ClientType,
  ComplianceClass,
  CompanyProfile,
  ComplianceDocument,
  GlossaryCategory,
  GlossaryEntry,
  GlossaryLinkKind,
  GlossaryTerm,
  HeadlineCategory,
  IndicatorChange,
  IndicatorReading,
  IndicatorSeries,
  LawEntry,
  LawEvent,
  LawItem,
  LawKind,
  LawStanding,
  LibrarySection,
  PrepareTemplate,
  Paginated,
  QueryOptions,
  ReadContext,
  Signal,
  SignalAdvisory,
  SignalRelease,
  SignalReleaseNotes,
} from '@platform/data';
import { macroMetricKey, parseTemplate } from '@platform/shared';
import {
  buildMetricCatalog,
  toClientFinding,
  type MacroCatalogRow,
  type MetricCatalog,
  type OnchainCatalogRow,
} from './briefFindings';
import { requireDisclosure, type ClientAdapterContext } from './context';
import { resolveFacts } from './facts';

const COMPLIANCE_CLASSES: readonly ComplianceClass[] = [
  'neutral',
  'valuation_adjacent',
  'advice_adjacent',
  'solvency_adjacent',
];

/**
 * Narrows a free-text database column to the union the contract declares.
 *
 * The columns are `TEXT` with CHECK constraints rather than enums, so a value
 * outside the union is possible in principle. Falling back to the most
 * conservative member is the right failure: an unrecognised compliance class
 * treated as `solvency_adjacent` hides a row that should perhaps have shown,
 * whereas treating it as `neutral` shows one that should perhaps have been
 * gated.
 */
function toComplianceClass(value: string | null): ComplianceClass {
  return COMPLIANCE_CLASSES.includes(value as ComplianceClass)
    ? (value as ComplianceClass)
    : 'solvency_adjacent';
}

// ============================================================
// Session
// ============================================================

export function createClientSessionRepository(
  adapter: ClientAdapterContext,
): ClientSessionRepository {
  return {
    /**
     * Not gated on the disclosure — this is what the gate itself renders from,
     * and a session that cannot read its own name cannot be shown a document to
     * acknowledge.
     */
    async current(_ctx: ReadContext): Promise<ClientSession | null> {
      const { data } = await adapter.client
        .from('client_users')
        .select('id, account_id')
        .eq('id', adapter.principal.userId)
        .maybeSingle();

      if (!data) return null;

      const { data: account } = await adapter.client
        .from('client_accounts')
        .select('display_name, client_type')
        .eq('id', data.account_id)
        .maybeSingle();

      if (!account) return null;

      return {
        userId: data.id,
        accountId: data.account_id,
        clientType: account.client_type as ClientType,
        displayName: account.display_name,
        disclosureCurrent: await adapter.disclosureCurrent(),
      };
    },
  };
}

// ============================================================
// The Brief
// ============================================================

type MarketReportRow = {
  id: string;
  as_of: string | null;
  report_mode: string | null;
  narration_markdown: string | null;
  findings: unknown;
};

function toBrief(row: MarketReportRow, catalog: MetricCatalog): Brief {
  const raw = Array.isArray(row.findings) ? row.findings : [];

  return {
    id: row.id,
    publishedAt: row.as_of ?? '',
    narration: row.narration_markdown ?? '',
    // The stored shape is the findings engine's, not this read model's, so the
    // whole translation lives in briefFindings.ts. Reading its field names
    // straight off the JSON is what used to render a headline-less card with
    // "Source not attached" under it.
    findings: raw.map((item, index) =>
      toClientFinding(item, index, row.id, row.as_of ?? '', catalog),
    ),
    // A column, not an inference from an empty list. A quiet day is a published
    // report that says nothing cleared the floor; no report at all is `null`
    // from `latest()`. Different states, and the page renders them differently.
    isQuietDay: row.report_mode === 'quiet',
  };
}

const BRIEF_COLUMNS = 'id, as_of, report_mode, narration_markdown, findings';

export function createClientBriefRepository(
  adapter: ClientAdapterContext,
): ClientBriefRepository {
  /**
   * The indicator catalogue, fetched once per bundle.
   *
   * Two small reads — every active series in both tables — rather than a
   * filtered lookup per brief, because `recent()` spans a week of reports whose
   * findings touch an unpredictable handful of series, and the macro side is
   * keyed by a slug of its label that no `.in()` can express. Memoised for the
   * same reason the disclosure check is: one page render reads the latest brief
   * and the last seven days, and that is one catalogue between them.
   */
  let pending: Promise<MetricCatalog> | null = null;

  const catalogue = (): Promise<MetricCatalog> => {
    pending ??= (async () => {
      const [onchain, macro] = await Promise.all([
        adapter.client
          .from('onchain_indicators')
          .select('key, name, short_label, unit, decimals, provider, provider_metric_code, derivation_spec')
          .eq('is_active', true),
        adapter.client
          .from('economic_indicators')
          .select('name, short_label, unit, decimals, provider, provider_series_code, provider_table_ref')
          .eq('is_active', true),
      ]);

      return buildMetricCatalog(
        (onchain.data ?? []) as OnchainCatalogRow[],
        (macro.data ?? []) as MacroCatalogRow[],
      );
    })();
    return pending;
  };

  return {
    async latest(ctx: ReadContext): Promise<Brief | null> {
      await requireDisclosure(adapter);

      const [{ data }, catalog] = await Promise.all([
        adapter.client
          .from('market_reports')
          .select(BRIEF_COLUMNS)
          .eq('status', 'published')
          .lte('as_of', ctx.asOf.toISOString().slice(0, 10))
          .order('as_of', { ascending: false })
          .limit(1)
          .maybeSingle(),
        catalogue(),
      ]);

      return data ? toBrief(data as MarketReportRow, catalog) : null;
    },

    async recent(ctx: ReadContext, days: number): Promise<Brief[]> {
      await requireDisclosure(adapter);

      const from = new Date(ctx.asOf.getTime() - days * 86_400_000);
      const [{ data }, catalog] = await Promise.all([
        adapter.client
          .from('market_reports')
          .select(BRIEF_COLUMNS)
          .eq('status', 'published')
          .gte('as_of', from.toISOString().slice(0, 10))
          .lte('as_of', ctx.asOf.toISOString().slice(0, 10))
          .order('as_of', { ascending: false }),
        catalogue(),
      ]);

      return (data ?? []).map((row) => toBrief(row as MarketReportRow, catalog));
    },

    async byDate(ctx: ReadContext, date: string): Promise<Brief | null> {
      await requireDisclosure(adapter);

      // A date out of the URL. Anything that is not a calendar date, or is
      // after asOf, has no edition, and saying so costs no query.
      if (!ISO_DATE.test(date) || date > ctx.asOf.toISOString().slice(0, 10)) return null;

      const [{ data }, catalog] = await Promise.all([
        adapter.client
          .from('market_reports')
          .select(BRIEF_COLUMNS)
          .eq('status', 'published')
          .eq('as_of', date)
          .maybeSingle(),
        catalogue(),
      ]);

      return data ? toBrief(data as MarketReportRow, catalog) : null;
    },

    async headlines(ctx: ReadContext): Promise<BriefHeadlines> {
      await requireDisclosure(adapter);

      // RLS serves only published and empty editions, and only the headlines
      // of a published one that were not withdrawn. The status filter here
      // says the same thing in the query, so a policy change shows up as a
      // test failure, not as a pending edition on the page.
      const oldest = new Date(ctx.asOf.getTime() - HEADLINES_STALE_AFTER_DAYS * 86_400_000);
      const { data: edition } = await adapter.client
        .from('brief_headline_editions')
        .select('id, edition_date, status, window_end')
        .in('status', ['published', 'empty'])
        .lte('window_end', ctx.asOf.toISOString())
        .gte('window_end', oldest.toISOString())
        .order('edition_date', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!edition) return { state: 'not_yet' };

      const row = edition as HeadlineEditionRow;
      const base = { editionDate: row.edition_date, asAt: row.window_end };
      if (row.status === 'empty') return { state: 'empty', ...base };

      const { data } = await adapter.client
        .from('brief_headlines')
        .select('id, title, source_name, source_url, category, published_at, paywalled')
        .eq('edition_id', row.id)
        .is('withdrawn_at', null);

      const headlines = ((data ?? []) as HeadlineRow[])
        .filter((h) => (HEADLINE_CATEGORIES as readonly string[]).includes(h.category))
        .map(toHeadline)
        .sort(compareHeadlines);

      // Every row withdrawn reads as a quiet day: the edition published and
      // nothing in it stands.
      if (headlines.length === 0) return { state: 'empty', ...base };

      // Glossary terms each story's summary uses. The summary is internal and
      // stays in the database: the function returns slugs only. A failed read
      // costs the extra chips, never the headlines.
      const { data: slugRows } = await adapter.client.rpc('brief_headline_glossary_slugs', {
        p_edition_id: row.id,
      });
      const slugsByHeadline = new Map<string, string[]>();
      for (const one of (slugRows ?? []) as Array<{ headline_id: string; slug: string }>) {
        slugsByHeadline.set(one.headline_id, [...(slugsByHeadline.get(one.headline_id) ?? []), one.slug]);
      }
      for (const headline of headlines) {
        const slugs = slugsByHeadline.get(headline.id);
        if (slugs) headline.glossarySlugs = [...slugs].sort();
      }

      // RLS serves a quote only while its headline is live. The check against
      // the rows above says the same in code, so a quote never shows without
      // the story it came from.
      const { data: quoteRow } = await adapter.client
        .from('brief_quotes')
        .select('id, quote_text, speaker_name, speaker_role, headline_id')
        .eq('edition_id', row.id)
        .is('withdrawn_at', null)
        .maybeSingle();
      const q = quoteRow as QuoteRow | null;
      const quote =
        q && headlines.some((h) => h.id === q.headline_id)
          ? {
              id: q.id,
              text: q.quote_text,
              speakerName: q.speaker_name,
              speakerRole: q.speaker_role,
              headlineId: q.headline_id,
            }
          : null;
      return { state: 'populated', ...base, headlines, quote };
    },

    async archive(ctx: ReadContext, opts?: QueryOptions): Promise<Paginated<Brief>> {
      await requireDisclosure(adapter);

      const offset = opts?.offset ?? 0;
      // Without a limit, PostgREST's own row cap applies; asking for it
      // explicitly keeps `hasMore` honest if the archive ever outgrows it.
      const limit = opts?.limit ?? ARCHIVE_MAX_ROWS;

      const [{ data, count }, catalog] = await Promise.all([
        adapter.client
          .from('market_reports')
          .select(BRIEF_COLUMNS, { count: 'exact' })
          .eq('status', 'published')
          .lte('as_of', ctx.asOf.toISOString().slice(0, 10))
          .order('as_of', { ascending: false })
          .range(offset, offset + limit - 1),
        catalogue(),
      ]);

      const items = (data ?? []).map((row) => toBrief(row as MarketReportRow, catalog));
      const total = count ?? offset + items.length;
      return { items, total, hasMore: offset + items.length < total };
    },
  };
}

type HeadlineEditionRow = {
  id: string;
  edition_date: string;
  status: string;
  window_end: string;
};

type QuoteRow = {
  id: string;
  quote_text: string;
  speaker_name: string;
  speaker_role: string | null;
  headline_id: string;
};

type HeadlineRow = {
  id: string;
  title: string;
  source_name: string;
  source_url: string;
  category: string;
  published_at: string | null;
  paywalled: boolean | null;
};

function toHeadline(row: HeadlineRow): BriefHeadline {
  return {
    id: row.id,
    title: row.title,
    sourceName: row.source_name,
    sourceUrl: row.source_url,
    category: row.category as HeadlineCategory,
    publishedAt: row.published_at,
    paywalled: row.paywalled === true,
  };
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ARCHIVE_MAX_ROWS = 1000;

// ============================================================
// Signals
// ============================================================

type SignalRow = {
  id: string;
  entity_name: string | null;
  product_service_id: string | null;
  advisor_partner_id: string | null;
  change_type: string | null;
  title: string | null;
  summary: string | null;
  compliance_class: string | null;
  client_note: string | null;
  occurred_at: string | null;
  detected_at: string | null;
  external_url: string | null;
  source: string | null;
  payload: unknown;
};

/**
 * Change types that describe something that did *not* happen.
 *
 * "Last attested 401 days ago, expected cadence quarterly" is a signal, and
 * arguably the most valuable one on the page — so it renders as a first-class
 * item rather than as a gap. Matching on a prefix rather than an exact list
 * because the ingest side coins new absence types faster than this list would
 * be updated, and a missed absence renders as an ordinary signal, which is a
 * mild failure rather than a leak.
 */
function isAbsence(changeType: string | null): boolean {
  if (!changeType) return false;
  return /^(missing|absent|stale|not_|no_|lapsed|expired|overdue)/.test(changeType);
}

// One literal for the same reason as the selects below: a concatenation widens
// to `string` and loses the inferred row type.
const SIGNAL_COLUMNS =
  'id, entity_name, product_service_id, advisor_partner_id, change_type, title, summary, compliance_class, client_note, occurred_at, detected_at, external_url, source, payload';

function toSignal(row: SignalRow): Signal {
  const payload = (row.payload ?? {}) as Record<string, unknown>;
  // A release payload names its versions old_version/new_version; the other
  // change types use the state names.
  const previous =
    payload['previous_state'] ?? payload['previous'] ?? payload['from'] ?? payload['old_version'];
  // An advisory is named by its CVE where it has one, else its GHSA id.
  const current =
    payload['current_state'] ?? payload['current'] ?? payload['to'] ?? payload['new_version']
    ?? (row.change_type === 'advisory' ? (payload['cve_id'] ?? payload['ghsa_id']) : undefined);
  const observedAt = row.occurred_at ?? row.detected_at ?? '';

  return {
    id: row.id,
    entityName: row.entity_name ?? 'Unnamed entity',
    entityId: row.product_service_id ?? row.advisor_partner_id,
    changeType: row.change_type ?? 'change',
    previousState: typeof previous === 'string' ? previous : null,
    currentState: typeof current === 'string' ? current : (row.title ?? ''),
    observedAt,
    complianceClass: toComplianceClass(row.compliance_class),
    // client_note only. curator_note is written for a director and is allowed
    // to editorialise; it is not selected above, so it cannot leak by mistake.
    clientNote: row.client_note,
    provenance: {
      sourceName: row.source ?? 'Ecosystem watch',
      ...(row.external_url ? { sourceUrl: row.external_url } : {}),
      asAt: observedAt,
      basis: 'observed',
    },
    isAbsenceSignal: isAbsence(row.change_type),
    release: row.change_type === 'release' ? toRelease(payload) : null,
    advisory: row.change_type === 'advisory' ? toAdvisory(payload) : null,
  };
}

function shortText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' && value.length <= 80 ? value.trim() : null;
}

/** The published fields of an advisory payload; anything not a short string reads as absent. */
function toAdvisory(payload: Record<string, unknown>): SignalAdvisory {
  return {
    severity: shortText(payload['severity']),
    affectedRange: shortText(payload['affected_range']),
    patchedVersions: shortText(payload['patched_versions']),
  };
}

/**
 * The release facts in a release payload. Strict about shape: a field that is
 * not exactly what the adapter writes is treated as absent, because a
 * subscriber should never be told the notes mention security on a guess.
 */
function toRelease(payload: Record<string, unknown>): SignalRelease {
  const notes = payload['notes'];
  let read: SignalReleaseNotes | null = null;

  if (notes && typeof notes === 'object' && !Array.isArray(notes)) {
    const facts = notes as Record<string, unknown>;
    const ids = Array.isArray(facts['advisory_ids'])
      ? facts['advisory_ids'].filter(
          (id): id is string => typeof id === 'string' && /^(CVE-\d{4}-\d{4,7}|GHSA(-[a-z0-9]{4}){3})$/.test(id),
        )
      : [];
    read = {
      mentionsSecurity: facts['mentions_security'] === true,
      mentionsBreakingChange: facts['mentions_breaking_change'] === true,
      advisoryIds: ids,
    };
  }

  return { prerelease: payload['prerelease'] === true, notes: read };
}

export function createClientSignalRepository(
  adapter: ClientAdapterContext,
): ClientSignalRepository {
  return {
    async list(_ctx: ReadContext, query = {}): Promise<Signal[]> {
      await requireDisclosure(adapter);

      // client_relevant and client_promoted_by are also the RLS predicate, so
      // this filter is belt and braces. Both are deliberate: the policy is what
      // makes a forgotten filter safe, and the filter is what makes the query
      // readable to someone who has not read the policy.
      let builder = adapter.client
        .from('ecosystem_changes')
        .select(SIGNAL_COLUMNS)
        .eq('client_relevant', true)
        .not('client_promoted_by', 'is', null)
        .order('occurred_at', { ascending: false, nullsFirst: false });

      if (query.since) builder = builder.gte('occurred_at', query.since);
      if (query.categories?.length) builder = builder.in('change_type', query.categories);
      builder = builder.limit(query.limit ?? 50);

      const { data } = await builder;
      return (data ?? []).map((row) => toSignal(row as SignalRow));
    },

    async byEntity(_ctx: ReadContext, entityId: string): Promise<Signal[]> {
      await requireDisclosure(adapter);

      const { data } = await adapter.client
        .from('ecosystem_changes')
        .select(SIGNAL_COLUMNS)
        .eq('client_relevant', true)
        .not('client_promoted_by', 'is', null)
        .or(`product_service_id.eq.${entityId},advisor_partner_id.eq.${entityId}`)
        .order('occurred_at', { ascending: false, nullsFirst: false });

      return (data ?? []).map((row) => toSignal(row as SignalRow));
    },
  };
}

// ============================================================
// Indicators
// ============================================================

/**
 * Cadence in days, from the frequency word the indicator declares.
 *
 * Which column supplies that word differs by table, and the two tables disagree
 * about what their `poll_frequency` means — see the macro branch of `series()`.
 *
 * Drives the freshness indicator — the only gold on the page — so an unknown
 * frequency maps to a long cadence rather than a short one. Over-reporting
 * staleness on every series would train the reader to ignore the colour, which
 * costs more than missing one stale series.
 */
function cadenceDays(frequency: string | null): number {
  switch (frequency) {
    case 'hourly':
    case 'daily':
      return 1;
    case 'weekly':
      return 7;
    case 'monthly':
      return 31;
    case 'quarterly':
      return 92;
    default:
      return 365;
  }
}

/**
 * The page reads two unrelated tables, so a series key has to say which one.
 *
 * This is not a scheme of this adapter's own: the findings engine already
 * unified both catalogues under one metric key — `onchain_indicators.key`
 * unprefixed, and `macro:<slug of short_label>` for an economic indicator, via
 * `macroMetricKey` in `@platform/shared`. That namespace is in the database,
 * not only in code: `finding_divergence_pairs` seeds `macro:us_m2`,
 * `macro:s_p_500`, `macro:gold` and `macro:dxy` against a bare
 * `btc_price_usd`, and every `market_reports.findings[].metric_key` is written
 * in it. `briefFindings.ts` already mirrors it to caption the Brief.
 *
 * So this page uses it too. A second scheme would have put two different
 * meanings behind the same `macro:` prefix in one app.
 *
 * Why not the surrogate `id`, which is the one column every macro row has:
 * because it would have been that second scheme. `provider_series_code` is no
 * use either — it is NULL for the RBA cash rate, AU broad money and gold, three
 * of the ten active rows — which is the trap `macroMetricKey` was coined to
 * avoid in the first place.
 */
function isMacroKey(key: string): boolean {
  return key.startsWith('macro:');
}

/**
 * How many observations a series carries at most, newest first.
 *
 * An embedded PostgREST select is capped by the server's `max-rows`, and what
 * it drops when the cap bites is unspecified because an embedded resource has
 * no order unless one is asked for. `btc_price_usd` holds 2,670 current
 * observations (and 92k rows in total, the demoted vintages of the duplicate
 * poll that 20260824110000 cleaned up), so this is not hypothetical: an
 * unordered, unbounded read of that series can return an arbitrary slice, and
 * then `points.at(-1)` — the figure the page prints — is an arbitrary day.
 *
 * Ordering descending and capping makes the newest end the one that survives.
 * 400 daily points is a bit over a year, which covers the sparkline the read
 * model describes and the latest/prior pair the page renders.
 */
const MAX_POINTS = 400;

/**
 * Formats a value once, here, so nothing downstream can do arithmetic on a
 * series point. Same rule as Fact.value.
 */
function formatPoint(value: number, decimals: number): string {
  return new Intl.NumberFormat('en-AU', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

/**
 * Formats a change computed by the view. Signed for anything but zero, so the
 * direction is stated as a fact; the page adds no colour and no arrow.
 */
function formatChange(value: number, decimals: number): string {
  return new Intl.NumberFormat('en-AU', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    signDisplay: 'exceptZero',
  }).format(value);
}

/**
 * The unit a change is in. A change in a percentage is percentage points: "+0.25
 * percent" would read as a relative move, which is a different figure.
 */
function changeUnit(unit: string | null): string | undefined {
  if (!unit) return undefined;
  return unit === 'percent' ? 'pp' : unit;
}

function toChange(
  change: number | null,
  since: string | null,
  decimals: number,
  unit: string | null,
): IndicatorChange | null {
  if (change === null || since === null) return null;
  const changeIn = changeUnit(unit);
  return {
    value: formatChange(change, decimals),
    ...(changeIn ? { unit: changeIn } : {}),
    since,
    basis: 'derived',
  };
}

export function createClientIndicatorRepository(
  adapter: ClientAdapterContext,
): ClientIndicatorRepository {
  return {
    async latest(_ctx: ReadContext): Promise<IndicatorReading[]> {
      await requireDisclosure(adapter);

      // Two views, one row per series, the change computed in Postgres. The
      // views carry the same is_active / is_displayed gates as `available()`,
      // so the two answer the same keys.
      const [onchain, macro] = await Promise.all([
        adapter.client.from('v_client_onchain_latest').select('*').order('key'),
        adapter.client.from('v_client_indicator_latest').select('*').order('short_label'),
      ]);

      const out: IndicatorReading[] = [];

      for (const row of onchain.data ?? []) {
        if (!row.key || row.latest_value === null || row.latest_at === null) continue;
        const digits = row.decimals ?? 2;
        out.push({
          key: row.key,
          label: row.short_label ?? row.name ?? row.key,
          ...(row.unit ? { unit: row.unit } : {}),
          sourceName: row.provider ?? 'Unattributed',
          expectedCadenceDays: cadenceDays(row.poll_frequency),
          lastObservedAt: row.latest_at,
          value: formatPoint(row.latest_value, digits),
          change: toChange(row.change, row.previous_at, digits, row.unit),
        });
      }

      for (const row of macro.data ?? []) {
        if (!row.short_label || row.latest_value === null || row.latest_at === null) continue;
        const digits = row.decimals ?? 2;
        out.push({
          key: macroMetricKey(row.short_label),
          label: row.short_label,
          ...(row.unit ? { unit: row.unit } : {}),
          sourceName: row.provider ?? 'Unattributed',
          // `period_granularity`, never `poll_frequency`: see series() below.
          expectedCadenceDays: cadenceDays(row.period_granularity),
          lastObservedAt: row.latest_at,
          value: formatPoint(row.latest_value, digits),
          change: toChange(row.change, row.previous_at, digits, row.unit),
        });
      }

      return out;
    },

    async available(_ctx: ReadContext): Promise<Array<{ key: string; label: string }>> {
      await requireDisclosure(adapter);

      // `economic_indicators` has no `is_displayed`: the macro catalogue is
      // small and hand-seeded, so `is_active` is the only gate it carries.
      // Adding a display flag there is a migration, not a filter invented here.
      const [onchain, macro] = await Promise.all([
        adapter.client
          .from('onchain_indicators')
          .select('key, name, short_label')
          .eq('is_active', true)
          .eq('is_displayed', true)
          .order('key'),
        adapter.client
          .from('economic_indicators')
          .select('short_label, name')
          .eq('is_active', true)
          .order('short_label'),
      ]);

      return [
        ...(onchain.data ?? [])
          .filter((row): row is typeof row & { key: string } => Boolean(row.key))
          .map((row) => ({
            key: row.key,
            label: row.short_label ?? row.name ?? row.key,
          })),
        ...(macro.data ?? []).map((row) => ({
          key: macroMetricKey(row.short_label),
          label: row.short_label ?? row.name,
        })),
      ];
    },

    async series(
      _ctx: ReadContext,
      keys: string[],
      fromDate?: string,
    ): Promise<IndicatorSeries[]> {
      await requireDisclosure(adapter);
      if (keys.length === 0) return [];

      const macroKeys = new Set(keys.filter(isMacroKey));
      const onchainKeys = keys.filter((key) => !isMacroKey(key));

      const [onchain, macro] = await Promise.all([
        onchainKeys.length > 0
          ? adapter.client
            .from('onchain_indicators')
            .select(
              'key, name, short_label, unit, decimals, provider, poll_frequency, onchain_observations(value, observed_at)',
            )
            .in('key', onchainKeys)
            // Superseded vintages stay on the table as history, so without this
            // a revised day renders twice — and for btc_price_usd, where 89k of
            // 92k rows are demoted duplicates, it is the difference between
            // reading 2,670 rows and reading all of them.
            .eq('onchain_observations.is_current', true)
            .gte('onchain_observations.observed_at', fromDate ?? '0001-01-01')
            .order('observed_at', {
              referencedTable: 'onchain_observations',
              ascending: false,
            })
            .limit(MAX_POINTS, { referencedTable: 'onchain_observations' })
          : null,
        // The macro slug is computed from `short_label`, so no `.in()` can
        // express it and the match happens below. The catalogue is twelve rows
        // and the page asks for all of them, so this reads what it needs.
        macroKeys.size > 0
          ? adapter.client
            .from('economic_indicators')
            .select(
              'short_label, name, unit, decimals, provider, period_granularity, indicator_observations(value, period_date)',
            )
            .eq('is_active', true)
            .eq('indicator_observations.is_current', true)
            .gte('indicator_observations.period_date', fromDate ?? '0001-01-01')
            .order('period_date', {
              referencedTable: 'indicator_observations',
              ascending: false,
            })
            .limit(MAX_POINTS, { referencedTable: 'indicator_observations' })
          : null,
      ]);

      const out: IndicatorSeries[] = [];

      for (const row of onchain?.data ?? []) {
        if (!row.key) continue;
        // Back to ascending: the query ordered newest-first so the cap would
        // keep the newest end, and the read model's points run oldest-first.
        const observations = ((row.onchain_observations ?? []) as Array<{
          value: number | null;
          observed_at: string | null;
        }>)
          .filter((o) => o.value !== null && o.observed_at !== null)
          .sort((a, b) => (a.observed_at! < b.observed_at! ? -1 : 1));

        if (observations.length === 0) continue;

        const digits = row.decimals ?? 2;
        out.push({
          key: row.key,
          label: row.short_label ?? row.name ?? row.key,
          ...(row.unit ? { unit: row.unit } : {}),
          sourceName: row.provider ?? 'Unattributed',
          expectedCadenceDays: cadenceDays(row.poll_frequency),
          lastObservedAt: observations.at(-1)!.observed_at!,
          points: observations.map((o) => ({
            at: o.observed_at!,
            value: formatPoint(o.value!, digits),
          })),
        });
      }

      for (const row of macro?.data ?? []) {
        const key = macroMetricKey(row.short_label);
        if (!macroKeys.has(key)) continue;

        const observations = ((row.indicator_observations ?? []) as Array<{
          value: number | null;
          period_date: string | null;
        }>)
          .filter((o) => o.value !== null && o.period_date !== null)
          .sort((a, b) => (a.period_date! < b.period_date! ? -1 : 1));

        if (observations.length === 0) continue;

        out.push({
          key,
          label: row.short_label ?? row.name,
          ...(row.unit ? { unit: row.unit } : {}),
          sourceName: row.provider,
          // `period_granularity`, never `poll_frequency`. The poll cadence is
          // how often we hit the API — daily for the RBA cash rate, which is
          // polled every day so a decision is caught the same day. Reporting
          // that as the expected cadence would mark a quarterly CPI print stale
          // the day after it lands. The column exists precisely because the two
          // are different; see 20260703000000_add_market_indicators.sql.
          expectedCadenceDays: cadenceDays(row.period_granularity),
          lastObservedAt: observations.at(-1)!.period_date!,
          points: observations.map((o) => ({
            at: o.period_date!,
            value: formatPoint(o.value!, row.decimals),
          })),
        });
      }

      return out;
    },
  };
}

// ============================================================
// Register
// ============================================================

type RegisterRow = {
  slug: string | null;
  legal_name: string | null;
  jurisdiction: string | null;
  tier: string | null;
  client_summary: string | null;
  company_listings: Array<{ ticker: string | null }> | null;
  research_company_facts: Array<{
    field_key: string | null;
    label: string | null;
    value: string | null;
    as_of: string | null;
    is_superseded: boolean | null;
  }> | null;
  treasury_events: Array<{
    event_date: string | null;
    headline: string | null;
    detail: string | null;
    basis: string | null;
    disclosure_venue: string | null;
  }> | null;
};

const REGISTER_COLUMNS =
  'slug, legal_name, jurisdiction, tier, client_summary, company_listings(ticker), research_company_facts(field_key, label, value, as_of, is_superseded), treasury_events(event_date, headline, detail, basis, disclosure_venue)';

/**
 * Field keys whose facts describe how an entity implemented something.
 *
 * Read from `field_source_minimums.client_fact_class`, which the RLS policy
 * also reads — so an outcome fact does not reach this process at all, and this
 * filter is the second of two locks rather than the only one.
 *
 * Fetched once per bundle and memoised, because it is a seven-row lookup that
 * every register read would otherwise repeat.
 */
async function implementationFactKeys(
  adapter: ClientAdapterContext,
): Promise<Set<string>> {
  const { data } = await adapter.client
    .from('field_source_minimums')
    .select('field_key, client_fact_class')
    .eq('client_fact_class', 'implementation');

  return new Set((data ?? []).map((row) => row.field_key));
}

/**
 * Facts a register entry is expected to state, so a missing one can be named.
 *
 * Absence is a fact: a reader who cannot see whether an entity has disclosed
 * its custody arrangement is worse off than one told it has not. So the entry
 * carries the gap explicitly rather than rendering a shorter list.
 */
const EXPECTED_FIELDS: ReadonlyArray<[string, string]> = [
  ['custody_arrangement', 'Custody arrangement'],
  ['holdings_basis', 'Basis of stated holdings'],
  ['auditor', 'Auditor'],
];

function toRegisterEntry(
  row: RegisterRow,
  implementationKeys: Set<string>,
): ClientRegisterEntry {
  const facts = (row.research_company_facts ?? [])
    .filter((f) => !f.is_superseded)
    // Implementation facts only. "How did they do it" is precedent; "how did it
    // go for them" is performance, and performance figures about named listed
    // securities is the one shape this product must not take. An unclassified
    // key fails this test, which is the intended direction.
    .filter((f) => f.field_key !== null && implementationKeys.has(f.field_key));

  const position = facts
    .filter((f) => f.value !== null)
    .map((f) => ({
      label: f.label ?? f.field_key ?? 'Fact',
      value: f.value!,
      asAt: f.as_of ?? '',
    }));

  const present = new Set(facts.map((f) => f.field_key));
  const statedAbsences = EXPECTED_FIELDS.filter(([key]) => !present.has(key)).map(
    ([, label]) => ({
      label,
      reason: 'Not disclosed in any document the register holds',
    }),
  );

  const ledger = (row.treasury_events ?? [])
    .filter((e) => e.event_date)
    .sort((a, b) => (a.event_date! < b.event_date! ? 1 : -1))
    .map((e) => ({
      eventDate: e.event_date!,
      description: e.headline ?? e.detail ?? 'Treasury event',
      provenance: {
        sourceName: e.disclosure_venue ?? 'Regulated disclosure',
        asAt: e.event_date!,
        basis: 'reported' as const,
      },
    }));

  return {
    slug: row.slug ?? '',
    entityName: row.legal_name ?? 'Unnamed entity',
    jurisdiction: row.jurisdiction ?? 'Unstated',
    // Ticker is never a key — display only, and an entity may have none.
    tickers: (row.company_listings ?? [])
      .map((l) => l.ticker)
      .filter((t): t is string => Boolean(t)),
    tier: row.tier ?? 'unclassified',
    summary: row.client_summary?.trim() || null,
    position,
    ledger,
    statedAbsences,
    provenance: ledger.map((l) => l.provenance),
  };
}

export function createClientRegisterRepository(
  adapter: ClientAdapterContext,
): ClientRegisterRepository {
  return {
    async list(_ctx: ReadContext): Promise<ClientRegisterEntry[]> {
      await requireDisclosure(adapter);

      const [{ data }, implementationKeys] = await Promise.all([
        adapter.client
          .from('research_companies')
          .select(REGISTER_COLUMNS)
          .eq('review_state', 'internal')
          .eq('client_cleared', true)
          .order('legal_name'),
        implementationFactKeys(adapter),
      ]);

      return (data ?? []).map((row) => toRegisterEntry(row as RegisterRow, implementationKeys));
    },

    async bySlug(_ctx: ReadContext, slug: string): Promise<ClientRegisterEntry | null> {
      await requireDisclosure(adapter);

      const [{ data }, implementationKeys] = await Promise.all([
        adapter.client
          .from('research_companies')
          .select(REGISTER_COLUMNS)
          .eq('review_state', 'internal')
          .eq('client_cleared', true)
          .eq('slug', slug)
          .maybeSingle(),
        implementationFactKeys(adapter),
      ]);

      return data ? toRegisterEntry(data as RegisterRow, implementationKeys) : null;
    },
  };
}

// ============================================================
// Library
// ============================================================

export function createClientLibraryRepository(
  adapter: ClientAdapterContext,
): ClientLibraryRepository {
  return {
    async sections(_ctx: ReadContext, clientType: ClientType): Promise<LibrarySection[]> {
      await requireDisclosure(adapter);

      // Two queries rather than an embedded select. The bridge types in
      // packages/db carry no PostgREST relationship metadata, so an embed does
      // not type — and rather than hand-write that metadata into a file whose
      // whole purpose is to be deleted, the join happens here. Revisit when the
      // generated types catch up.
      const { data: sections } = await adapter.client
        .from('client_library_sections')
        .select('id, key, title, sort_order')
        .in('client_type', ['both', clientType])
        .order('sort_order');

      if (!sections?.length) return [];

      const { data: entries } = await adapter.client
        .from('client_library_entries')
        .select(
          // One literal, not a concatenation: supabase-js infers the row type
          // from the select string at the type level, and `'a' + 'b'` widens to
          // `string`, which infers as GenericStringError instead of a row.
          'section_id, slug, title, body, regulatory_references, last_reviewed_at, review_due_date, sort_order',
        )
        .eq('status', 'published')
        .in('section_id', sections.map((section) => section.id))
        .order('sort_order');

      const bySection = new Map<string, LibrarySection['entries']>();
      for (const entry of entries ?? []) {
        const list = bySection.get(entry.section_id) ?? [];
        list.push({
          slug: entry.slug,
          title: entry.title,
          body: entry.body,
          regulatoryReferences: entry.regulatory_references ?? [],
          lastReviewedAt: entry.last_reviewed_at ?? '',
          reviewDueDate: entry.review_due_date,
        });
        bySection.set(entry.section_id, list);
      }

      return sections.map((section) => ({
        key: section.key,
        title: section.title,
        entries: bySection.get(section.id) ?? [],
      }));
    },

    async entry(_ctx: ReadContext, slug: string) {
      await requireDisclosure(adapter);

      const { data } = await adapter.client
        .from('client_library_entries')
        .select('slug, title, body, regulatory_references, last_reviewed_at, review_due_date')
        .eq('status', 'published')
        .eq('slug', slug)
        .maybeSingle();

      if (!data) return null;

      return {
        slug: data.slug,
        title: data.title,
        body: data.body,
        regulatoryReferences: data.regulatory_references ?? [],
        lastReviewedAt: data.last_reviewed_at ?? '',
        reviewDueDate: data.review_due_date,
      };
    },
  };
}

// ============================================================
// Glossary
// ============================================================

const GLOSSARY_LINK_KINDS: readonly GlossaryLinkKind[] = ['article', 'video', 'paper'];

function toGlossaryCategory(value: string): GlossaryCategory {
  return (GLOSSARY_CATEGORIES as readonly string[]).includes(value)
    ? (value as GlossaryCategory)
    : 'bitcoin';
}

function byTerm<T extends { term: string }>(a: T, b: T): number {
  return a.term.localeCompare(b.term);
}

type GlossaryTermRow = {
  slug: string;
  term: string;
  category: string;
  summary: string;
  aliases: string[] | null;
  metric_keys: string[] | null;
};

function toGlossaryTerm(row: GlossaryTermRow): GlossaryTerm {
  return {
    slug: row.slug,
    term: row.term,
    category: toGlossaryCategory(row.category),
    summary: row.summary,
    aliases: row.aliases ?? [],
    metricKeys: row.metric_keys ?? [],
  };
}

/**
 * Published entries and their approved links.
 *
 * RLS does the filtering a subscriber depends on: a draft entry, or a link
 * nobody approved, is not readable by a client session at all. The `status`
 * filters here repeat it so a team session reading through this adapter
 * gets the subscriber's view, not the editor's.
 *
 * Sorted in code, not by the database: the contract says A to Z by
 * `localeCompare`, and a database collation is a second definition of that.
 */
export function createClientGlossaryRepository(
  adapter: ClientAdapterContext,
): ClientGlossaryRepository {
  return {
    async terms(_ctx: ReadContext): Promise<GlossaryTerm[]> {
      await requireDisclosure(adapter);

      const { data } = await adapter.client
        .from('client_glossary_entries')
        .select('slug, term, category, summary, aliases, metric_keys')
        .eq('status', 'published');

      return (data ?? []).map(toGlossaryTerm).sort(byTerm);
    },

    async entry(_ctx: ReadContext, slug: string): Promise<GlossaryEntry | null> {
      await requireDisclosure(adapter);

      const { data: row } = await adapter.client
        .from('client_glossary_entries')
        .select('id, slug, term, category, summary, body, aliases, metric_keys, related_slugs, last_reviewed_at')
        .eq('status', 'published')
        .eq('slug', slug)
        .maybeSingle();

      if (!row) return null;

      // Two more reads, not an embed, for the reason the library gives.
      const [{ data: links }, { data: related }] = await Promise.all([
        adapter.client
          .from('client_glossary_links')
          .select('kind, title, url, source_name, length_note, checked_at, sort_order')
          .eq('entry_id', row.id)
          .eq('status', 'approved')
          .order('sort_order'),
        (row.related_slugs ?? []).length > 0
          ? adapter.client
              .from('client_glossary_entries')
              .select('slug, term')
              .eq('status', 'published')
              .in('slug', row.related_slugs ?? [])
          : Promise.resolve({ data: [] as Array<{ slug: string; term: string }> }),
      ]);

      return {
        ...toGlossaryTerm(row),
        body: row.body,
        lastReviewedAt: row.last_reviewed_at ?? '',
        links: (links ?? [])
          .filter((link) => GLOSSARY_LINK_KINDS.includes(link.kind as GlossaryLinkKind))
          .map((link) => ({
            kind: link.kind as GlossaryLinkKind,
            title: link.title,
            url: link.url,
            sourceName: link.source_name,
            lengthNote: link.length_note,
            checkedAt: link.checked_at ?? '',
          })),
        // In the order the entry lists them, which is the author's order.
        related: (row.related_slugs ?? []).flatMap((relatedSlug) => {
          const found = (related ?? []).find((one) => one.slug === relatedSlug);
          return found ? [{ slug: found.slug, term: found.term }] : [];
        }),
      };
    },
  };
}

// ============================================================
// Law and rulings
// ============================================================

function toLawKind(value: string): LawKind {
  return (LAW_KINDS as readonly string[]).includes(value) ? (value as LawKind) : 'legislation';
}

function toLawStanding(value: string): LawStanding {
  return (LAW_STANDINGS as readonly string[]).includes(value) ? (value as LawStanding) : 'current';
}

/** `history` is JSONB: keep only well-formed events, oldest first. */
function toLawHistory(value: unknown): LawEvent[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (event): event is LawEvent =>
        typeof event === 'object'
        && event !== null
        && typeof (event as LawEvent).on === 'string'
        && typeof (event as LawEvent).note === 'string',
    )
    .map(({ on, note }) => ({ on, note }))
    .sort((a, b) => (a.on < b.on ? -1 : a.on > b.on ? 1 : 0));
}

type LawItemRow = {
  slug: string;
  kind: string;
  title: string;
  citation: string;
  authority: string;
  dated_on: string | null;
  summary: string;
  standing: string;
  standing_note: string | null;
  standing_checked_at: string | null;
  aliases: string[] | null;
};

function toLawItem(row: LawItemRow): LawItem {
  return {
    slug: row.slug,
    kind: toLawKind(row.kind),
    title: row.title,
    citation: row.citation,
    authority: row.authority,
    datedOn: row.dated_on,
    summary: row.summary,
    standing: toLawStanding(row.standing),
    standingNote: row.standing_note,
    standingCheckedAt: row.standing_checked_at ?? '',
    aliases: row.aliases ?? [],
  };
}

/**
 * Published entries for an edition, and one entry with its sources.
 *
 * RLS is the filter a subscriber depends on: a draft, or an entry for the
 * other edition, is not readable by a client session at all. The `status` and
 * `client_type` filters here repeat it so a team session reading through this
 * adapter gets the subscriber's view.
 *
 * Sorted in code by `compareLawItems`, the one definition of the order.
 */
export function createClientLawRepository(adapter: ClientAdapterContext): ClientLawRepository {
  return {
    async entries(_ctx: ReadContext, clientType: ClientType): Promise<LawItem[]> {
      await requireDisclosure(adapter);

      const { data } = await adapter.client
        .from('client_law_entries')
        .select(
          'slug, kind, title, citation, authority, dated_on, summary, standing, standing_note, standing_checked_at, aliases',
        )
        .eq('status', 'published')
        .in('client_type', ['both', clientType]);

      return (data ?? []).map(toLawItem).sort(compareLawItems);
    },

    async entry(_ctx: ReadContext, slug: string): Promise<LawEntry | null> {
      await requireDisclosure(adapter);

      const { data: row } = await adapter.client
        .from('client_law_entries')
        .select(
          'id, slug, kind, title, citation, authority, dated_on, summary, body, still_open, standing, standing_note, standing_checked_at, standing_check_due, compilation, in_force_from, history, client_type, aliases, related_slugs, last_reviewed_at',
        )
        .eq('status', 'published')
        .eq('slug', slug)
        .maybeSingle();

      if (!row) return null;

      // Two more reads, not an embed, for the reason the library gives.
      const [{ data: sources }, { data: related }] = await Promise.all([
        adapter.client
          .from('client_law_sources')
          .select('title, url, source_name, is_primary, sort_order')
          .eq('entry_id', row.id)
          .order('sort_order'),
        (row.related_slugs ?? []).length > 0
          ? adapter.client
              .from('client_law_entries')
              .select('slug, title, kind')
              .eq('status', 'published')
              .in('slug', row.related_slugs ?? [])
          : Promise.resolve({ data: [] as Array<{ slug: string; title: string; kind: string }> }),
      ]);

      const appliesTo = row.client_type === 'corporate' || row.client_type === 'smsf'
        ? row.client_type
        : 'both';

      return {
        ...toLawItem(row),
        body: row.body,
        stillOpen: row.still_open,
        compilation: row.compilation,
        inForceFrom: row.in_force_from,
        history: toLawHistory(row.history),
        // The primary source first, then the author's order.
        sources: [...(sources ?? [])]
          .sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || a.sort_order - b.sort_order)
          .map((source) => ({
            title: source.title,
            url: source.url,
            sourceName: source.source_name,
            isPrimary: source.is_primary,
          })),
        related: (row.related_slugs ?? []).flatMap((relatedSlug) => {
          const found = (related ?? []).find((one) => one.slug === relatedSlug);
          return found ? [{ slug: found.slug, title: found.title, kind: toLawKind(found.kind) }] : [];
        }),
        appliesTo,
        lastReviewedAt: row.last_reviewed_at ?? '',
        standingCheckDue: row.standing_check_due,
      };
    },
  };
}

// ============================================================
// Reports
// ============================================================

type ReportRow = {
  slug: string;
  title: string;
  publisher_name: string;
  report_kind: string;
  published_on: string | null;
  published_at: string | null;
  source_url: string;
  file_format: string;
  page_count: number | null;
  summary: string;
  key_points: string[] | null;
  cover_path: string | null;
  cover_kind: string | null;
};

/** Published in Minute on or before `asOf`. Compared as times, not strings. */
function addedBy(report: ClientReport, asOf: Date): boolean {
  const added = Date.parse(report.addedAt);
  return !Number.isNaN(added) && added <= asOf.getTime();
}

const REPORT_COLUMNS =
  'slug, title, publisher_name, report_kind, published_on, published_at, source_url, file_format, page_count, summary, key_points, cover_path, cover_kind';

/** The private bucket report watch writes page-one covers to. */
const COVER_BUCKET = 'report-covers';

/** Long enough for a page and its images to load, short enough not to be worth sharing. */
const COVER_URL_SECONDS = 60 * 60;

function toClientReport(row: ReportRow, coverUrl: string | null = null): ClientReport {
  const coverKind = coverUrl && (row.cover_kind === 'page' || row.cover_kind === 'share') ? row.cover_kind : null;
  return {
    slug: row.slug,
    title: row.title,
    publisherName: row.publisher_name,
    kind: row.report_kind,
    publishedOn: row.published_on,
    addedAt: row.published_at ?? '',
    sourceUrl: row.source_url,
    format: row.file_format === 'pdf' ? 'pdf' : 'html',
    pageCount: row.page_count,
    summary: row.summary,
    keyPoints: row.key_points ?? [],
    coverUrl: coverKind ? coverUrl : null,
    coverKind,
  };
}

/**
 * Signed links for the rows' covers, minted with the subscriber's own session,
 * so storage's policy (a published report's cover only) decides. A failed
 * signing costs the picture, never the report: the page draws a cover instead.
 */
async function coverUrls(adapter: ClientAdapterContext, rows: ReportRow[]): Promise<Map<string, string>> {
  const paths = rows.map((row) => row.cover_path).filter((path): path is string => Boolean(path));
  const urls = new Map<string, string>();
  if (paths.length === 0) return urls;
  try {
    const { data } = await adapter.client.storage.from(COVER_BUCKET).createSignedUrls(paths, COVER_URL_SECONDS);
    for (const one of data ?? []) {
      if (one.path && one.signedUrl && !one.error) urls.set(one.path, one.signedUrl);
    }
  } catch {
    // No pictures this render.
  }
  return urls;
}

function withCovers(rows: ReportRow[], urls: Map<string, string>): ClientReport[] {
  return rows.map((row) => toClientReport(row, row.cover_path ? (urls.get(row.cover_path) ?? null) : null));
}

/**
 * Published reports, newest first.
 *
 * RLS serves a subscriber published rows only; the `status` filter repeats it
 * so a team session reading through this adapter gets the subscriber's view.
 * The as-at bound and the order are applied in the query and again in code,
 * where `compareReports` is the one definition of the order.
 */
export function createClientReportRepository(adapter: ClientAdapterContext): ClientReportRepository {
  return {
    async list(ctx: ReadContext, opts: { limit?: number } = {}): Promise<ClientReport[]> {
      await requireDisclosure(adapter);

      const asOf = ctx.asOf.toISOString();
      let query = adapter.client
        .from('client_reports')
        .select(REPORT_COLUMNS)
        .eq('status', 'published')
        .lte('published_at', asOf)
        .order('published_at', { ascending: false });
      if (opts.limit !== undefined) query = query.limit(opts.limit);

      const { data } = await query;

      const added = ((data ?? []) as ReportRow[])
        .filter((row) => addedBy(toClientReport(row), ctx.asOf))
        .sort((a, b) => compareReports(toClientReport(a), toClientReport(b)));
      const rows = opts.limit === undefined ? added : added.slice(0, opts.limit);
      return withCovers(rows, await coverUrls(adapter, rows));
    },

    async bySlug(ctx: ReadContext, slug: string): Promise<ClientReport | null> {
      await requireDisclosure(adapter);

      const { data: row } = await adapter.client
        .from('client_reports')
        .select(REPORT_COLUMNS)
        .eq('status', 'published')
        .eq('slug', slug)
        .maybeSingle();

      if (!row) return null;
      const report = row as ReportRow;
      if (!addedBy(toClientReport(report), ctx.asOf)) return null;
      return withCovers([report], await coverUrls(adapter, [report]))[0] ?? null;
    },
  };
}

// ============================================================
// Prepare
// ============================================================

type TemplateRow = {
  id: string;
  slug: string;
  version: string;
  title: string;
  artefact_type: string;
  client_type: string;
  regulatory_references: string[] | null;
  facts_required: string[] | null;
  body: string;
};

/**
 * Front matter loses to the row.
 *
 * The body's YAML and the columns carry the same fields, and they can disagree
 * — a founder editing the body without bumping the column, most likely. The
 * columns win because they are what the CHECK constraints and the RLS policy
 * see: `prepare_templates_client_read` filters on `client_type`, so a body
 * claiming `both` while the column says `smsf` must not widen who gets it.
 */
function toPrepareTemplate(row: TemplateRow): PrepareTemplate {
  const parsed = parseTemplate(row.body);

  return {
    id: row.id,
    slug: row.slug,
    version: row.version,
    title: row.title,
    artefactType: row.artefact_type as PrepareTemplate['artefactType'],
    clientType: row.client_type as PrepareTemplate['clientType'],
    regulatoryReferences: row.regulatory_references ?? parsed.regulatoryReferences,
    factsRequired: row.facts_required ?? parsed.factsRequired,
    sections: parsed.sections,
  };
}

const TEMPLATE_COLUMNS =
  'id, slug, version, title, artefact_type, client_type, regulatory_references, facts_required, body';

export function createClientPrepareRepository(
  adapter: ClientAdapterContext,
): ClientPrepareRepository {
  return {
    async templates(_ctx: ReadContext, clientType: ClientType): Promise<PrepareTemplate[]> {
      await requireDisclosure(adapter);

      const { data } = await adapter.client
        .from('prepare_templates')
        .select(TEMPLATE_COLUMNS)
        .eq('status', 'active')
        .in('client_type', ['both', clientType])
        .order('title');

      return (data ?? []).map((row) => toPrepareTemplate(row as TemplateRow));
    },

    async template(_ctx: ReadContext, slug: string): Promise<PrepareTemplate | null> {
      await requireDisclosure(adapter);

      const { data } = await adapter.client
        .from('prepare_templates')
        .select(TEMPLATE_COLUMNS)
        .eq('status', 'active')
        .eq('slug', slug)
        .maybeSingle();

      return data ? toPrepareTemplate(data as TemplateRow) : null;
    },

    resolveFacts(ctx: ReadContext, keys: string[]) {
      return resolveFacts(adapter, ctx, keys);
    },
  };
}

// ============================================================
// Compliance and identity
// ============================================================

export function createClientComplianceRepository(
  adapter: ClientAdapterContext,
): ClientComplianceRepository {
  return {
    async identity(_ctx: ReadContext) {
      await requireDisclosure(adapter);

      const { data } = await adapter.client
        .from('company_profile')
        .select('legal_name, trading_name, abn, acn')
        .maybeSingle();

      if (!data) return null;

      return {
        legalName: data.legal_name,
        tradingName: data.trading_name,
        abn: data.abn,
        acn: data.acn,
      };
    },

    /**
     * Not gated, for the same reason `activeDocument` is not: the Service
     * Statement is rendered from this, and a blocked session has to be able to
     * read the document it is being asked to acknowledge.
     */
    async profile(_ctx: ReadContext) {
      const { data } = await adapter.client
        .from('company_profile')
        .select(
          'legal_name, trading_name, abn, acn, registered_address, registered_state, registered_postcode, public_phone, public_email, public_website, complaints_contact, complaints_email, complaints_phone, privacy_policy_url',
        )
        .maybeSingle();

      return data ? (data as CompanyProfile) : null;
    },

    /**
     * Not gated. This is the one read a blocked session must be able to make —
     * otherwise the gate is a wall, and a subscriber is asked to acknowledge a
     * Service Statement the app will not show them.
     */
    async activeDocument(
      _ctx: ReadContext,
      docType: ComplianceDocument['docType'],
    ): Promise<ComplianceDocument | null> {
      const { data } = await adapter.client
        .from('compliance_documents')
        .select('id, doc_type, title, version, body, effective_from')
        .eq('doc_type', docType)
        .eq('status', 'active')
        .maybeSingle();

      if (!data) return null;

      return {
        id: data.id,
        docType: data.doc_type as ComplianceDocument['docType'],
        title: data.title,
        version: data.version,
        body: data.body,
        effectiveFrom: data.effective_from,
      };
    },

    async acknowledgements(_ctx: ReadContext) {
      await requireDisclosure(adapter);

      const { data } = await adapter.client
        .from('client_disclosures')
        .select('document_version, acknowledged_at')
        .eq('client_user_id', adapter.principal.userId)
        .order('acknowledged_at', { ascending: false });

      return (data ?? []).map((row) => ({
        documentVersion: row.document_version,
        acknowledgedAt: row.acknowledged_at,
      }));
    },
  };
}

// ============================================================
// Account
// ============================================================

export function createClientAccountRepository(
  adapter: ClientAdapterContext,
): ClientAccountRepository {
  return {
    async subscription(_ctx: ReadContext): Promise<ClientSubscription | null> {
      await requireDisclosure(adapter);

      // Two queries, for the same reason as the library sections above.
      const { data } = await adapter.client
        .from('client_accounts')
        .select(
          'display_name, client_type, subscription_status, subscription_started_at, subscription_renews_at',
        )
        .eq('id', adapter.principal.accountId)
        .maybeSingle();

      if (!data) return null;

      const { data: seats } = await adapter.client
        .from('client_users')
        .select('full_name, email, role, status, last_seen_at')
        .eq('account_id', adapter.principal.accountId)
        .order('full_name');

      return {
        displayName: data.display_name,
        clientType: data.client_type as ClientType,
        status: data.subscription_status as ClientSubscription['status'],
        startedAt: data.subscription_started_at,
        renewsAt: data.subscription_renews_at,
        seats: (seats ?? []).map((seat) => ({
          fullName: seat.full_name,
          email: seat.email,
          role: seat.role as 'primary' | 'member',
          status: seat.status as 'invited' | 'active' | 'disabled',
          lastSeenAt: seat.last_seen_at,
        })),
      };
    },
  };
}
