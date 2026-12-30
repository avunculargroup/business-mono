import type {
  Brief,
  BriefHeadline,
  BriefQuote,
  ClientRegisterEntry,
  ClientReport,
  ClientSubscription,
  ComplianceDocument,
  CompanyIdentity,
  CompanyProfile,
  GlossaryEntry,
  LawEntry,
  IndicatorReading,
  IndicatorSeries,
  LibrarySection,
  Signal,
} from '@platform/data';
import { at, onDate } from './anchor';

/**
 * Fixture data for the client domains — Minute's read models, not the internal
 * platform's.
 *
 * These exist so the client contract suite runs against two adapters rather
 * than one. The Supabase side runs against a canned-response fake that cannot
 * honour a `.eq()`, so two of the eight assertions had to be split into "the
 * fake pre-filters the rows" plus "a separate case checks the adapter issues
 * the filter". Here the data is real and the filtering is real TypeScript, so
 * each of those assertions is one whole check again.
 *
 * Everything date-bearing goes through the anchor helpers, for the reason
 * `anchor.ts` gives: an absolute date looks sharp for a month and wrong after.
 *
 * **The awkward rows are the point.** An unpromoted signal, a fact key that is
 * not cleared for client distribution, one template of each client type — none
 * of those would be here if the goal were a dataset that renders nicely. They
 * are here because they are what the assertions are about.
 */

/** Fact keys this adapter can serve. Mirrors the live adapter's registry shape. */
export const CLEARED_FACT_KEYS = ['btc_spot_aud', 'au_cash_rate'] as const;

/**
 * A key that exists but is not cleared for client distribution.
 *
 * Requested, it must come back in `absent` rather than being dropped — absence
 * is a fact, and a pack renders "not available as at this date" rather than
 * closing the gap silently.
 */
export const UNCLEARED_FACT_KEY = 'btc_unrealised_gain';

/** The signal that must never reach a subscriber. Assertion 5 names it. */
export const UNPROMOTED_SIGNAL_ID = 'sig-not-promoted';

export const SERVICE_STATEMENT_VERSION = '0.1';

export function complianceDocuments(anchor: Date): ComplianceDocument[] {
  return [
    {
      id: 'doc-service-statement',
      docType: 'service_statement',
      title: 'Service Statement',
      version: SERVICE_STATEMENT_VERSION,
      body: 'Minute is an information service. It does not provide financial advice of any kind.',
      effectiveFrom: onDate(anchor, -60),
    },
    {
      id: 'doc-information-notice',
      docType: 'information_notice',
      title: 'Information-only notice',
      version: '1.0',
      body: 'The information in Minute is factual. It does not take your circumstances into account.',
      effectiveFrom: onDate(anchor, -60),
    },
  ];
}

export function companyIdentity(): CompanyIdentity {
  // Correct in shape, deliberately failing check digits — the same rule the
  // corporate-holdings fixtures follow, so a screenshot can never be mistaken
  // for a real registration.
  return {
    legalName: 'Bitcoin Treasury Solutions Pty Ltd',
    tradingName: 'Bitcoin Treasury Solutions',
    abn: '11 222 333 444',
    acn: '222 333 444',
  };
}

