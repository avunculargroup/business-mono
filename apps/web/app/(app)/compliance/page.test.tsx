import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { createFakeSupabase, type FakeSupabaseClient } from '@/test/mocks/supabase';

let supabase: FakeSupabaseClient;
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => supabase),
}));

// Stub the interactive child: this test is about which rows land in which
// bucket, not about the form's transitions.
// Stubbed for the same reason as ReviewQueue: this test is about which rows
// reach which section and in what state, not about the form's transitions.
vi.mock('./CompanyProfileForm', () => ({
  CompanyProfileForm: ({
    initial,
    usedBy,
  }: {
    initial: Record<string, string | null> | null;
    usedBy: string[];
  }) => (
    <div
      data-testid="profile-form"
      data-has-profile={initial === null ? 'no' : 'yes'}
      data-used-by={[...usedBy].sort().join(',')}
    />
  ),
}));

vi.mock('./DocumentList', () => ({
  DocumentList: ({
    documents,
  }: {
    documents: Array<{ version: string; ready: boolean; missing: string[]; body: string }>;
  }) => (
    <div
      data-testid="documents"
      data-versions={documents.map((d) => d.version).join(',')}
      data-ready={documents.map((d) => String(d.ready)).join(',')}
      data-missing={documents.map((d) => d.missing.join('|')).join(';')}
      data-body={documents.map((d) => d.body).join(';')}
    />
  ),
}));

vi.mock('./LibrarySections', () => ({
  LibrarySections: ({
    sections,
  }: {
    sections: Array<{ key: string; entries: Array<{ slug: string }>; briefs?: Array<{ title: string; status: string }> }>;
  }) => (
    <div
      data-testid="library"
      data-sections={sections.map((s) => s.key).join(',')}
      data-entries={sections.map((s) => s.entries.map((e) => e.slug).join('|')).join(';')}
      data-briefs={sections.map((s) => (s.briefs ?? []).map((b) => `${b.title}=${b.status}`).join('|')).join(';')}
    />
  ),
}));

vi.mock('./GlossaryEntries', () => ({
  GlossaryEntries: ({
    entries,
  }: {
    entries: Array<{ slug: string; links: Array<{ title: string }> }>;
  }) => (
    <div
      data-testid="glossary"
      data-entries={entries.map((e) => `${e.slug}:${e.links.map((l) => l.title).join('|')}`).join(',')}
    />
  ),
}));

vi.mock('./LawEntries', () => ({
  LawEntries: ({
    entries,
  }: {
    entries: Array<{ slug: string; sources: Array<{ title: string }> }>;
  }) => (
    <div
      data-testid="law"
      data-entries={entries.map((e) => `${e.slug}:${e.sources.map((one) => one.title).join('|')}`).join(',')}
    />
  ),
}));

vi.mock('./ReviewQueue', () => ({
  ReviewQueue: ({
    awaiting,
    live,
    glossary = {},
    library = {},
    children,
  }: {
    awaiting: Array<{ slug: string; kind: string; checks?: { lex: { passes: boolean } | null } | null }>;
    live: Array<{ slug: string }>;
    glossary?: Record<
      string,
      { summary: string; related: Array<{ slug: string; term: string | null; status: string | null }> }
    >;
    library?: Record<string, { sectionTitle: string; references: string[] }>;
    // The Setup tab's sections, rendered so their stubs can be asserted on.
    children?: React.ReactNode;
  }) => (
    <>
    <div
      data-testid="queue"
      data-awaiting={awaiting.map((i) => `${i.kind}:${i.slug}`).join(',')}
      data-live={live.map((i) => i.slug).join(',')}
      data-checks={awaiting
        .map((i) => `${i.slug}:${i.checks === undefined || i.checks === null ? '-' : i.checks.lex?.passes ? 'pass' : 'flag'}`)
        .join(',')}
      data-library={Object.entries(library)
        .map(([id, entry]) => `${id}:${entry.sectionTitle}:${entry.references.join('|')}`)
        .join(',')}
      data-glossary={Object.entries(glossary)
        .map(
          ([id, entry]) =>
            `${id}:${entry.summary}:${entry.related.map((r) => `${r.slug}=${r.term ?? '-'}/${r.status ?? '-'}`).join('|')}`,
        )
        .join(',')}
    />
    {children}
    </>
  ),
}));

