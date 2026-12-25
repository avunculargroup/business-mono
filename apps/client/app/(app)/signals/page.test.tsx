import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { ClientDataContext, ClientType, Signal } from '@platform/data';
import { fakeClientRepositories, withEmptyReads } from '@/test/mocks/repositories';

let repositories: ClientDataContext;
vi.mock('@/lib/repositories', async () => {
  const actual = await vi.importActual<typeof import('@/lib/repositories')>('@/lib/repositories');
  return { ...actual, requireClientRepositories: vi.fn(async () => repositories) };
});

import { CLIENT_EDITIONS } from '@/lib/client-editions';
import SignalsPage from './page';

async function withSignals(edition: ClientType, changeTypes: string[]) {
  const base = fakeClientRepositories(edition);
  const [template] = await base.signals.list({ asOf: new Date() }, { limit: 1 });
  const signals: Signal[] = changeTypes.map((changeType, index) => ({
    ...template!,
    id: `s${index}`,
    entityName: `Entity ${changeType}`,
    changeType,
  }));
  repositories = withEmptyReads(base, { signals: { list: async () => signals } });
}

function entityOrder(): string[] {
  return screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent ?? '');
}

beforeEach(() => {
  repositories = fakeClientRepositories();
});

describe('SignalsPage', () => {
  it('takes its lede from the edition config', async () => {
    render(await SignalsPage());

    expect(screen.getByText(CLIENT_EDITIONS.corporate.copy.ledes.signals)).toBeInTheDocument();
  });

  it('orders by the corporate weights, hiding nothing', async () => {
    await withSignals('corporate', ['release', 'staleness', 'corporate_event', 'regulatory_change']);
    render(await SignalsPage());

    expect(entityOrder()).toEqual([
      'Entity regulatory_change',
      'Entity corporate_event',
      'Entity staleness',
      'Entity release',
    ]);
  });

  it('orders by the SMSF weights, hiding nothing', async () => {
    await withSignals('smsf', ['release', 'corporate_event', 'staleness', 'regulatory_change']);
    render(await SignalsPage());

    expect(entityOrder()).toEqual([
      'Entity regulatory_change',
      'Entity staleness',
      'Entity corporate_event',
      'Entity release',
    ]);
  });

  it('keeps the adapter\'s date order within an unlisted type', async () => {
    await withSignals('smsf', ['release', 'release', 'regulatory_change']);
    render(await SignalsPage());

    expect(entityOrder()).toEqual([
      'Entity regulatory_change',
      'Entity release',
      'Entity release',
    ]);
  });

  it('labels each change in plain words, not the raw type', async () => {
    await withSignals('smsf', ['regulatory_change', 'staleness', 'release']);
    render(await SignalsPage());

    expect(screen.getByText('Register change')).toBeInTheDocument();
    expect(screen.getByText('Attestation overdue')).toBeInTheDocument();
    expect(screen.getByText('New version')).toBeInTheDocument();
    expect(screen.queryByText(/regulatory change/i)).not.toBeInTheDocument();
  });

  it('shows what a release published, and nothing extra for other changes', async () => {
    const base = fakeClientRepositories('smsf');
    const [template] = await base.signals.list({ asOf: new Date() }, { limit: 1 });
    repositories = withEmptyReads(base, {
      signals: {
        list: async () => [
          {
            ...template!,
            id: 'r1',
            entityName: 'Sparrow Wallet',
            changeType: 'release',
            previousState: '2.5.6',
            currentState: '2.5.7',
            release: {
              prerelease: true,
              notes: { mentionsSecurity: true, mentionsBreakingChange: false, advisoryIds: ['CVE-2026-31337'] },
            },
          },
          { ...template!, id: 'r2', entityName: 'An exchange', changeType: 'regulatory_change', release: null },
        ],
      },
    });
    render(await SignalsPage());

    const facts = screen.getByRole('list', { name: 'From the release' });
    expect(facts).toHaveTextContent('Pre-release');
    expect(facts).toHaveTextContent('Release notes mention security');
    expect(facts).toHaveTextContent('Release notes name CVE-2026-31337');
    expect(screen.getByText('2.5.6')).toBeInTheDocument();
    expect(screen.getByText('2.5.7')).toBeInTheDocument();
    expect(screen.getAllByRole('list', { name: 'From the release' })).toHaveLength(1);
  });

  it('tells trustees what comes first', async () => {
    repositories = fakeClientRepositories('smsf');
    render(await SignalsPage());

    expect(screen.getByText(CLIENT_EDITIONS.smsf.copy.ledes.signals)).toBeInTheDocument();
  });
});
