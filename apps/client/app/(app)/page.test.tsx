import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import type { Brief, BriefHeadlines, ClientDataContext, Signal, SignalQuery } from '@platform/data';
import { fakeClientRepositories, withEmptyReads } from '@/test/mocks/repositories';

let repositories: ClientDataContext;
vi.mock('@/lib/repositories', async () => {
  const actual = await vi.importActual<typeof import('@/lib/repositories')>('@/lib/repositories');
  return {
    ...actual,
    requireClientRepositories: vi.fn(async () => repositories),
    getClientRepositories: vi.fn(async () => repositories),
  };
});

import { CLIENT_EDITIONS } from '@/lib/client-editions';
import BriefPage from './page';

beforeEach(() => {
  repositories = fakeClientRepositories();
});

/**
 * The Brief's three states.
 *
 * These are the reason this page has a test at all. Collapsing "no brief has
 * ever published" into "nothing happened today" tells a subscriber the pipeline
 * reported quiet when in fact it never ran, and a subscriber who learns that
 * distinction is unreliable stops trusting the quiet days — which are most
 * days.
 */
describe('BriefPage', () => {
  it('renders a published brief with its narration', async () => {
    render(await BriefPage());

    expect(
      screen.getByText(/Two custody providers updated their attestation pages/),
    ).toBeInTheDocument();
  });

  it('ends a section with chips for the glossary terms it uses', async () => {
    render(await BriefPage());

    // By metric key: the volatility finding, and the cash rate indicator row.
    const findings = document.getElementById('findings')!;
    expect(within(findings).getByRole('link', { name: 'Realised volatility' })).toHaveAttribute(
      'href',
      '/glossary/realised-volatility',
    );
    const indicators = document.getElementById('indicators')!;
    expect(within(indicators).getByRole('link', { name: 'RBA cash rate' })).toBeInTheDocument();

    // By alias: the headlines name the cash rate and a treasury policy. By a
    // story's summary: the private credit story's summary uses volatility,
    // which its title does not.
    const news = document.getElementById('news')!;
    const chips = within(within(news).getByRole('list', { name: 'In the glossary' }))
      .getAllByRole('link')
      .map((link) => link.textContent);
    expect(chips).toEqual(['RBA cash rate', 'Realised volatility', 'Treasury policy']);
  });

  it('links the legislation a headline names, under the glossary chips', async () => {
    render(await BriefPage());

    const news = document.getElementById('news')!;
    const law = within(news).getByRole('list', { name: 'In law and rulings' });
    expect(within(law).getByRole('link', { name: 'Digital asset platforms' })).toHaveAttribute(
      'href',
      '/law/digital-asset-platforms',
    );
  });

  it('still renders the Brief when law and rulings cannot be read', async () => {
    repositories = withEmptyReads(fakeClientRepositories(), {
      law: { entries: async () => Promise.reject(new Error('down')) },
    });
    render(await BriefPage());

    expect(screen.queryByRole('list', { name: 'In law and rulings' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Findings/ })).toBeInTheDocument();
  });

  it('still renders the Brief when the glossary cannot be read', async () => {
    repositories = withEmptyReads(fakeClientRepositories(), {
      glossary: { terms: async () => Promise.reject(new Error('down')) },
    });
    render(await BriefPage());

    expect(screen.queryByRole('list', { name: 'In the glossary' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Findings/ })).toBeInTheDocument();
  });

  it('renders a finding under the narration', async () => {
    render(await BriefPage());

    expect(
      screen.getByText(/attestation did not arrive on its usual cadence/i),
    ).toBeInTheDocument();
  });

  /**
   * The findings section is the reason this page exists, and for a while it was
   * the reason not to read it.
   *
   * The engine stores `narration_hint`, `observed` and `baseline`; the adapter
   * read `headline`, `detail` and `provenance`, which nothing has ever written.
   * So every live card rendered as the word "streak" over two empty paragraphs
   * and "Source not attached" — vague in a way that reads as a system with
   * nothing to say rather than one wired up wrong. These assert the three
   * things that were missing.
   */
  it('shows the figures a finding rests on, not only the sentence', async () => {
    render(await BriefPage());

    expect(screen.getByText('Held for')).toBeInTheDocument();
    expect(screen.getByText('10 consecutive days')).toBeInTheDocument();
    expect(screen.getByText('23.3% to 47.7%')).toBeInTheDocument();
  });

  it('names the source of a finding and says how the figure was arrived at', async () => {
    render(await BriefPage());

    const source = screen.getByRole('link', { name: 'Coin Metrics' });
    expect(source).toHaveAttribute('href', 'https://coinmetrics.io/community-network-data/');
    // "Derived" alone would not say whose derivation it is. A figure this
    // platform computed from a provider's series is a different claim from one
    // the provider published.
    expect(screen.getByText(/computed from this source/)).toBeInTheDocument();
  });

  it('says a source is missing rather than leaving the rail blank', async () => {
    render(await BriefPage());

    expect(screen.getByText('Source not attached')).toBeInTheDocument();
  });

  it('says nothing has ever published, rather than saying nothing happened', async () => {
    repositories = withEmptyReads(fakeClientRepositories(), {
      brief: { latest: async () => null, recent: async () => [] },
    });

    render(await BriefPage());

    // The words matter more than the element: "no brief yet" and "nothing
    // happened today" are different claims and only one of them is true here.
    expect(document.body.textContent).not.toMatch(/nothing (happened|cleared)/i);
  });
});

