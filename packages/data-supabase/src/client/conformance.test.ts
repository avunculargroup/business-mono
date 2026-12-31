import { describe, expect, it, vi } from 'vitest';
import { describeClientContract, testReadContext } from '@platform/data/testing';
import { DisclosureRequiredError, type Principal } from '@platform/data';
import { createFakeSupabase, type FakeSupabaseClient } from '../../test/mocks/supabase';
import { createClientRepositories } from './bundle';
import type { ClientSupabaseClient } from './context';

const principal: Extract<Principal, { kind: 'client' }> = {
  kind: 'client',
  userId: 'client-user-1',
  accountId: 'account-1',
};

const SERVICE_STATEMENT = { version: '2.1' };

/**
 * Two published entries and a draft, stored out of A to Z order so the
 * adapter's sort is what the contract case sees. The draft is the one the
 * `status` filter has to drop; RLS drops it in production.
 */
const GLOSSARY_ROWS = [
  {
    id: 'g-mm', slug: 'mayer-multiple', term: 'Mayer Multiple', category: 'indicators',
    summary: 'Price over its 200-day average.', body: 'Body.', aliases: ['Mayer Multiple'],
    metric_keys: ['mayer_multiple'], related_slugs: ['200-day-moving-average', 'unpublished-term'],
    status: 'published', last_reviewed_at: '2026-12-20T00:00:00Z',
  },
  {
    id: 'g-200d', slug: '200-day-moving-average', term: '200-day moving average', category: 'indicators',
    summary: 'The average of the last 200 closes.', body: 'Body.', aliases: ['200-day moving average'],
    metric_keys: ['ma_200d'], related_slugs: [], status: 'published', last_reviewed_at: '2026-12-20T00:00:00Z',
  },
  {
    id: 'g-draft', slug: 'unpublished-term', term: 'Unpublished term', category: 'bitcoin',
    summary: 'Draft.', body: 'Draft.', aliases: [], metric_keys: [], related_slugs: [],
    status: 'draft', last_reviewed_at: null,
  },
];

const GLOSSARY_LINK_ROWS = [
  {
    entry_id: 'g-mm', kind: 'article', title: 'Approved', url: 'https://example.invalid/a',
    source_name: 'Publisher', length_note: '3 min read', checked_at: '2026-12-20T00:00:00Z',
    status: 'approved', sort_order: 0,
  },
  {
    entry_id: 'g-mm', kind: 'video', title: 'Proposed', url: 'https://example.invalid/b',
    source_name: 'Channel', length_note: null, checked_at: null, status: 'proposed', sort_order: 1,
  },
];

/**
 * Law and rulings: a case for both editions, a section for trustees only, a
 * corporate-only section and a draft, stored out of index order. The draft
 * is the one the `status` filter has to drop; RLS drops it in production.
 */
const LAW_ENTRY_BASE = {
  body: 'Body.', still_open: '', standing_note: null, standing_checked_at: '2026-12-20T00:00:00Z',
  standing_check_due: '2027-03-20', compilation: null, in_force_from: null, history: [],
  aliases: [], related_slugs: [], last_reviewed_at: '2026-12-20T00:00:00Z',
};

const LAW_ROWS = [
  {
    ...LAW_ENTRY_BASE, id: 'l-sis', slug: 'sole-purpose-test', kind: 'legislation',
    title: 'Sole purpose test', citation: 'SIS Act s 62', authority: 'Parliament', dated_on: '1993-11-30',
    summary: 'Purposes.', standing: 'in_force', client_type: 'smsf', status: 'published',
  },
  {
    ...LAW_ENTRY_BASE, id: 'l-hca', slug: 'high-court-case', kind: 'case',
    title: 'High Court case', citation: '[2026] HCA 21', authority: 'High Court', dated_on: '2026-06-17',
    summary: 'Found a product was a financial product.', standing: 'current', client_type: 'both',
    status: 'published', related_slugs: ['full-court-case', 'draft-entry'],
    history: [{ on: '2026-06-17', note: 'Allowed' }, { on: '2025-04-22', note: 'Earlier' }, { bad: true }],
  },
  {
    ...LAW_ENTRY_BASE, id: 'l-fc', slug: 'full-court-case', kind: 'case',
    title: 'Full Court case', citation: '[2025] FCAFC 1', authority: 'Federal Court', dated_on: '2025-04-22',
    summary: 'Found it was not.', standing: 'overturned', client_type: 'both', status: 'published',
  },
  {
    ...LAW_ENTRY_BASE, id: 'l-dap', slug: 'platforms', kind: 'legislation',
    title: 'Digital asset platforms', citation: 'Corporations Act pt 7.6A', authority: 'Parliament',
    dated_on: '2026-04-08', summary: 'Licensing.', standing: 'not_yet_in_force', client_type: 'corporate',
    status: 'published',
  },
  {
    ...LAW_ENTRY_BASE, id: 'l-draft', slug: 'draft-entry', kind: 'ruling', title: 'Draft ruling',
    citation: 'TD 2099/1', authority: 'ATO', dated_on: null, summary: 'Draft.', standing: 'current',
    client_type: 'both', status: 'draft',
  },
];

const LAW_SOURCE_ROWS = [
  { entry_id: 'l-hca', title: 'Release', url: 'https://example.invalid/r', source_name: 'ASIC', is_primary: false, sort_order: 0 },
  { entry_id: 'l-hca', title: 'Judgment', url: 'https://example.invalid/j', source_name: 'High Court', is_primary: true, sort_order: 1 },
  { entry_id: 'l-fc', title: 'Judgment', url: 'https://example.invalid/f', source_name: 'Federal Court', is_primary: true, sort_order: 0 },
  { entry_id: 'l-sis', title: 'Act', url: 'https://example.invalid/s', source_name: 'Register', is_primary: true, sort_order: 0 },
  { entry_id: 'l-dap', title: 'Act', url: 'https://example.invalid/d', source_name: 'Register', is_primary: true, sort_order: 0 },
];

