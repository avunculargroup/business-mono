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
    await withSignals('corporate', ['security', 'registration_status', 'accounting']);
    render(await SignalsPage());

    expect(entityOrder()).toEqual([
      'Entity accounting',
      'Entity registration_status',
      'Entity security',
    ]);
  });

  it('orders by the SMSF weights, hiding nothing', async () => {
    await withSignals('smsf', ['security', 'registration_status', 'accounting']);
    render(await SignalsPage());

    expect(entityOrder()).toEqual([
      'Entity registration_status',
      'Entity security',
      'Entity accounting',
    ]);
  });
});