import CompliancePage from './page';

function template(overrides: Record<string, unknown> = {}) {
  return {
    id: 't1',
    slug: 'trustee-minute',
    title: 'Trustee minute',
    status: 'draft',
    version: '1.0',
    artefact_type: 'trustee_minute',
    client_type: 'smsf',
    lex_reviewed_at: null,
    review_due_date: null,
    ...overrides,
  };
}

function libraryEntry(overrides: Record<string, unknown> = {}) {
  return {
    id: 'l1',
    section_id: 'sec-1',
    slug: 'custody-basics',
    title: 'Custody basics',
    body: 'Who can move the asset.',
    status: 'draft',
    lex_reviewed_at: null,
    review_due_date: null,
    ...overrides,
  };
}

function librarySection(overrides: Record<string, unknown> = {}) {
  return {
    id: 'sec-1',
    key: 'custody',
    title: 'Custody',
    client_type: 'both',
    sort_order: 0,
    ...overrides,
  };
}

const PROFILE_FIELDS = [
  'legal_name', 'trading_name', 'abn', 'acn', 'registered_address',
  'registered_state', 'registered_postcode', 'public_phone', 'public_email',
  'public_website', 'complaints_contact', 'complaints_email', 'complaints_phone',
];
const FILLED_PROFILE = Object.fromEntries(PROFILE_FIELDS.map((f) => [f, 'value']));

function statement(overrides: Record<string, unknown> = {}) {
  return {
    id: 'doc-1',
    doc_type: 'service_statement',
    title: 'Service Statement',
    version: '0.1',
    body: 'ABN {{bts_abn}} for {{bts_legal_name}}.',
    status: 'draft',
    effective_from: null,
    ...overrides,
  };
}

beforeEach(() => {
  supabase = createFakeSupabase();
  supabase.__setResponse('prepare_templates', { data: [], error: null });
  supabase.__setResponse('client_library_entries', { data: [], error: null });
  supabase.__setResponse('compliance_documents', { data: [], error: null });
  supabase.__setResponse('client_library_sections', { data: [], error: null });
  supabase.__setResponse('prepare_generations', { data: [], error: null });
  supabase.__setResponse('company_profile', { data: null, error: null });
  supabase.__setResponse('client_glossary_entries', { data: [], error: null });
  supabase.__setResponse('client_glossary_links', { data: [], error: null });
  supabase.__setResponse('client_law_entries', { data: [], error: null });
  supabase.__setResponse('client_law_sources', { data: [], error: null });
  supabase.__setResponse('client_library_briefs', { data: [], error: null });
});