/**
 * Three published reports, a draft, and one published after the test's
 * as-at date. Stored out of order so the adapter's sort is what the contract
 * case sees; the draft and the later one are what the filters have to drop.
 */
const CLIENT_REPORT_ROWS = [
  {
    slug: 'bis-quarterly-review-december-2025', title: 'BIS Quarterly Review, December 2025',
    publisher_name: 'Bank for International Settlements', report_kind: 'Quarterly review',
    published_on: '2025-12-08', published_at: '2025-12-09T01:00:00+00:00',
    source_url: 'https://www.bis.org/publ/qtrpdf/r_qt2512.htm', file_format: 'html', page_count: null,
    summary: 'Real yields rose in major economies.', key_points: ['Real yields rose.'], status: 'published',
  },
  {
    slug: 'rba-statement-on-monetary-policy-november-2025', title: 'Statement on Monetary Policy, November 2025',
    publisher_name: 'Reserve Bank of Australia', report_kind: 'Statement',
    published_on: '2025-11-04', published_at: '2025-12-20T02:00:00+00:00',
    source_url: 'https://www.rba.gov.au/publications/smp/2025/nov/', file_format: 'pdf', page_count: 64,
    summary: 'The RBA set out its outlook.', key_points: [], status: 'published',
    cover_path: '0b6f1d2e-4c1a-4f6e-9d3b-2a7c5e8f9a10.webp', cover_kind: 'page',
  },
  {
    slug: 'feds-note-productivity', title: 'When productivity booms, do interest rates rise?',
    publisher_name: 'Federal Reserve Board', report_kind: 'FEDS Note',
    published_on: null, published_at: '2025-12-15T00:00:00+00:00',
    source_url: 'https://www.federalreserve.gov/econres/notes/feds-notes/example.html', file_format: 'html',
    page_count: null, summary: 'What past productivity booms did to rates.', key_points: [], status: 'published',
  },
  {
    slug: 'draft-report', title: 'A draft', publisher_name: 'Publisher', report_kind: 'Report',
    published_on: null, published_at: null, source_url: 'https://example.invalid/draft', file_format: 'html',
    page_count: null, summary: 'Draft.', key_points: [], status: 'lex_review',
  },
  {
    slug: 'after-as-at', title: 'Published after the as-at date', publisher_name: 'Publisher',
    report_kind: 'Report', published_on: null, published_at: '2026-02-01T00:00:00+00:00',
    source_url: 'https://example.invalid/later', file_format: 'html', page_count: null,
    summary: 'Later.', key_points: [], status: 'published',
  },
];

/**
 * The newest day of `v_btc_trend`, where 90-day realised volatility is derived.
 *
 * This fixture used to carry an onchain indicator keyed `realised_vol_90d` with
 * its own observations. No such indicator exists in the database, and the fake
 * agreeing with the registry about it is how the fact resolved here and on no
 * pack in production.
 */
const TREND_ROWS = [
  { observed_at: '2026-09-10', close: 112480.1, realized_vol_30d: 38.412, realized_vol_90d: 41.268 },
];

const ONCHAIN_ROWS = [
  {
    key: 'btc_price_aud',
    name: 'Bitcoin price (AUD)',
    short_label: 'BTC/AUD',
    unit: 'AUD',
    decimals: 0,
    provider: 'Coin Metrics',
    poll_frequency: 'daily',
    is_active: true,
    is_displayed: true,
    onchain_observations: [
      { value: 168342.5, observed_at: '2026-09-10', is_current: true },
      { value: 167120.0, observed_at: '2026-09-09', is_current: false },
    ],
  },
];

/**
 * Shaped from the live `economic_indicators` rows, not from the registry.
 *
 * The previous fixture gave each row a `provider_series_code` of `AU_CPI_ANNUAL`
 * / `AU_CASH_RATE` — values invented to match `FACT_SOURCES`, present in no
 * database — and spelled the unit `%`, which neither indicator table uses. It
 * agreed with the adapter about a vocabulary production does not share, so two
 * broken lookups passed against it. Real labels, real unit spelling.
 */
const MACRO_ROWS = [
  {
    short_label: 'AU CPI',
    name: 'AU CPI (All Groups)',
    unit: 'index',
    decimals: 1,
    provider: 'abs',
    period_granularity: 'monthly',
    is_active: true,
    indicator_observations: [{ value: 3.2, period_date: '2026-06-01', is_current: true }],
  },
  {
    short_label: 'RBA Cash Rate',
    name: 'RBA Cash Rate Target',
    unit: 'percent',
    decimals: 2,
    provider: 'rba',
    period_granularity: 'monthly',
    is_active: true,
    indicator_observations: [{ value: 3.85, period_date: '2026-08-01', is_current: true }],
  },
];

/**
 * The two latest-reading views, as Postgres would compute them from the rows
 * above: one row per series, the previous current observation and the change.
 * BTC/AUD's second observation is not current, so it has no previous.
 */
const ONCHAIN_LATEST_ROWS = [
  {
    key: 'btc_price_aud', name: 'Bitcoin price (AUD)', short_label: 'BTC/AUD', unit: 'AUD',
    decimals: 0, provider: 'Coin Metrics', poll_frequency: 'daily',
    latest_at: '2026-09-10', latest_value: 168342.5,
    previous_at: null, previous_value: null, change: null,
  },
];

const MACRO_LATEST_ROWS = [
  {
    short_label: 'AU CPI', name: 'AU CPI (All Groups)', unit: 'index', decimals: 1,
    provider: 'abs', period_granularity: 'monthly',
    latest_at: '2026-06-01', latest_value: 3.2,
    previous_at: null, previous_value: null, change: null,
  },
  {
    short_label: 'RBA Cash Rate', name: 'RBA Cash Rate Target', unit: 'percent', decimals: 2,
    provider: 'rba', period_granularity: 'monthly',
    latest_at: '2026-08-01', latest_value: 3.85,
    previous_at: '2026-07-01', previous_value: 3.6, change: 0.25,
  },
];

/**
 * A promoted signal and an unpromoted one.
 *
 * The unpromoted row is in the dataset on purpose: assertion 5 is worth nothing
 * against a dataset that contains only rows which should come back.
 */
