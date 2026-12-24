import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import type { Brief, ClientDataContext, Signal, SignalQuery } from '@platform/data';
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

  it('numbers sections as rendered, so a missing one leaves no gap', async () => {
    withBriefs(latest, [prior]);
    render(await BriefPage());

    // No findings, so What changed is the second section, not the third.
    expect(screen.getByRole('heading', { name: '01 · Report' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '02 · What changed' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '03 · Indicators' })).toBeInTheDocument();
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