export function companyProfile(): CompanyProfile {
  return {
    ...Object.fromEntries(
      Object.entries(companyIdentity()).map(([key, value]) => [
        key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`),
        value,
      ]),
    ),
    registered_address: '1 Sample Street, Melbourne',
    registered_state: 'VIC',
    registered_postcode: '3000',
    public_phone: '+61 3 0000 0000',
    public_email: 'hello@example.invalid',
    public_website: 'https://example.invalid',
    complaints_contact: 'The Directors',
    complaints_email: 'complaints@example.invalid',
    complaints_phone: '+61 3 0000 0001',
    privacy_policy_url: 'https://example.invalid/privacy',
  };
}

export function briefs(anchor: Date): Brief[] {
  return [
    {
      id: 'brief-latest',
      publishedAt: at(anchor, -1),
      narration:
        'Two custody providers updated their attestation pages this week. Neither changed a control.',
      findings: [
        {
          id: 'finding-1',
          findingType: 'staleness',
          headline: 'An attestation did not arrive on its usual cadence',
          detail:
            'The provider has published within seven days of quarter end for eight quarters. This quarter it has not.',
          evidence: [
            { label: 'Periods without a print', value: '1 quarter' },
            { label: 'Usual cadence', value: 'Within 7 days of quarter end' },
          ],
          asAt: onDate(anchor, -1),
          provenance: [
            {
              sourceName: 'Provider attestation page',
              sourceUrl: 'https://example.invalid/attestations',
              asAt: onDate(anchor, -1),
              basis: 'observed',
            },
          ],
        },
        {
          // A finding computed from a series rather than watched on a page:
          // the numbers are the substance, and the source is a derivation
          // rather than something a provider stated.
          id: 'finding-2',
          findingType: 'streak',
          metricKey: 'realized_vol_30d',
          headline: 'Volatility (30d) has held between 46.9 and 51.8 for 10 consecutive days',
          detail: 'The persistence is the story, not the level.',
          evidence: [
            { label: 'Held for', value: '10 consecutive days' },
            { label: 'Usual range (90d)', value: '23.3% to 47.7%' },
            { label: 'Median (90d)', value: '34.4%' },
          ],
          asAt: onDate(anchor, -2),
          provenance: [
            {
              sourceName: 'Coin Metrics',
              sourceUrl: 'https://coinmetrics.io/community-network-data/',
              asAt: onDate(anchor, -2),
              basis: 'derived',
            },
          ],
        },
        {
          // The awkward row, and it is here for the same reason the unpromoted
          // signal is: a finding whose series this adapter cannot attribute
          // must render as a stated absence, not as a card that looks sourced.
          id: 'finding-3',
          findingType: 'threshold',
          headline: 'A monitored series crossed a level it had not crossed this year',
          detail: '',
          evidence: [{ label: 'Observed', value: '1.04' }],
          asAt: onDate(anchor, -1),
          provenance: [],
        },
      ],
      isQuietDay: false,
    },
    {
      // A published report that says nothing happened. Not an empty list, and
      // not a null — the third state the contract insists on.
      id: 'brief-quiet',
      publishedAt: at(anchor, -2),
      narration: 'Nothing cleared the materiality floor.',
      findings: [],
      isQuietDay: true,
    },
  ];
}

/**
 * Signals, promoted and not.
 *
 * `promoted` is not on the read model — a subscriber never learns that an
 * unpromoted signal exists — so it is carried here and stripped by the
 * repository. That is what lets assertion 5 test a filter rather than a fixture
 * that was authored pre-filtered.
 */
/**
 * The latest headlines edition: published within the last day, with its rows
 * stored out of display order on purpose. The editor's order is the order
 * they are listed here, and the adapter must not keep it.
 */
export function headlineEdition(anchor: Date): {
  editionDate: string;
  asAt: string;
  headlines: BriefHeadline[];
  quote: BriefQuote | null;
} {
  return {
    editionDate: onDate(anchor, -0.5),
    asAt: at(anchor, -0.5),
    quote: {
      id: 'quote-corporate',
      text: 'Our board asked who holds the keys before it asked anything else.',
      speakerName: 'Alex Example',
      speakerRole: 'Chief financial officer, Example Miner',
      headlineId: 'headline-corporate',
    },
    headlines: [
      {
        id: 'headline-macro-older',
        title: 'Private credit market doubles in three years',
        sourceName: 'Example Markets',
        sourceUrl: 'https://example.invalid/markets/private-credit',
        category: 'macro',
        publishedAt: at(anchor, -1.5),
        paywalled: true,
        // The story's summary, never shown, talks about volatility; the title
        // does not.
        glossarySlugs: ['realised-volatility'],
      },
      {
        id: 'headline-corporate',
        title: 'A listed miner adds bitcoin to its treasury policy',
        sourceName: 'Example Wire',
        sourceUrl: 'https://example.invalid/wire/treasury-policy',
        category: 'corporate',
        publishedAt: at(anchor, -1),
        paywalled: false,
      },
      {
        id: 'headline-macro-newer',
        title: 'Central bank holds the cash rate',
        sourceName: 'Example Markets',
        sourceUrl: 'https://example.invalid/markets/cash-rate',
        category: 'macro',
        publishedAt: at(anchor, -0.8),
        paywalled: false,
      },
      {
        id: 'headline-regulatory',
        title: 'Regulator publishes guidance on digital asset platforms',
        sourceName: 'Example Regulator',
        sourceUrl: 'https://example.invalid/regulator/guidance',
        category: 'regulatory',
        publishedAt: at(anchor, -1.2),
        paywalled: false,
      },
    ],
  };
}

export function signalRows(anchor: Date): Array<Signal & { promoted: boolean }> {
  return [
    {
      id: 'sig-promoted',
      entityName: 'A custody provider',
      entityId: 'entity-1',
      changeType: 'attestation_published',
      previousState: 'Published 2026-06-30',
      currentState: 'Published 2026-09-30',
      observedAt: at(anchor, -3),
      complianceClass: 'neutral',
      clientNote: 'The quarterly attestation is available.',
      provenance: {
        sourceName: 'Provider attestation page',
        sourceUrl: 'https://example.invalid/attestations',
        asAt: onDate(anchor, -3),
        basis: 'observed',
      },
      isAbsenceSignal: false,
      release: null,
      advisory: null,
      promoted: true,
    },
    {
      id: 'sig-absence',
      entityName: 'Another custody provider',
      entityId: 'entity-2',
      changeType: 'attestation_missing',
      previousState: 'Published within 7 days of quarter end',
      currentState: 'Not published, 21 days after quarter end',
      observedAt: at(anchor, -4),
      complianceClass: 'neutral',
      clientNote: 'The attestation has not appeared on its usual cadence.',
      provenance: {
        sourceName: 'Provider attestation page',
        sourceUrl: 'https://example.invalid/attestations-2',
        asAt: onDate(anchor, -4),
        basis: 'observed',
      },
      // Frequently the most useful item on the page.
      isAbsenceSignal: true,
      release: null,
      advisory: null,
      promoted: true,
    },
    {
      id: UNPROMOTED_SIGNAL_ID,
      entityName: 'A third provider',
      entityId: 'entity-3',
      changeType: 'pricing_changed',
      previousState: '0.5%',
      currentState: '0.4%',
      observedAt: at(anchor, -5),
      complianceClass: 'advice_adjacent',
      clientNote: null,
      provenance: {
        sourceName: 'Provider pricing page',
        asAt: onDate(anchor, -5),
        basis: 'observed',
      },
      isAbsenceSignal: false,
      release: null,
      advisory: null,
      promoted: false,
    },
  ];
}

export function indicatorSeries(anchor: Date): IndicatorSeries[] {
  return [
    {
      key: 'btc_spot_aud',
      label: 'Bitcoin spot price (AUD)',
      unit: 'AUD',
      sourceName: 'Coin Metrics',
      sourceUrl: 'https://example.invalid/coinmetrics',
      expectedCadenceDays: 1,
      lastObservedAt: onDate(anchor, -1),
      points: [
        { at: onDate(anchor, -2), value: '167120' },
        { at: onDate(anchor, -1), value: '168342' },
      ],
    },
    {
      key: 'au_cash_rate',
      label: 'RBA cash rate target',
      unit: '%',
      sourceName: 'Reserve Bank of Australia',
      expectedCadenceDays: 35,
      lastObservedAt: onDate(anchor, -20),
      points: [{ at: onDate(anchor, -20), value: '3.60' }],
    },
  ];
}

/**
 * The latest observation of each series in `indicatorSeries`, with its change.
 *
 * Authored rather than computed from the points above: the live change comes
 * from a view, and a fixture that did its own subtraction would be a second
 * implementation of the derivation with nothing checking the two agree. The
 * figures match the points by hand. The cash rate holds one observation, so it
 * carries no change, which is the case the page must render as an absence.
 */
export function indicatorLatest(anchor: Date): IndicatorReading[] {
  return indicatorSeries(anchor).map(({ points, ...series }) => {
    const last = points.at(-1)!;
    return {
      ...series,
      value: last.value,
      change:
        series.key === 'btc_spot_aud'
          ? { value: '+1,222', unit: 'AUD', since: onDate(anchor, -2), basis: 'derived' }
          : null,
    };
  });
}

export function registerEntries(anchor: Date): ClientRegisterEntry[] {
  return [
    {
      slug: 'sample-holdings-ltd',
      entityName: 'Sample Holdings Ltd',
      jurisdiction: 'AU',
      // Display only, and an entity may have none.
      tickers: ['SHL'],
      tier: 'listed',
      summary:
        'Holds bitcoin on its balance sheet under a board-approved treasury policy, ' +
        'with a third-party qualified custodian.',
      position: [
        // Implementation facts only. No current value, no unrealised gain, no
        // share price since announcement — see ClientRegisterEntry's doc
        // comment for why the register stops where it does.
        { label: 'Accounting treatment', value: 'AASB 138, cost less impairment', asAt: onDate(anchor, -40) },
        { label: 'Custody model', value: 'Third-party qualified custodian', asAt: onDate(anchor, -40) },
      ],
      ledger: [
        {
          eventDate: onDate(anchor, -120),
          description: 'Board approved a treasury policy amendment permitting the asset.',
          provenance: {
            sourceName: 'ASX announcement',
            sourceUrl: 'https://example.invalid/announcement',
            asAt: onDate(anchor, -120),
            basis: 'reported',
          },
        },
      ],
      statedAbsences: [
        {
          label: 'Custody provider name',
          reason: 'Not disclosed in any filing.',
        },
      ],
      provenance: [
        {
          sourceName: 'Annual report',
          sourceUrl: 'https://example.invalid/annual-report',
          asAt: onDate(anchor, -40),
          basis: 'reported',
        },
      ],
    },
  ];
}

/**
 * Reports, newest published first in the order the adapter sorts them. The
 * newest is less than a day old, so the Brief has one to mark as new; the
 * oldest is a PDF with a page count, so the page has both formats to show.
 */
export function reportEntries(anchor: Date): ClientReport[] {
  return [
    {
      slug: 'quarterly-review-of-markets',
      title: 'Quarterly review of markets',
      publisherName: 'Bank for International Settlements',
      kind: 'Quarterly review',
      publishedOn: onDate(anchor, -1),
      addedAt: at(anchor, -0.5),
      sourceUrl: 'https://example.invalid/quarterly-review',
      format: 'html',
      pageCount: null,
      summary: 'Real yields rose in major economies over the quarter, and borrowing costs rose with them.',
      keyPoints: [
        'Inflation picked up again in major advanced economies.',
        'Markets priced in tighter monetary policy.',
        'Share prices fell as volatility rose.',
      ],
      coverUrl: null,
      coverKind: null,
    },
    {
      slug: 'business-holdings-of-bitcoin',
      title: 'Business holdings of bitcoin',
      publisherName: 'River',
      kind: 'Research',
      publishedOn: null,
      addedAt: at(anchor, -6),
      sourceUrl: 'https://example.invalid/business-holdings',
      format: 'html',
      pageCount: null,
      summary: 'Businesses hold a growing share of all bitcoin, River estimates, though they bought more slowly this year.',
      keyPoints: ['Businesses were the largest buyers for a second year.'],
      coverUrl: null,
      coverKind: null,
    },
    {
      slug: 'statement-on-monetary-policy',
      title: 'Statement on Monetary Policy',
      publisherName: 'Reserve Bank of Australia',
      kind: 'Statement',
      publishedOn: onDate(anchor, -30),
      addedAt: at(anchor, -29),
      sourceUrl: 'https://example.invalid/statement-on-monetary-policy',
      format: 'pdf',
      pageCount: 64,
      summary: 'The Reserve Bank set out its outlook for inflation, growth and the cash rate.',
      keyPoints: [],
      coverUrl: null,
      coverKind: null,
    },
  ];
}

/**
 * Published glossary entries, out of A to Z order so the adapter's sort is
 * what a test sees. Each one links from something else in these fixtures: the
 * cash rate from an indicator and a headline, volatility from a finding, and
 * a treasury policy from a headline, so the Brief's chips have work to do.
 */
export function glossaryEntries(anchor: Date): GlossaryEntry[] {
  return [
    {
      slug: 'treasury-policy',
      term: 'Treasury policy',
      category: 'treasury',
      summary: 'The document a board approves that sets out how a company holds its reserves.',
      body: 'It names who may move funds, where they are held and how often the board reviews it.',
      aliases: ['treasury policy'],
      metricKeys: [],
      links: [],
      related: [],
      lastReviewedAt: at(anchor, -10),
    },
    {
      slug: 'rba-cash-rate',
      term: 'RBA cash rate',
      category: 'macro',
      summary: 'The interest rate the Reserve Bank of Australia targets for overnight loans between banks.',
      body: 'The Reserve Bank sets the target and announces each decision in a published statement.',
      aliases: ['cash rate', 'RBA cash rate'],
      metricKeys: ['au_cash_rate'],
      links: [
        {
          kind: 'article',
          title: 'What is Monetary Policy?',
          url: 'https://example.invalid/monetary-policy',
          sourceName: 'Reserve Bank of Australia',
          lengthNote: '5 min read',
          checkedAt: at(anchor, -10),
        },
        {
          kind: 'video',
          title: 'How the cash rate works',
          url: 'https://example.invalid/video',
          sourceName: 'A channel on YouTube',
          lengthNote: 'About 8 min',
          checkedAt: at(anchor, -10),
        },
      ],
      related: [{ slug: 'treasury-policy', term: 'Treasury policy' }],
      lastReviewedAt: at(anchor, -10),
    },
    {
      slug: 'realised-volatility',
      term: 'Realised volatility',
      category: 'indicators',
      summary: 'How far a price has moved day to day over a set window, as an annual percentage.',
      body: 'Minute works it out from daily closing prices over the last 30 days.',
      aliases: ['volatility'],
      metricKeys: ['realized_vol_30d'],
      links: [],
      related: [],
      lastReviewedAt: at(anchor, -10),
    },
  ];
}

/**
 * Published law and rulings entries, out of index order so the adapter's sort
 * is what a test sees. One is for trustees only, one has been overturned, one
 * is not yet in force, and the platforms entry links from a fixture headline,
 * so the Brief's chips and a pack's change check both have work to do.
 */
export function lawEntries(anchor: Date): LawEntry[] {
  const checked = at(anchor, -5);
  return [
    {
      slug: 'sample-appeal-court',
      kind: 'case',
      title: 'Sample Lender v Regulator (Full Court)',
      citation: '[2025] FCAFC 1',
      authority: 'Full Court of the Federal Court',
      datedOn: '2025-04-22',
      summary: 'Found a yield product was not a financial product.',
      standing: 'overturned',
      standingNote: 'Overturned by the High Court on 17 June 2026.',
      standingCheckedAt: checked,
      aliases: [],
      body: 'The Full Court allowed the lender\'s appeal.',
      stillOpen: '',
      compilation: null,
      inForceFrom: null,
      history: [{ on: '2025-04-22', note: 'Full Court allowed the appeal' }],
      sources: [
        {
          title: 'Sample Lender v Regulator [2025] FCAFC 1',
          url: 'https://example.invalid/fcafc',
          sourceName: 'Federal Court of Australia',
          isPrimary: true,
        },
      ],
      related: [{ slug: 'sample-high-court', title: 'Regulator v Sample Lender', kind: 'case' }],
      appliesTo: 'both',
      lastReviewedAt: checked,
      standingCheckDue: '2027-03-01',
    },
    {
      slug: 'sole-purpose-test',
      kind: 'legislation',
      title: 'Sole purpose test',
      citation: 'Superannuation Industry (Supervision) Act 1993 (Cth) s 62',
      authority: 'Parliament of Australia',
      datedOn: '1993-11-30',
      summary: 'A regulated fund is maintained only for the purposes the section lists.',
      standing: 'in_force',
      standingNote: null,
      standingCheckedAt: checked,
      aliases: ['sole purpose test'],
      body: 'The section lists core and ancillary purposes.',
      stillOpen: '',
      compilation: 'Compilation No. 1',
      inForceFrom: null,
      history: [],
      sources: [
        {
          title: 'Superannuation Industry (Supervision) Act 1993',
          url: 'https://example.invalid/sis',
          sourceName: 'Federal Register of Legislation',
          isPrimary: true,
        },
      ],
      related: [],
      appliesTo: 'smsf',
      lastReviewedAt: checked,
      standingCheckDue: '2027-03-01',
    },
    {
      slug: 'sample-high-court',
      kind: 'case',
      title: 'Regulator v Sample Lender',
      citation: '[2026] HCA 1',
      authority: 'High Court of Australia',
      datedOn: '2026-06-17',
      summary: 'A yield product built on digital assets was a financial product.',
      standing: 'current',
      standingNote: 'Reverses the Full Court\'s decision of April 2025.',
      standingCheckedAt: checked,
      aliases: ['Sample Lender'],
      body: 'The court looked at how the product worked under its contract.',
      stillOpen: 'The penalty is still to be decided.',
      compilation: null,
      inForceFrom: null,
      history: [
        { on: '2025-04-22', note: 'Full Court allowed the appeal' },
        { on: '2026-06-17', note: 'High Court allowed the regulator\'s appeal' },
      ],
      sources: [
        {
          title: 'Regulator v Sample Lender [2026] HCA 1',
          url: 'https://example.invalid/hca',
          sourceName: 'High Court of Australia',
          isPrimary: true,
        },
        {
          title: 'Regulator wins appeal',
          url: 'https://example.invalid/release',
          sourceName: 'ASIC',
          isPrimary: false,
        },
      ],
      related: [{ slug: 'sample-appeal-court', title: 'Sample Lender v Regulator (Full Court)', kind: 'case' }],
      appliesTo: 'both',
      lastReviewedAt: checked,
      standingCheckDue: '2027-03-01',
    },
    {
      slug: 'digital-asset-platforms',
      kind: 'legislation',
      title: 'Digital asset platforms',
      citation: 'Corporations Act 2001 (Cth) pt 7.6A',
      authority: 'Parliament of Australia',
      datedOn: '2026-04-08',
      summary: 'Brings digital asset platforms into the financial services licensing regime.',
      standing: 'not_yet_in_force',
      standingNote: 'Commences on 8 April 2027.',
      standingCheckedAt: checked,
      aliases: ['digital asset platforms'],
      body: 'A platform that holds digital assets for clients will need a licence.',
      stillOpen: '',
      compilation: null,
      inForceFrom: '2027-04-08',
      history: [{ on: '2026-04-08', note: 'Received assent' }],
      sources: [
        {
          title: 'Corporations Amendment Act 2026',
          url: 'https://example.invalid/dap',
          sourceName: 'Federal Register of Legislation',
          isPrimary: true,
        },
      ],
      related: [],
      appliesTo: 'corporate',
      lastReviewedAt: checked,
      standingCheckDue: '2027-03-01',
    },
  ];
}

export function librarySections(anchor: Date): Array<LibrarySection & { clientType: string }> {
  return [
    {
      key: 'custody',
      title: 'Custody',
      clientType: 'both',
      entries: [
        {
          slug: 'what-custody-means',
          title: 'What custody means here',
          body: 'Who can move the asset, and what has to happen first.',
          regulatoryReferences: [],
          lastReviewedAt: at(anchor, -30),
          reviewDueDate: onDate(anchor, 335),
        },
      ],
    },
    {
      key: 'smsf-obligations',
      title: 'Fund obligations',
      clientType: 'smsf',
      entries: [
        {
          slug: 'separation-of-assets',
          title: 'Separation of assets',
          body: 'Assets are held in the fund’s name and separated from personal assets.',
          regulatoryReferences: ['SIS Reg 4.09'],
          lastReviewedAt: at(anchor, -30),
          reviewDueDate: onDate(anchor, 335),
        },
      ],
    },
  ];
}

/**
 * Template bodies, stored as the source a migration would carry.
 *
 * Stored as bodies rather than as parsed sections so this adapter runs the same
 * `parseTemplate` the live one does. A fixture holding pre-parsed sections
 * would pass the contract while proving nothing about the parser, which is
 * exactly the shape of test that stops catching things.
 */
export const TEMPLATE_ROWS = [
  {
    id: 'tpl-board-paper',
    slug: 'board-paper-treasury',
    clientType: 'corporate' as const,
    body: `---
slug: board-paper-treasury
version: 1.0
artefact_type: board_paper
client_type: corporate
title: Board paper — bitcoin as a treasury asset
facts_required:
  - btc_spot_aud
---

::section id=purpose
prompt: What decision, if any, is being sought from the board?
why: A paper that does not name the decision invites the board to infer one.
facts: []
::

::section id=market-context
prompt: What context does the board need about current conditions?
why: Boards read a single price as a recommendation.
facts: [btc_spot_aud]
::

::section id=precedent
prompt: How have other Australian entities implemented this?
why: The register answers how, never how it went for them.
facts: []
accepts_citations: true
::
`,
  },
  {
    // `both` is a real value of the column and a template nobody sees is a
    // template nobody tests. Its presence is what makes assertion 7 say
    // something: a corporate session gets this one and the board paper, and
    // still no trustee minute.
    id: 'tpl-valuation-pack',
    slug: 'valuation-pack',
    clientType: 'both' as const,
    body: `---
slug: valuation-pack
version: 1.0
artefact_type: valuation_pack
client_type: both
title: Valuation pack — evidence at a balance date
facts_required:
  - btc_spot_aud
---

::section id=valuation
prompt: What is the market value at the balance date, from what source?
why: An auditor asks for the source and the method, not only the number.
facts: [btc_spot_aud]
::
`,
  },
  {
    id: 'tpl-trustee-minute',
    slug: 'trustee-minute',
    clientType: 'smsf' as const,
    body: `---
slug: trustee-minute
version: 1.0
artefact_type: trustee_minute
client_type: smsf
title: Trustee minute — considering bitcoin as a fund investment
facts_required: []
---

::section id=matter
prompt: What matter was considered at this meeting?
why: The minute is the contemporaneous record of consideration.
facts: []
::
`,
  },
];

export function subscription(anchor: Date, clientType: 'corporate' | 'smsf'): ClientSubscription {
  return {
    displayName: clientType === 'smsf' ? 'The Sample Superannuation Fund' : 'Sample Holdings Ltd',
    clientType,
    status: 'active',
    startedAt: onDate(anchor, -180),
    renewsAt: onDate(anchor, 185),
    seats: [
      {
        fullName: 'A. Subscriber',
        email: 'subscriber@example.invalid',
        role: 'primary',
        status: 'active',
        lastSeenAt: at(anchor, -1),
      },
      {
        fullName: 'B. Colleague',
        email: 'colleague@example.invalid',
        role: 'member',
        status: 'invited',
        lastSeenAt: null,
      },
    ],
  };
}