const SIGNAL_ROWS = [
  {
    id: 'sig-promoted',
    entity_name: 'An exchange',
    product_service_id: 'p1',
    advisor_partner_id: null,
    change_type: 'registration_status',
    title: 'AUSTRAC registration renewed',
    summary: null,
    compliance_class: 'solvency_adjacent',
    client_note: 'The registration was renewed on the date shown.',
    occurred_at: '2026-09-01T00:00:00Z',
    detected_at: '2026-09-01T02:00:00Z',
    external_url: 'https://example.test/austrac',
    source: 'AUSTRAC register',
    payload: { previous_state: 'registered', current_state: 'registered' },
    client_relevant: true,
    client_promoted_by: 'director-1',
  },
  {
    id: 'sig-unpromoted',
    entity_name: 'Another provider',
    product_service_id: 'p2',
    advisor_partner_id: null,
    change_type: 'release',
    title: 'Not cleared for clients',
    summary: null,
    compliance_class: 'neutral',
    client_note: null,
    occurred_at: '2026-09-02T00:00:00Z',
    detected_at: '2026-09-02T02:00:00Z',
    external_url: null,
    source: 'GitHub',
    payload: {},
    client_relevant: false,
    client_promoted_by: null,
  },
];

/**
 * The implementation-fact keys, as the lookup would answer.
 *
 * `operating_metric` is deliberately absent: "funding runway" is how an entity
 * is faring, not how it implemented anything, and outcome facts never reach
 * `/register`.
 */
const IMPLEMENTATION_KEYS = [
  'accounting_treatment',
  'covenants',
  'custody',
  'identity',
  'ledger_event',
  'mandate',
];

const TEMPLATE_ROWS = [
  {
    id: 't-corp',
    slug: 'board-paper-treasury',
    version: '1.0',
    title: 'Board paper',
    artefact_type: 'board_paper',
    client_type: 'corporate',
    regulatory_references: ['AASB 138'],
    facts_required: ['btc_spot_aud'],
    body: '---\nslug: board-paper-treasury\n---\n\n::section id=purpose\nprompt: What decision is sought?\nwhy: Because a paper that names no decision invites one.\nfacts: []\n::\n',
    status: 'active',
  },
  {
    id: 't-smsf',
    slug: 'trustee-minute',
    version: '1.0',
    title: 'Trustee minute',
    artefact_type: 'trustee_minute',
    client_type: 'smsf',
    regulatory_references: ['SIS Reg 4.09'],
    facts_required: [],
    body: '---\nslug: trustee-minute\n---\n\n::section id=matter\nprompt: What matter was considered?\nwhy: Because the minute is the record.\nfacts: []\n::\n',
    status: 'active',
  },
];

/**
 * Three reports, stored out of date order so the adapter's `order` is what puts
 * them newest first, and one of them held, so its `status` filter is what
 * keeps a report nobody approved out of the archive.
 */
const REPORT_ROWS: Record<string, unknown>[] = [
  {
    id: 'report-quiet',
    as_of: '2025-12-30',
    status: 'published',
    report_mode: 'quiet',
    narration_markdown: 'Nothing cleared the materiality floor today.',
    findings: [],
  },
  {
    id: 'report-held',
    as_of: '2025-12-29',
    status: 'held',
    report_mode: 'normal',
    narration_markdown: 'Held for review.',
    findings: [],
  },
  {
    id: 'report-latest',
    as_of: '2025-12-31',
    status: 'published',
    report_mode: 'normal',
    narration_markdown: 'Two custody providers updated their attestation pages.',
    findings: [],
  },
];


/**
 * A pending edition newer than the published one, so the adapter's status
 * filter is what keeps it off the page. Headlines are stored out of display
 * order, one is withdrawn, and one belongs to another edition.
 */
const EDITION_ROWS: Record<string, unknown>[] = [
  { id: 'edition-pending', edition_date: '2025-12-31', status: 'pending', window_end: '2025-12-30T19:20:00Z' },
  { id: 'edition-published', edition_date: '2025-12-30', status: 'published', window_end: '2025-12-29T19:20:00Z' },
];

const HEADLINE_ROWS: Record<string, unknown>[] = [
  { id: 'h-macro-old', edition_id: 'edition-published', title: 'Older macro', source_name: 'FT Markets', source_url: 'https://ft.com/a', category: 'macro', published_at: '2025-12-28T22:00:00Z', paywalled: true, withdrawn_at: null },
  { id: 'h-corporate', edition_id: 'edition-published', title: 'Corporate story', source_name: 'The Block', source_url: 'https://theblock.co/b', category: 'corporate', published_at: '2025-12-29T01:00:00Z', withdrawn_at: null },
  { id: 'h-macro-new', edition_id: 'edition-published', title: 'Newer macro', source_name: 'Bloomberg Markets', source_url: 'https://bloomberg.com/c', category: 'macro', published_at: '2025-12-29T10:00:00Z', withdrawn_at: null },
  { id: 'h-withdrawn', edition_id: 'edition-published', title: 'Withdrawn story', source_name: 'Coindesk', source_url: 'https://coindesk.com/d', category: 'regulatory', published_at: '2025-12-29T11:00:00Z', withdrawn_at: '2025-12-29T21:00:00Z' },
  { id: 'h-pending', edition_id: 'edition-pending', title: 'Not yet reviewed', source_name: 'Coindesk', source_url: 'https://coindesk.com/e', category: 'regulatory', published_at: '2025-12-30T11:00:00Z', withdrawn_at: null },
];

const QUOTE_ROWS: Record<string, unknown>[] = [
  { id: 'q-1', edition_id: 'edition-published', headline_id: 'h-corporate', quote_text: 'Our board asked who holds the keys first.', speaker_name: 'Jane Citizen', speaker_role: 'CFO, Example Holdings', withdrawn_at: null },
];