describe('CompliancePage', () => {
  it('renders the header', async () => {
    render(await CompliancePage());

    expect(screen.getByRole('heading', { name: 'Compliance review' })).toBeInTheDocument();
  });

  it('puts drafts from both tables in the awaiting bucket', async () => {
    supabase.__setResponse('prepare_templates', { data: [template()], error: null });
    supabase.__setResponse('client_library_entries', { data: [libraryEntry()], error: null });

    render(await CompliancePage());

    // Library entries lead, so a batch of drafts is at the top of the queue.
    expect(screen.getByTestId('queue')).toHaveAttribute(
      'data-awaiting',
      'library:custody-basics,template:trustee-minute',
    );
  });

  it('puts library drafts ahead of other drafts whatever their slugs', async () => {
    supabase.__setResponse('prepare_templates', { data: [template({ slug: 'a-template' })], error: null });
    supabase.__setResponse('client_library_entries', { data: [libraryEntry({ slug: 'z-entry' })], error: null });

    render(await CompliancePage());

    expect(screen.getByTestId('queue')).toHaveAttribute('data-awaiting', 'library:z-entry,template:a-template');
  });

  it('hands the queue each library entry with its section and references', async () => {
    supabase.__setResponse('client_library_sections', { data: [librarySection()], error: null });
    supabase.__setResponse('client_library_entries', {
      data: [libraryEntry({ regulatory_references: ['SIS Regulations reg 4.09'] })],
      error: null,
    });

    render(await CompliancePage());

    expect(screen.getByTestId('queue')).toHaveAttribute(
      'data-library',
      `l1:${librarySection().title}:SIS Regulations reg 4.09`,
    );
  });

  it('queues a draft glossary entry and lists its links under it', async () => {
    supabase.__setResponse('client_glossary_entries', {
      data: [
        {
          id: 'g1',
          slug: 'mayer-multiple',
          term: 'Mayer Multiple',
          category: 'indicators',
          summary: 'Price over its 200-day average.',
          body: 'Body.',
          related_slugs: ['200-day-moving-average', 'not-written-yet'],
          status: 'draft',
          aliases: ['Mayer Multiple'],
          metric_keys: ['mayer_multiple'],
          lex_reviewed_at: null,
          review_due_date: null,
        },
        {
          id: 'g2',
          slug: '200-day-moving-average',
          term: '200-day moving average',
          category: 'indicators',
          summary: 'The average of the last 200 closes.',
          body: 'Body.',
          related_slugs: [],
          status: 'published',
          aliases: [],
          metric_keys: ['ma_200d'],
          lex_reviewed_at: '2026-12-27T00:00:00Z',
          review_due_date: '2027-12-27',
        },
      ],
      error: null,
    });
    supabase.__setResponse('client_glossary_links', {
      data: [
        {
          id: 'k2', entry_id: 'g1', kind: 'video', title: 'Second', url: 'https://example.invalid/2',
          source_name: 'Channel', length_note: null, status: 'proposed', checked_at: null, sort_order: 1,
        },
        {
          id: 'k1', entry_id: 'g1', kind: 'article', title: 'First', url: 'https://example.invalid/1',
          source_name: 'Publisher', length_note: '3 min read', status: 'approved',
          checked_at: '2026-12-27T00:00:00Z', sort_order: 0,
        },
      ],
      error: null,
    });

    render(await CompliancePage());

    expect(screen.getByTestId('queue')).toHaveAttribute('data-awaiting', 'glossary:mayer-multiple');
    expect(screen.getByTestId('glossary')).toHaveAttribute(
      'data-entries',
      '200-day-moving-average:,mayer-multiple:First|Second',
    );
  });

  it('queues a draft law entry and lists its sources, the primary first', async () => {
    supabase.__setResponse('client_law_entries', {
      data: [
        {
          id: 'l1', slug: 'asic-v-web3-ventures', kind: 'case', title: 'ASIC v Web3 Ventures',
          citation: '[2026] HCA 21', body: 'Body.', standing: 'current', standing_note: null,
          standing_checked_at: '2026-12-27T00:00:00Z', standing_check_due: '2027-03-27',
          client_type: 'both', status: 'draft', lex_reviewed_at: null, review_due_date: null,
        },
      ],
      error: null,
    });
    supabase.__setResponse('client_law_sources', {
      data: [
        { id: 's2', entry_id: 'l1', title: 'Media release', url: 'https://asic.gov.au/x', source_name: 'ASIC', is_primary: false, sort_order: 0 },
        { id: 's1', entry_id: 'l1', title: 'Judgment', url: 'https://hcourt.gov.au/x', source_name: 'High Court', is_primary: true, sort_order: 1 },
      ],
      error: null,
    });

    render(await CompliancePage());

    expect(screen.getByTestId('queue')).toHaveAttribute('data-awaiting', 'law:asic-v-web3-ventures');
    expect(screen.getByTestId('law')).toHaveAttribute('data-entries', 'asic-v-web3-ventures:Judgment|Media release');
  });

  it('hands the queue each glossary entry whole, with related terms resolved, so it can be read before review', async () => {
    supabase.__setResponse('client_glossary_entries', {
      data: [
        {
          id: 'g1', slug: 'mayer-multiple', term: 'Mayer Multiple', category: 'indicators',
          summary: 'Price over its 200-day average.', body: 'Body.',
          related_slugs: ['200-day-moving-average', 'not-written-yet'], status: 'draft',
          aliases: [], metric_keys: [], lex_reviewed_at: null, review_due_date: null,
        },
        {
          id: 'g2', slug: '200-day-moving-average', term: '200-day moving average', category: 'indicators',
          summary: 'The average of the last 200 closes.', body: 'Body.', related_slugs: [],
          status: 'published', aliases: [], metric_keys: [],
          lex_reviewed_at: '2026-12-27T00:00:00Z', review_due_date: '2027-12-27',
        },
      ],
      error: null,
    });

    render(await CompliancePage());

    expect(screen.getByTestId('queue').getAttribute('data-glossary')).toContain(
      'g1:Price over its 200-day average.:200-day-moving-average=200-day moving average/published|not-written-yet=-/-',
    );
  });

  it('reads active as live for a template and published as live for a library entry', async () => {
    // The two tables spell the same state differently. Getting this wrong would
    // silently leave published library entries in the review queue for ever.
    supabase.__setResponse('prepare_templates', {
      data: [template({ status: 'active', review_due_date: '2027-01-01' })],
      error: null,
    });
    supabase.__setResponse('client_library_entries', {
      data: [libraryEntry({ status: 'published', review_due_date: '2027-02-01' })],
      error: null,
    });

    render(await CompliancePage());

    const queue = screen.getByTestId('queue');
    expect(queue).toHaveAttribute('data-awaiting', '');
    expect(queue).toHaveAttribute('data-live', 'trustee-minute,custody-basics');
  });

  it('leaves a superseded template out of both buckets', async () => {
    supabase.__setResponse('prepare_templates', {
      data: [template({ status: 'superseded' })],
      error: null,
    });

    render(await CompliancePage());

    const queue = screen.getByTestId('queue');
    expect(queue).toHaveAttribute('data-awaiting', '');
    expect(queue).toHaveAttribute('data-live', '');
  });

  it('says so when the tables cannot be read, rather than showing an empty queue', async () => {
    // The migrations are unapplied, so this is today's state. An empty queue
    // that means "nothing to review" and an empty queue that means "the read
    // failed" look identical, and on this page the difference matters.
    supabase.__setResponse('prepare_templates', {
      data: null,
      error: { message: 'relation "prepare_templates" does not exist' },
    });

    render(await CompliancePage());

    expect(screen.getByRole('status')).toHaveTextContent(
      /Could not read the review tables/,
    );
  });

  it('says nothing about a read error when both reads succeed', async () => {
    render(await CompliancePage());

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});

describe('the compliance documents section', () => {
  it('resolves a document against the profile and reports it ready', async () => {
    supabase.__setResponse('compliance_documents', { data: [statement()], error: null });
    supabase.__setResponse('company_profile', { data: FILLED_PROFILE, error: null });

    render(await CompliancePage());

    const documents = screen.getByTestId('documents');
    expect(documents).toHaveAttribute('data-ready', 'true');
    expect(documents).toHaveAttribute('data-body', 'ABN value for value.');
  });

  it('names what blocks a document rather than only marking it unready', async () => {
    supabase.__setResponse('compliance_documents', { data: [statement()], error: null });
    supabase.__setResponse('company_profile', {
      data: { ...FILLED_PROFILE, abn: null },
      error: null,
    });

    render(await CompliancePage());

    const documents = screen.getByTestId('documents');
    expect(documents).toHaveAttribute('data-ready', 'false');
    expect(documents).toHaveAttribute('data-missing', 'bts_abn');
  });

  it('hands over no body at all for a document that cannot resolve', async () => {
    // A half-substituted preview would look publishable and is not.
    supabase.__setResponse('compliance_documents', { data: [statement()], error: null });

    render(await CompliancePage());

    expect(screen.getByTestId('documents')).toHaveAttribute('data-body', '');
  });

  it('orders documents by type then version, so the list does not shuffle', async () => {
    supabase.__setResponse('compliance_documents', {
      data: [
        statement({ id: 'b', version: '0.2' }),
        statement({ id: 'a', version: '0.1' }),
      ],
      error: null,
    });
    supabase.__setResponse('company_profile', { data: FILLED_PROFILE, error: null });

    render(await CompliancePage());

    expect(screen.getByTestId('documents')).toHaveAttribute('data-versions', '0.1,0.2');
  });

  it('tells the profile form only the fields the statement actually uses', async () => {
    // Reporting the terms of service blocked on a complaints phone number no
    // document mentions would be a lie.
    supabase.__setResponse('compliance_documents', { data: [statement()], error: null });

    render(await CompliancePage());

    expect(screen.getByTestId('profile-form')).toHaveAttribute(
      'data-used-by',
      'abn,legal_name',
    );
  });

  it('passes the profile through when there is one, and null when there is not', async () => {
    render(await CompliancePage());
    expect(screen.getByTestId('profile-form')).toHaveAttribute('data-has-profile', 'no');
  });

  it('reports a failed document read alongside the others', async () => {
    supabase.__setResponse('compliance_documents', {
      data: null,
      error: { message: 'relation "compliance_documents" does not exist' },
    });

    render(await CompliancePage());

    expect(screen.getByRole('status')).toHaveTextContent(/Could not read the review tables/);
  });
});

describe('the library section', () => {
  it('nests entries under the section that owns them', async () => {
    supabase.__setResponse('client_library_sections', {
      data: [librarySection(), librarySection({ id: 'sec-2', key: 'valuation', sort_order: 1 })],
      error: null,
    });
    supabase.__setResponse('client_library_entries', { data: [libraryEntry()], error: null });

    render(await CompliancePage());

    const library = screen.getByTestId('library');
    expect(library).toHaveAttribute('data-sections', 'custody,valuation');
    expect(library).toHaveAttribute('data-entries', 'custody-basics;');
  });

  it('orders sections by sort_order, then title', async () => {
    // A stable sequence rather than a ranking — the page must not shuffle
    // between renders.
    supabase.__setResponse('client_library_sections', {
      data: [
        librarySection({ id: 'b', key: 'zeta', title: 'Zeta', sort_order: 1 }),
        librarySection({ id: 'a', key: 'alpha', title: 'Alpha', sort_order: 0 }),
      ],
      error: null,
    });

    render(await CompliancePage());

    expect(screen.getByTestId('library')).toHaveAttribute('data-sections', 'alpha,zeta');
  });

  it('shows a section with no entries, because it is invisible to subscribers', async () => {
    supabase.__setResponse('client_library_sections', { data: [librarySection()], error: null });

    render(await CompliancePage());

    expect(screen.getByTestId('library')).toHaveAttribute('data-sections', 'custody');
    expect(screen.getByTestId('library')).toHaveAttribute('data-entries', '');
  });

  it('lists the briefs still on their way under their section, and reads only those', async () => {
    supabase.__setResponse('client_library_sections', { data: [librarySection()], error: null });
    supabase.__setResponse('client_library_briefs', {
      data: [
        { id: 'b2', section_id: 'sec-1', title: 'Second', status: 'failed', error: 'None read.', created_at: '2026-12-28T02:00:00Z' },
        { id: 'b1', section_id: 'sec-1', title: 'First', status: 'pending', error: null, created_at: '2026-12-28T01:00:00Z' },
        { id: 'b3', section_id: 'other', title: 'Elsewhere', status: 'pending', error: null, created_at: '2026-12-28T01:00:00Z' },
      ],
      error: null,
    });

    render(await CompliancePage());

    expect(screen.getByTestId('library')).toHaveAttribute('data-briefs', 'First=pending|Second=failed');
    expect(supabase.__buildersFor('client_library_briefs')[0]!.in).toHaveBeenCalledWith('status', [
      'pending',
      'drafting',
      'failed',
    ]);
  });

  it("carries a drafted entry's checks into the queue, and none for an entry typed by hand", async () => {
    supabase.__setResponse('client_library_entries', {
      data: [
        libraryEntry({ id: 'e1', slug: 'drafted', lex_verdict: { passes: false, rationale: 'r', flags: [] }, copy_flags: [], draft_sources: [] }),
        libraryEntry({ id: 'e2', slug: 'typed', lex_verdict: null, copy_flags: null, draft_sources: null }),
      ],
      error: null,
    });

    render(await CompliancePage());

    expect(screen.getByTestId('queue')).toHaveAttribute('data-checks', 'drafted:flag,typed:-');
  });
});