/**
 * The Brief as an edition. The three states above are unchanged; these cover
 * the masthead, the sections and the reads the edition adds.
 */
describe('BriefPage as an edition', () => {
  const latest: Brief = {
    id: 'now',
    publishedAt: '2026-12-11T00:00:00Z',
    narration: 'Narration for today.',
    findings: [],
    isQuietDay: false,
  };
  const prior: Brief = { ...latest, id: 'prior', publishedAt: '2026-12-10T00:00:00Z' };
  const older: Brief = { ...latest, id: 'older', publishedAt: '2026-12-08T00:00:00Z' };

  const signal: Signal = {
    id: 's1',
    entityName: 'A custody provider',
    entityId: null,
    changeType: 'policy_change',
    previousState: 'Monthly',
    currentState: 'Quarterly',
    observedAt: '2026-12-10T12:00:00Z',
    complianceClass: 'neutral',
    clientNote: null,
    provenance: { sourceName: 'Provider site', asAt: '2026-12-10', basis: 'observed' },
    isAbsenceSignal: false,
    release: null,
    advisory: null,
  };

  function withBriefs(base: Brief, recent: Brief[], signals: Signal[] = []) {
    const list = vi.fn(async (_ctx: unknown, _query?: SignalQuery) => signals);
    repositories = withEmptyReads(fakeClientRepositories(), {
      brief: { latest: async () => base, recent: async () => recent },
      signals: { list },
    });
    return list;
  }

  it('dates the masthead in Melbourne time', async () => {
    // 20:00 UTC on the 11th is Saturday the 12th in Melbourne.
    withBriefs({ ...latest, publishedAt: '2026-12-11T20:00:00Z' }, []);
    render(await BriefPage());

    expect(screen.getByText('Saturday 12 December 2026')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'The Brief' })).toBeInTheDocument();
  });

  it('gives each section an id to link to', async () => {
    render(await BriefPage());

    for (const id of ['report', 'findings', 'indicators']) {
      expect(document.getElementById(id)).not.toBeNull();
    }
  });

  it('heads its sections by name alone, and leaves out a section it has nothing for', async () => {
    withBriefs(latest, [prior]);
    render(await BriefPage());

    // No findings, so there is no Findings section. No heading carries a
    // number: the gold block stands where the numbers were.
    expect(screen.queryByRole('heading', { name: 'Findings' })).not.toBeInTheDocument();
    for (const heading of screen.getAllByRole('heading', { level: 2 })) {
      expect(heading.textContent).not.toMatch(/^\d/);
    }
    expect(screen.getByRole('heading', { name: 'In the news' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Reports' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Report' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'What changed' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Indicators' })).toBeInTheDocument();
  });

  it('reads What changed since the previous brief, chosen by date not position', async () => {
    // The previous brief is last in the array, and the oldest is first.
    const list = withBriefs(latest, [older, latest, prior], [signal]);
    render(await BriefPage());

    expect(list).toHaveBeenCalledWith(expect.anything(), {
      since: prior.publishedAt,
      limit: 20,
    });
    const changes = document.getElementById('changes')!;
    expect(within(changes).getByText('A custody provider')).toBeInTheDocument();
    expect(within(changes).getByText('Terms changed')).toBeInTheDocument();
    expect(within(changes).getByText(/Monthly/)).toHaveTextContent('Monthly → Quarterly');
    expect(within(changes).getByRole('link')).toHaveAttribute('href', '/signals');
  });

  it('states an absence when nothing changed since the previous brief', async () => {
    withBriefs(latest, [prior], []);
    render(await BriefPage());

    expect(
      screen.getByText(CLIENT_EDITIONS.corporate.copy.notes.briefNoChanges),
    ).toBeInTheDocument();
  });

  it('shows no What changed without a previous brief', async () => {
    const list = withBriefs(latest, [latest]);
    render(await BriefPage());

    expect(list).not.toHaveBeenCalled();
    expect(document.getElementById('changes')).toBeNull();
  });

  it('states the counts in the lede', async () => {
    withBriefs(latest, [prior], [signal, { ...signal, id: 's2' }]);
    render(await BriefPage());

    expect(screen.getByText('2 register changes.')).toBeInTheDocument();
  });

  it('shows each series\' latest value and its change, in one colour and without arrows', async () => {
    render(await BriefPage());

    const table = screen.getByRole('table');
    const headers = within(table)
      .getAllByRole('columnheader')
      .map((th) => th.textContent);
    expect(headers).toEqual(['Indicator', 'Latest', 'Change', 'As at']);

    const btc = within(table).getByRole('row', { name: /Bitcoin spot price/ });
    expect(btc).toHaveTextContent('168342');
    expect(btc).toHaveTextContent('+1,222 AUD since');
    expect(table.textContent).not.toMatch(/[▲▼↑↓]/);
    expect(table.innerHTML).not.toMatch(/positive|negative|gain|loss|accent|gold/i);

    // One observation held: no comparison invented.
    const rate = within(table).getByRole('row', { name: /RBA cash rate/ });
    expect(rate).toHaveTextContent('—');
    expect(rate.textContent).not.toMatch(/since/);

    expect(screen.getByRole('link', { name: 'All indicators' })).toHaveAttribute(
      'href',
      '/indicators',
    );
  });

  it('reads one row per series, not the series history', async () => {
    const series = vi.fn(repositories.indicators.series);
    repositories = withEmptyReads(repositories, { indicators: { series } });
    render(await BriefPage());

    expect(series).not.toHaveBeenCalled();
  });

  it('still renders the quiet day with its narration, then the rest of the edition', async () => {
    withBriefs(
      { ...latest, isQuietDay: true, narration: 'Nothing moved past the floor today.' },
      [prior],
    );
    render(await BriefPage());

    expect(screen.getByText(CLIENT_EDITIONS.corporate.copy.emptyStates.briefQuiet.headline)).toBeInTheDocument();
    expect(screen.getByText('Nothing moved past the floor today.')).toBeInTheDocument();
    expect(screen.getByText('A quiet day.')).toBeInTheDocument();
    expect(document.getElementById('report')).toBeNull();
    expect(document.getElementById('changes')).not.toBeNull();
    expect(document.getElementById('indicators')).not.toBeNull();
  });

  it('ends the edition without promising when the next one publishes', async () => {
    withBriefs(latest, [prior]);
    render(await BriefPage());

    expect(screen.getByText("That's the Brief for Friday 11 December.")).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Prepare' })).toHaveAttribute('href', '/prepare');
    expect(document.body.textContent).not.toMatch(/next edition/i);
  });

  it('links each recent day to its edition, and the end to the archive', async () => {
    withBriefs(latest, [latest, prior, older]);
    render(await BriefPage());

    expect(screen.getByRole('link', { name: /^2026-12-10/ })).toHaveAttribute(
      'href',
      '/editions/2026-12-10',
    );
    expect(screen.getByRole('link', { name: /^2026-12-08/ })).toHaveAttribute(
      'href',
      '/editions/2026-12-08',
    );
    expect(screen.getByRole('link', { name: 'All editions' })).toHaveAttribute('href', '/editions');
  });

  it('shows indicators but no edition end when nothing has published', async () => {
    withBriefs(latest, []);
    repositories = withEmptyReads(repositories, {
      brief: { latest: async () => null, recent: async () => [] },
    });
    render(await BriefPage());

    expect(document.getElementById('indicators')).not.toBeNull();
    expect(document.getElementById('changes')).toBeNull();
    expect(document.body.textContent).not.toMatch(/That's the Brief/);
  });

  it('takes its margin rail from the edition config', async () => {
    render(await BriefPage());

    const rail = CLIENT_EDITIONS.corporate.copy.briefMargin;
    expect(screen.getByText(rail.report)).toBeInTheDocument();
    expect(screen.getByText(rail.indicators)).toBeInTheDocument();
  });
});

/**
 * In the news. What other publishers reported, kept apart from what the data
 * did: rows next to the report's cards, its own freshness, and a line in every
 * state so the section never silently goes missing.
 */
describe('BriefPage, In the news', () => {
  const rail = CLIENT_EDITIONS.corporate.copy;
  const quietBrief: Brief = {
    id: 'q',
    publishedAt: '2026-12-11T00:00:00Z',
    narration: '',
    findings: [],
    isQuietDay: true,
  };
  const reportStates: Array<[string, Brief | null]> = [
    ['a populated report', null],
    ['a quiet report day', quietBrief],
    ['no report yet', null],
  ];

  function withHeadlines(headlines: BriefHeadlines, brief?: Brief | null) {
    const base = fakeClientRepositories();
    repositories = withEmptyReads(base, {
      brief: {
        headlines: async () => headlines,
        ...(brief !== undefined ? { latest: async () => brief, recent: async () => [] } : {}),
      },
    });
  }

  const populated: BriefHeadlines = {
    state: 'populated',
    editionDate: '2026-12-24',
    asAt: new Date().toISOString(),
    headlines: [
      { id: 'r1', title: 'Regulator publishes custody guidance', sourceName: 'ASIC', sourceUrl: 'https://asic.gov.au/a', category: 'regulatory', publishedAt: '2026-12-23T22:00:00Z', paywalled: false },
      { id: 'c1', title: 'Listed miner adds to its holding', sourceName: 'CoinDesk', sourceUrl: 'https://coindesk.com/b', category: 'corporate', publishedAt: '2026-12-23T21:00:00Z', paywalled: true },
      { id: 'm2', title: 'Later macro story', sourceName: 'Reuters', sourceUrl: 'https://reuters.com/c', category: 'macro', publishedAt: '2026-12-23T23:00:00Z', paywalled: false },
      { id: 'm1', title: 'Earlier macro story', sourceName: 'Bloomberg', sourceUrl: 'https://bloomberg.com/d', category: 'macro', publishedAt: '2026-12-23T10:00:00Z', paywalled: false },
    ],
    quote: null,
  };

  it('comes first, with its margin, as the first section', async () => {
    withHeadlines(populated);
    render(await BriefPage());

    expect(screen.getByRole('heading', { name: 'In the news' })).toBeInTheDocument();
    expect(screen.getByText(rail.briefMargin.news)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'In the news' })).toHaveAttribute('href', '#news');
  });

  it('groups headlines by category in a fixed order, newest first, with no numbers on rows', async () => {
    withHeadlines(populated);
    render(await BriefPage());

    const news = document.getElementById('news')!;
    const groups = within(news).getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(groups).toEqual(['Regulatory', 'Corporate', 'Macro']);
    const titles = within(news)
      .getAllByRole('link')
      .map((a) => a.textContent ?? '');
    const at = (title: string) => titles.findIndex((t) => t.startsWith(title));
    expect(at('Later macro story')).toBeGreaterThan(-1);
    expect(at('Later macro story')).toBeLessThan(at('Earlier macro story'));
    expect(within(news).queryByText(/^\d+[.)]?$/)).toBeNull();
  });

  it('links every headline out to its publisher in a new tab', async () => {
    withHeadlines(populated);
    render(await BriefPage());

    const link = screen.getByRole('link', { name: /Listed miner adds to its holding/ });
    expect(link).toHaveAttribute('href', 'https://coindesk.com/b');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noreferrer noopener');
    expect(link).toHaveAccessibleName(/Opens CoinDesk in a new tab/);
  });

  it('says which headlines link to a paywalled page', async () => {
    withHeadlines(populated);
    render(await BriefPage());

    const news = document.getElementById('news')!;
    expect(within(news).getAllByText('Paywall')).toHaveLength(1);
    expect(screen.getByRole('link', { name: /Listed miner adds to its holding, CoinDesk, behind a paywall/ })).toBeInTheDocument();
  });

  it.each(reportStates)('says when no headline met the standard, beside %s', async (_label, brief) => {
    withHeadlines(
      { state: 'empty', editionDate: '2026-12-24', asAt: '2026-12-23T19:20:00Z' },
      _label === 'a populated report' ? undefined : brief,
    );
    render(await BriefPage());

    expect(screen.getByText('No headlines met our selection standard in the 24 hours to 6:20 am on 24 December.')).toBeInTheDocument();
  });

  it.each(reportStates)('says when today\'s headlines have not published, beside %s', async (_label, brief) => {
    withHeadlines({ state: 'not_yet' }, _label === 'a populated report' ? undefined : brief);
    render(await BriefPage());

    expect(screen.getByText(rail.notes.headlinesNotYet)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'In the news' })).toBeInTheDocument();
  });

  it('sits above a quiet report day without contradicting it', async () => {
    withHeadlines(populated, quietBrief);
    render(await BriefPage());

    expect(screen.getByText('Regulator publishes custody guidance')).toBeInTheDocument();
    expect(screen.getByText(rail.emptyStates.briefQuiet.headline)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/nothing (happened|was reported)/i);
  });

  it('leads with the quote of the day, credited and linked to the story it came from', async () => {
    withHeadlines({
      ...populated,
      quote: {
        id: 'q1',
        text: 'Our board asked who holds the keys before it asked anything else.',
        speakerName: 'Jane Citizen',
        speakerRole: 'Chief financial officer, Example Holdings',
        headlineId: 'm2',
      },
    });
    render(await BriefPage());

    const news = document.getElementById('news')!;
    const quote = within(news).getByRole('figure', { name: 'Quote of the day' });
    expect(within(quote).getByText('“Our board asked who holds the keys before it asked anything else.”')).toBeInTheDocument();
    expect(within(quote).getByText('Jane Citizen, Chief financial officer, Example Holdings')).toBeInTheDocument();
    expect(within(quote).getByText('From Later macro story')).toBeInTheDocument();
    const source = within(quote).getByRole('link', { name: /Quoted in Reuters/ });
    expect(source).toHaveAttribute('href', 'https://reuters.com/c');
    expect(source).toHaveAttribute('target', '_blank');
    // It comes before the first group of headlines.
    const first = within(news).getAllByRole('heading', { level: 3 })[0]!;
    expect(quote.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('shows nothing in the quote\'s place on a day without one', async () => {
    withHeadlines(populated);
    render(await BriefPage());

    const news = document.getElementById('news')!;
    expect(within(news).queryByRole('figure')).toBeNull();
    expect(within(news).queryByText(/quote/i)).toBeNull();
  });

  it('shows how old a stale edition is, and still shows it', async () => {
    const threeDaysAgo = new Date(Date.now() - 2.5 * 86_400_000).toISOString();
    withHeadlines({ ...populated, asAt: threeDaysAgo });
    render(await BriefPage());

    expect(screen.getByText('Later macro story')).toBeInTheDocument();
    expect(screen.getByText(/2 days ago, expected daily/)).toBeInTheDocument();
  });
});

/**
 * Reports: the latest few, whatever day they came, the newest set apart and
 * each one new for two days. Other publishers' work, so it takes no feedback
 * line, and a failed read costs the section and nothing else.
 */
describe('BriefPage, Reports', () => {
  it('shows the latest reports after In the news, the newest first and marked new', async () => {
    render(await BriefPage());

    const section = screen.getByRole('region', { name: 'Reports' });
    expect(within(section).getByText('Latest report')).toBeInTheDocument();
    expect(within(section).getByRole('link', { name: 'Quarterly review of markets' })).toHaveAttribute(
      'href',
      '/reports/quarterly-review-of-markets',
    );
    // The fixture's newest is half a day old; the others are older than two days.
    expect(within(section).getAllByText('New')).toHaveLength(1);
    expect(within(section).getByRole('link', { name: /All reports/ })).toHaveAttribute('href', '/reports');
    expect(screen.getByText(CLIENT_EDITIONS.corporate.copy.briefMargin.reports)).toBeInTheDocument();
  });

  it('asks for at most five reports', async () => {
    const list = vi.fn(async () => []);
    repositories = withEmptyReads(fakeClientRepositories(), { reports: { list } });
    render(await BriefPage());

    expect(list).toHaveBeenCalledWith(expect.anything(), { limit: 5 });
  });

  it('shows no Reports section when there are none, or the read fails', async () => {
    repositories = withEmptyReads(fakeClientRepositories(), {
      reports: { list: async () => Promise.reject(new Error('down')) },
    });
    render(await BriefPage());

    expect(screen.queryByRole('region', { name: /Reports$/ })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'In the news' })).toBeInTheDocument();
  });
});