/**
 * `clientType` shapes what the templates table returns, because the canned-
 * response fake cannot honour the adapter's own `.in('client_type', …)`.
 *
 * So the fake answers the way Postgres would, and a separate case below
 * asserts the adapter actually issues that filter. Two partial checks where a
 * real RLS session would give one whole one — the same limitation assertion 5
 * carries, recorded in docs/features/client-app/build-progress.md rather than
 * papered over.
 */
function seed(
  client: FakeSupabaseClient,
  acknowledged: boolean,
  clientType: 'corporate' | 'smsf' = 'corporate',
): void {
  client.__setResponse('compliance_documents', { data: SERVICE_STATEMENT, error: null });
  client.__setResponse('client_disclosures', {
    data: acknowledged ? { id: 'ack-1' } : null,
    error: null,
  });

  client.__setResponse('onchain_indicators', { data: ONCHAIN_ROWS, error: null });
  client.__setResponse('economic_indicators', { data: MACRO_ROWS, error: null });
  client.__setResponse('v_client_onchain_latest', { data: ONCHAIN_LATEST_ROWS, error: null });
  client.__setResponse('v_btc_trend', { data: TREND_ROWS, error: null });
  client.__setResponse('v_client_indicator_latest', { data: MACRO_LATEST_ROWS, error: null });
  client.__setDataset('market_reports', REPORT_ROWS);
  client.__setDataset('brief_headline_editions', EDITION_ROWS);
  client.__setDataset('brief_headlines', HEADLINE_ROWS);
  client.__setDataset('brief_quotes', QUOTE_ROWS);
  client.__setResponse('ecosystem_changes', {
    // The adapter's own `.eq('client_relevant', true)` is not honoured by the
    // canned-response fake, so the unpromoted row is handed back here
    // deliberately — that is what makes assertion 5 test the adapter's filter
    // rather than the fake's.
    data: SIGNAL_ROWS.filter((row) => row.client_relevant && row.client_promoted_by),
    error: null,
  });
  client.__setResponse('research_companies', { data: [], error: null });
  client.__setResponse('field_source_minimums', {
    data: IMPLEMENTATION_KEYS.map((field_key) => ({
      field_key,
      client_fact_class: 'implementation',
    })),
    error: null,
  });
  client.__setResponse('client_library_sections', { data: [], error: null });
  client.__setResponse('client_library_entries', { data: [], error: null });
  client.__setDataset('client_glossary_entries', GLOSSARY_ROWS);
  client.__setDataset('client_glossary_links', GLOSSARY_LINK_ROWS);
  client.__setDataset('client_law_entries', LAW_ROWS);
  client.__setDataset('client_law_sources', LAW_SOURCE_ROWS);
  client.__setDataset('client_reports', CLIENT_REPORT_ROWS);
  client.__setResponse('prepare_templates', {
    data: TEMPLATE_ROWS.filter(
      (row) => row.client_type === 'both' || row.client_type === clientType,
    ),
    error: null,
  });
  client.__setResponse('client_users', { data: { id: principal.userId, account_id: 'account-1' }, error: null });
  client.__setResponse('client_accounts', { data: null, error: null });
  client.__setResponse('company_profile', { data: null, error: null });
}

function context(acknowledged: boolean, clientType: 'corporate' | 'smsf' = 'corporate') {
  const client = createFakeSupabase();
  seed(client, acknowledged, clientType);
  return {
    client,
    ctx: createClientRepositories(client as unknown as ClientSupabaseClient, principal),
  };
}

describeClientContract({
  name: 'supabase',
  createContext: (clientType) => context(true, clientType).ctx,
  createUndisclosedContext: () => context(false).ctx,
  scenario: {
    clearedFactKey: 'btc_spot_aud',
    // In the registry but with no series behind it in this dataset, so it comes
    // back as a stated absence rather than silently vanishing.
    unclearedFactKey: 'btc_spot_usd',
    unpromotedSignalIds: ['sig-unpromoted'],
  },
});

describe('the client adapter beyond the conformance suite', () => {
  const ctx = testReadContext();

  it('filters signals on both promotion columns, not just client_relevant', async () => {
    const { client, ctx: repos } = context(true);
    await repos.signals.list(ctx);

    const builder = client.__buildersFor('ecosystem_changes').at(0)!;
    expect(builder.eq).toHaveBeenCalledWith('client_relevant', true);
    expect(builder.not).toHaveBeenCalledWith('client_promoted_by', 'is', null);
  });

  it('never selects the internal curator note', async () => {
    const { client, ctx: repos } = context(true);
    await repos.signals.list(ctx);

    const builder = client.__buildersFor('ecosystem_changes').at(0)!;
    const selected = builder.select.mock.calls.at(0)?.at(0) as string;

    // curator_note is written for a director and is allowed to editorialise.
    // It only has to escape once, so it is not in the projection at all.
    expect(selected).toContain('client_note');
    expect(selected).not.toContain('curator_note');
  });

  it('serves the client note and not a derived one', async () => {
    const { ctx: repos } = context(true);
    const [signal] = await repos.signals.list(ctx);

    expect(signal!.clientNote).toBe('The registration was renewed on the date shown.');
  });

  it('formats a fact value as a string with the indicator\'s own decimals', async () => {
    const { ctx: repos } = context(true);
    const { facts } = await repos.prepare.resolveFacts(ctx, ['btc_spot_aud']);

    expect(facts).toHaveLength(1);
    expect(facts[0]!.value).toBe('168,343');
    expect(facts[0]!.asAt).toBe('2026-09-10');
    expect(facts[0]!.basis).toBe('observed');
    expect(facts[0]!.complianceClass).toBe('valuation_adjacent');
  });

  it('appends the unit to a percentage rather than leaving it to the caller', async () => {
    const { ctx: repos } = context(true);
    const { facts } = await repos.prepare.resolveFacts(ctx, ['au_cash_rate']);

    expect(facts[0]!.value).toBe('3.85%');
  });

  it('distinguishes an unknown key from a known key with no data', async () => {
    const { ctx: repos } = context(true);
    const { absent } = await repos.prepare.resolveFacts(ctx, [
      'not_in_the_registry',
      'btc_spot_usd',
    ]);

    const byKey = new Map(absent.map((fact) => [fact.key, fact.reason]));
    expect(byKey.get('not_in_the_registry')).toBe('not_cleared');
    expect(byKey.get('btc_spot_usd')).toBe('source_unavailable');
  });

  async function signalFrom(row: Record<string, unknown>) {
    const client = createFakeSupabase();
    seed(client, true);
    client.__setResponse('ecosystem_changes', { data: [{ ...SIGNAL_ROWS[0], ...row }], error: null });
    const repos = createClientRepositories(client as unknown as ClientSupabaseClient, principal);
    const [signal] = await repos.signals.list(ctx);
    return signal!;
  }

  it('shows a release as old version to new version, not its internal title', async () => {
    const signal = await signalFrom({
      change_type: 'release',
      title: 'sparrow 2.5.7',
      payload: { old_version: '2.5.6', new_version: '2.5.7', prerelease: false },
    });

    expect(signal.previousState).toBe('2.5.6');
    expect(signal.currentState).toBe('2.5.7');
    expect(signal.release).toEqual({ prerelease: false, notes: null });
  });

  it('carries the release-note facts and the pre-release flag', async () => {
    const signal = await signalFrom({
      change_type: 'release',
      payload: {
        old_version: 'v6.3.3',
        new_version: 'v6.3.4-rc1',
        prerelease: true,
        notes: { mentions_security: true, mentions_breaking_change: false, advisory_ids: ['CVE-2026-31337'] },
      },
    });

    expect(signal.release).toEqual({
      prerelease: true,
      notes: { mentionsSecurity: true, mentionsBreakingChange: false, advisoryIds: ['CVE-2026-31337'] },
    });
  });

  it('treats a malformed notes field as saying nothing', async () => {
    const signal = await signalFrom({
      change_type: 'release',
      payload: {
        new_version: '1.0',
        notes: { mentions_security: 'yes', advisory_ids: ['CVE-2026-1', 'see <a href>', 42] },
      },
    });

    expect(signal.release!.notes).toEqual({
      mentionsSecurity: false,
      mentionsBreakingChange: false,
      advisoryIds: [],
    });
  });

  it('names an advisory by its CVE and carries the fields it publishes', async () => {
    const signal = await signalFrom({
      change_type: 'advisory',
      title: 'firmware advisory GHSA-cfgh-23f4-mpqr',
      payload: {
        ghsa_id: 'GHSA-cfgh-23f4-mpqr',
        cve_id: 'CVE-2026-31337',
        severity: 'high',
        affected_range: '< 5.6.0',
        patched_versions: '5.6.0',
      },
    });

    expect(signal.currentState).toBe('CVE-2026-31337');
    expect(signal.advisory).toEqual({ severity: 'high', affectedRange: '< 5.6.0', patchedVersions: '5.6.0' });
    expect(signal.release).toBeNull();
  });

  it('falls back to the GHSA id for an advisory with no CVE', async () => {
    const signal = await signalFrom({
      change_type: 'advisory',
      payload: { ghsa_id: 'GHSA-wxvr-2345-6789', cve_id: null, severity: 'low' },
    });

    expect(signal.currentState).toBe('GHSA-wxvr-2345-6789');
    expect(signal.advisory).toEqual({ severity: 'low', affectedRange: null, patchedVersions: null });
  });

  it('shows a licence change as old licence to new', async () => {
    const signal = await signalFrom({
      change_type: 'policy_change',
      payload: { content_kind: 'licence', previous_state: 'MIT', current_state: 'GPL-3.0' },
    });

    expect([signal.previousState, signal.currentState]).toEqual(['MIT', 'GPL-3.0']);
    expect(signal.advisory).toBeNull();
  });

  it('gives every other change type no release facts', async () => {
    expect((await signalFrom({ change_type: 'regulatory_change' })).release).toBeNull();
  });

  it('treats an unrecognised compliance class as the most gated one', async () => {
    const client = createFakeSupabase();
    seed(client, true);
    client.__setResponse('ecosystem_changes', {
      data: [{ ...SIGNAL_ROWS[0], compliance_class: 'something_new' }],
      error: null,
    });
    const repos = createClientRepositories(client as unknown as ClientSupabaseClient, principal);

    const [signal] = await repos.signals.list(ctx);

    // Showing a row that should have been gated is the worse failure of the
    // two, so an unknown class falls to solvency_adjacent rather than neutral.
    expect(signal!.complianceClass).toBe('solvency_adjacent');
  });

  it('keeps a held report out of the archive and out of byDate', async () => {
    // The fixture adapter has no held briefs, so the contract cannot ask this;
    // RLS also enforces it, but the adapter must not lean on that alone.
    const client = createFakeSupabase();
    seed(client, true);
    const repos = createClientRepositories(client as unknown as ClientSupabaseClient, principal);

    const archive = await repos.brief.archive(ctx);
    expect(archive.items.map((brief) => brief.id)).not.toContain('report-held');
    expect(archive.total).toBe(2);
    expect(await repos.brief.byDate(ctx, '2025-12-29')).toBeNull();
  });

  it('answers a malformed or future date without querying', async () => {
    const client = createFakeSupabase();
    seed(client, true);
    const repos = createClientRepositories(client as unknown as ClientSupabaseClient, principal);

    expect(await repos.brief.byDate(ctx, 'not-a-date')).toBeNull();
    expect(await repos.brief.byDate(ctx, '2099-01-01')).toBeNull();
    expect(client.__buildersFor('market_reports')).toHaveLength(0);
  });

  it('reads a quiet day from report_mode rather than from an empty findings array', async () => {
    const client = createFakeSupabase();
    seed(client, true);
    client.__setDataset('market_reports', [{
      id: 'r-1',
      as_of: '2025-12-31',
      status: 'published',
      report_mode: 'quiet',
      narration_markdown: 'Nothing cleared the materiality floor today.',
      findings: [],
    }]);
    const repos = createClientRepositories(client as unknown as ClientSupabaseClient, principal);

    const brief = await repos.brief.latest(ctx);

    expect(brief).not.toBeNull();
    expect(brief!.isQuietDay).toBe(true);
    expect(brief!.narration).toContain('Nothing cleared');
  });

  it('does not call a populated brief quiet just because it has no findings', async () => {
    const client = createFakeSupabase();
    seed(client, true);
    client.__setDataset('market_reports', [{
      id: 'r-2',
      as_of: '2025-12-31',
      status: 'published',
      report_mode: 'normal',
      narration_markdown: 'Narration.',
      findings: [],
    }]);
    const repos = createClientRepositories(client as unknown as ClientSupabaseClient, principal);

    expect((await repos.brief.latest(ctx))!.isQuietDay).toBe(false);
  });

  it('recognises an absence signal from its change type', async () => {
    const client = createFakeSupabase();
    seed(client, true);
    client.__setResponse('ecosystem_changes', {
      data: [{ ...SIGNAL_ROWS[0], change_type: 'stale_attestation' }],
      error: null,
    });
    const repos = createClientRepositories(client as unknown as ClientSupabaseClient, principal);

    expect((await repos.signals.list(ctx))[0]!.isAbsenceSignal).toBe(true);
  });

  it('filters templates on the session\'s client type, not in the component', async () => {
    const { client, ctx: repos } = context(true);
    await repos.prepare.templates(ctx, 'corporate');

    const builder = client.__buildersFor('prepare_templates').at(0)!;
    expect(builder.eq).toHaveBeenCalledWith('status', 'active');
    expect(builder.in).toHaveBeenCalledWith('client_type', ['both', 'corporate']);
  });

  it('serves an smsf session the smsf template and not the corporate one', async () => {
    const { ctx: repos } = context(true, 'smsf');
    const templates = await repos.prepare.templates(ctx, 'smsf');

    expect(templates.map((template) => template.slug)).toEqual(['trustee-minute']);
  });

  it('parses the stored template body into sections', async () => {
    const { ctx: repos } = context(true);
    const [template] = await repos.prepare.templates(ctx, 'corporate');

    expect(template!.sections).toHaveLength(1);
    expect(template!.sections[0]!.prompt).toBe('What decision is sought?');
  });

  it('lets the row win over the body when they disagree on client type', async () => {
    // prepare_templates_client_read filters on the column, so a body claiming
    // 'both' while the column says 'smsf' must not widen who receives it.
    const client = createFakeSupabase();
    seed(client, true);
    client.__setResponse('prepare_templates', {
      data: [{ ...TEMPLATE_ROWS[0], body: '---\nclient_type: both\n---\n' }],
      error: null,
    });
    const repos = createClientRepositories(client as unknown as ClientSupabaseClient, principal);

    const [template] = await repos.prepare.templates(ctx, 'corporate');
    expect(template!.clientType).toBe('corporate');
  });

  it('keeps outcome facts out of a register entry', async () => {
    // "How did they do it" is precedent; "how did it go for them" is
    // performance. Performance figures about named listed securities, served to
    // a paying subscriber, is the one shape this product must not take — so the
    // filter is asserted rather than assumed.
    const client = createFakeSupabase();
    seed(client, true);
    client.__setResponse('research_companies', {
      data: [
        {
          slug: 'an-entity',
          legal_name: 'An Entity Ltd',
          jurisdiction: 'Australia',
          tier: 'tier-1',
          company_listings: [],
          treasury_events: [],
          research_company_facts: [
            {
              field_key: 'custody',
              label: 'Custody',
              value: 'Third-party qualified custodian',
              as_of: '2026-06-30',
              is_superseded: false,
            },
            {
              field_key: 'operating_metric',
              label: 'Funding runway',
              value: '14 months',
              as_of: '2026-06-30',
              is_superseded: false,
            },
          ],
        },
      ],
      error: null,
    });
    const repos = createClientRepositories(client as unknown as ClientSupabaseClient, principal);

    const [entry] = await repos.register.list(ctx);
    const labels = entry!.position.map((fact) => fact.label);

    expect(labels).toContain('Custody');
    expect(labels).not.toContain('Funding runway');
  });

  it('serves the summary written when the entry was cleared', async () => {
    const client = createFakeSupabase();
    seed(client, true);
    client.__setResponse('research_companies', {
      data: [
        {
          slug: 'an-entity',
          legal_name: 'An Entity Ltd',
          jurisdiction: 'Australia',
          tier: 'tier-1',
          client_summary: '  Holds bitcoin directly, with a third-party custodian.  ',
          company_listings: [],
          treasury_events: [],
          research_company_facts: [],
        },
      ],
      error: null,
    });
    const repos = createClientRepositories(client as unknown as ClientSupabaseClient, principal);

    const [entry] = await repos.register.list(ctx);

    expect(entry!.summary).toBe('Holds bitcoin directly, with a third-party custodian.');
    const builder = client.__buildersFor('research_companies').at(0)!;
    expect(builder.select.mock.calls[0]![0]).toContain('client_summary');
    // Selected by name, never the internal notes it must not be composed from.
    expect(builder.select.mock.calls[0]![0]).not.toContain('curator_notes');
  });

  it('drops a fact whose key nobody has classified yet', async () => {
    // Silent exclusion is the safe direction. A key coined by the research
    // pipeline reaches subscribers when someone classifies it, not before.
    const client = createFakeSupabase();
    seed(client, true);
    client.__setResponse('research_companies', {
      data: [
        {
          slug: 'an-entity',
          legal_name: 'An Entity Ltd',
          jurisdiction: 'Australia',
          tier: 'tier-1',
          company_listings: [],
          treasury_events: [],
          research_company_facts: [
            {
              field_key: 'unrealised_gain',
              label: 'Unrealised gain',
              value: '$4.1m',
              as_of: '2026-06-30',
              is_superseded: false,
            },
          ],
        },
      ],
      error: null,
    });
    const repos = createClientRepositories(client as unknown as ClientSupabaseClient, principal);

    expect((await repos.register.list(ctx))[0]!.position).toEqual([]);
  });

  it('asks the lookup for implementation keys only', async () => {
    const { client, ctx: repos } = context(true);
    await repos.register.list(ctx);

    const builder = client.__buildersFor('field_source_minimums').at(0)!;
    expect(builder.eq).toHaveBeenCalledWith('client_fact_class', 'implementation');
  });

  it('serves the published edition, skipping a newer pending one and withdrawn rows', async () => {
    const { ctx: repos } = context(true);
    const result = await repos.brief.headlines(ctx);

    expect(result.state).toBe('populated');
    if (result.state !== 'populated') return;
    expect(result.editionDate).toBe('2025-12-30');
    expect(result.asAt).toBe('2025-12-29T19:20:00Z');
    expect(result.headlines.map((h) => h.id)).toEqual(['h-corporate', 'h-macro-new', 'h-macro-old']);
    // The paywall flag comes through; a row without it reads as open.
    expect(result.headlines.map((h) => h.paywalled)).toEqual([false, false, true]);
    expect(result.quote).toEqual({
      id: 'q-1',
      text: 'Our board asked who holds the keys first.',
      speakerName: 'Jane Citizen',
      speakerRole: 'CFO, Example Holdings',
      headlineId: 'h-corporate',
    });
  });

  it('serves no quote on a day without one, or once its headline is withdrawn', async () => {
    const none = createFakeSupabase();
    seed(none, true);
    none.__setDataset('brief_quotes', []);
    const quiet = await createClientRepositories(none as unknown as ClientSupabaseClient, principal).brief.headlines(ctx);
    expect(quiet.state === 'populated' && quiet.quote).toBeNull();

    const orphan = createFakeSupabase();
    seed(orphan, true);
    orphan.__setDataset('brief_quotes', [{ ...QUOTE_ROWS[0]!, headline_id: 'h-withdrawn' }]);
    const result = await createClientRepositories(orphan as unknown as ClientSupabaseClient, principal).brief.headlines(ctx);
    expect(result.state === 'populated' && result.quote).toBeNull();
  });

  it('adds the glossary slugs each story summary uses, read by edition, without the summary', async () => {
    const client = createFakeSupabase();
    seed(client, true);
    client.rpc.mockResolvedValueOnce({
      data: [
        { headline_id: 'h-macro-new', slug: 'rba-cash-rate' },
        { headline_id: 'h-macro-new', slug: 'consumer-price-index' },
        { headline_id: 'h-withdrawn', slug: 'mayer-multiple' },
      ],
      error: null,
    });
    const result = await createClientRepositories(client as unknown as ClientSupabaseClient, principal).brief.headlines(ctx);

    expect(client.rpc).toHaveBeenCalledWith('brief_headline_glossary_slugs', { p_edition_id: 'edition-published' });
    expect(result.state).toBe('populated');
    if (result.state !== 'populated') return;
    const byId = Object.fromEntries(result.headlines.map((h) => [h.id, h.glossarySlugs]));
    expect(byId['h-macro-new']).toEqual(['consumer-price-index', 'rba-cash-rate']);
    expect(byId['h-corporate']).toBeUndefined();
    expect(result.headlines.some((h) => h.id === 'h-withdrawn')).toBe(false);
  });

  it('serves the headlines without slugs when the slug read fails', async () => {
    const client = createFakeSupabase();
    seed(client, true);
    client.rpc.mockResolvedValueOnce({ data: null, error: { message: 'denied' } });
    const result = await createClientRepositories(client as unknown as ClientSupabaseClient, principal).brief.headlines(ctx);

    expect(result.state).toBe('populated');
    if (result.state !== 'populated') return;
    expect(result.headlines.every((h) => h.glossarySlugs === undefined)).toBe(true);
  });

  it('reads an empty edition as the empty state, not as not yet', async () => {
    const client = createFakeSupabase();
    seed(client, true);
    client.__setDataset('brief_headline_editions', [
      { id: 'edition-empty', edition_date: '2025-12-30', status: 'empty', window_end: '2025-12-29T19:20:00Z' },
    ]);
    const repos = createClientRepositories(client as unknown as ClientSupabaseClient, principal);

    expect(await repos.brief.headlines(ctx)).toEqual({
      state: 'empty',
      editionDate: '2025-12-30',
      asAt: '2025-12-29T19:20:00Z',
    });
  });

  it('reads an edition whose headlines were all withdrawn as empty', async () => {
    const client = createFakeSupabase();
    seed(client, true);
    client.__setDataset('brief_headlines', [HEADLINE_ROWS[3]!]);
    const repos = createClientRepositories(client as unknown as ClientSupabaseClient, principal);

    expect((await repos.brief.headlines(ctx)).state).toBe('empty');
  });

  it('says not yet when no edition is within the stale window', async () => {
    const client = createFakeSupabase();
    seed(client, true);
    client.__setDataset('brief_headline_editions', []);
    const repos = createClientRepositories(client as unknown as ClientSupabaseClient, principal);

    expect(await repos.brief.headlines(ctx)).toEqual({ state: 'not_yet' });
  });

  it('bounds the edition read by asOf and the stale window', async () => {
    const { client, ctx: repos } = context(true);
    await repos.brief.headlines(ctx);

    const builder = client.__buildersFor('brief_headline_editions').at(0)!;
    expect(builder.lte).toHaveBeenCalledWith('window_end', ctx.asOf.toISOString());
    expect(builder.gte).toHaveBeenCalledWith('window_end', '2025-12-29T00:00:00.000Z');
  });

  it('asks the disclosure question once per bundle however many surfaces read', async () => {
    const { client, ctx: repos } = context(true);

    await Promise.all([
      repos.signals.list(ctx),
      repos.brief.latest(ctx),
      repos.indicators.available(ctx),
    ]);

    // One request, not three. A dashboard touching a dozen surfaces should not
    // ask a dozen times.
    expect(client.__buildersFor('compliance_documents')).toHaveLength(1);
  });

  it('asks no disclosure question when the caller already read the answer', async () => {
    const client = createFakeSupabase();
    seed(client, false);
    const repos = createClientRepositories(client as unknown as ClientSupabaseClient, principal, {
      disclosureCurrent: true,
    });

    await repos.signals.list(ctx);

    expect(client.__buildersFor('compliance_documents')).toHaveLength(0);
    expect(client.__buildersFor('client_disclosures')).toHaveLength(0);
  });

  it('still refuses a read when the answer passed in is no', async () => {
    const client = createFakeSupabase();
    seed(client, true);
    const repos = createClientRepositories(client as unknown as ClientSupabaseClient, principal, {
      disclosureCurrent: false,
    });

    await expect(repos.signals.list(ctx)).rejects.toBeInstanceOf(DisclosureRequiredError);
  });
});

describe('client glossary (supabase adapter)', () => {
  it('serves an entry with its approved links and published related terms only', async () => {
    const client = createFakeSupabase();
    seed(client, true);
    const repos = createClientRepositories(client as unknown as ClientSupabaseClient, principal);

    const entry = await repos.glossary.entry(testReadContext(), 'mayer-multiple');

    expect(entry?.links.map((link) => link.title)).toEqual(['Approved']);
    expect(entry?.related).toEqual([{ slug: '200-day-moving-average', term: '200-day moving average' }]);
    expect(entry?.metricKeys).toEqual(['mayer_multiple']);
  });

  it('lists no draft term', async () => {
    const client = createFakeSupabase();
    seed(client, true);
    const repos = createClientRepositories(client as unknown as ClientSupabaseClient, principal);

    const terms = await repos.glossary.terms(testReadContext());

    expect(terms.map((term) => term.slug)).toEqual(['200-day-moving-average', 'mayer-multiple']);
  });
});

describe('client law and rulings (supabase adapter)', () => {
  it('lists published entries for the edition, legislation first, then cases newest first', async () => {
    const client = createFakeSupabase();
    seed(client, true);
    const repos = createClientRepositories(client as unknown as ClientSupabaseClient, principal);

    const corporate = await repos.law.entries(testReadContext(), 'corporate');
    expect(corporate.map((item) => item.slug)).toEqual(['platforms', 'high-court-case', 'full-court-case']);

    const smsf = await repos.law.entries(testReadContext(), 'smsf');
    expect(smsf.map((item) => item.slug)).toEqual(['sole-purpose-test', 'high-court-case', 'full-court-case']);
  });

  it('serves an entry with its primary source first, its history in date order and published relations only', async () => {
    const client = createFakeSupabase();
    seed(client, true);
    const repos = createClientRepositories(client as unknown as ClientSupabaseClient, principal);

    const entry = await repos.law.entry(testReadContext(), 'high-court-case');

    expect(entry?.sources.map((source) => source.title)).toEqual(['Judgment', 'Release']);
    expect(entry?.history).toEqual([
      { on: '2025-04-22', note: 'Earlier' },
      { on: '2026-06-17', note: 'Allowed' },
    ]);
    expect(entry?.related).toEqual([{ slug: 'full-court-case', title: 'Full Court case', kind: 'case' }]);
    expect(entry?.appliesTo).toBe('both');
  });

  it('serves no draft', async () => {
    const client = createFakeSupabase();
    seed(client, true);
    const repos = createClientRepositories(client as unknown as ClientSupabaseClient, principal);

    await expect(repos.law.entry(testReadContext(), 'draft-entry')).resolves.toBeNull();
  });
});

describe('client reports (supabase adapter)', () => {
  it('lists published reports up to the as-at date, newest first', async () => {
    const client = createFakeSupabase();
    seed(client, true);
    const repos = createClientRepositories(client as unknown as ClientSupabaseClient, principal);

    const reports = await repos.reports.list(testReadContext());

    expect(reports.map((report) => report.slug)).toEqual([
      'rba-statement-on-monetary-policy-november-2025',
      'feds-note-productivity',
      'bis-quarterly-review-december-2025',
    ]);
    expect(reports[0]).toMatchObject({ format: 'pdf', pageCount: 64, kind: 'Statement' });
  });

  it('serves no draft and nothing published after the as-at date', async () => {
    const client = createFakeSupabase();
    seed(client, true);
    const repos = createClientRepositories(client as unknown as ClientSupabaseClient, principal);

    await expect(repos.reports.bySlug(testReadContext(), 'draft-report')).resolves.toBeNull();
    await expect(repos.reports.bySlug(testReadContext(), 'after-as-at')).resolves.toBeNull();
  });

  it('signs a link to each cover with the subscriber\'s session, and only for rows that have one', async () => {
    const client = createFakeSupabase();
    seed(client, true);
    const createSignedUrls = vi.fn(async (paths: string[], seconds: number) => ({
      data: paths.map((path) => ({ path, signedUrl: `https://signed.invalid/${path}?s=${seconds}`, error: null })),
      error: null,
    }));
    const from = vi.fn(() => ({ createSignedUrls }));
    Object.assign(client, { storage: { from } });
    const repos = createClientRepositories(client as unknown as ClientSupabaseClient, principal);

    const reports = await repos.reports.list(testReadContext());

    expect(from).toHaveBeenCalledWith('report-covers');
    expect(createSignedUrls).toHaveBeenCalledWith(['0b6f1d2e-4c1a-4f6e-9d3b-2a7c5e8f9a10.webp'], 3600);
    expect(reports.map((report) => report.coverUrl)).toEqual([
      'https://signed.invalid/0b6f1d2e-4c1a-4f6e-9d3b-2a7c5e8f9a10.webp?s=3600',
      null,
      null,
    ]);
    expect(reports.map((report) => report.coverKind)).toEqual(['page', null, null]);
  });

  it('still returns the reports when a cover cannot be signed', async () => {
    const client = createFakeSupabase();
    seed(client, true);
    Object.assign(client, {
      storage: { from: () => ({ createSignedUrls: async () => Promise.reject(new Error('down')) }) },
    });
    const repos = createClientRepositories(client as unknown as ClientSupabaseClient, principal);

    const report = await repos.reports.bySlug(testReadContext(), 'rba-statement-on-monetary-policy-november-2025');

    expect(report).toMatchObject({ format: 'pdf', coverUrl: null, coverKind: null });
  });
});
