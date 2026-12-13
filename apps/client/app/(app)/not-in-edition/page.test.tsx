import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { ClientDataContext } from '@platform/data';
import { fakeClientRepositories } from '@/test/mocks/repositories';

let repositories: ClientDataContext;
vi.mock('@/lib/repositories', async () => {
  const actual = await vi.importActual<typeof import('@/lib/repositories')>('@/lib/repositories');
  return { ...actual, requireClientRepositories: vi.fn(async () => repositories) };
});

import { CLIENT_EDITIONS } from '@/lib/client-editions';
import NotInEditionPage from './page';

describe('NotInEditionPage', () => {
  it.each(['corporate', 'smsf'] as const)(
    'says so in the %s edition and offers a way on',
    async (edition) => {
      repositories = fakeClientRepositories(edition);
      render(await NotInEditionPage());

      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Not in this edition');
      expect(document.body.textContent).toContain(CLIENT_EDITIONS[edition].copy.ledes.notInEdition);
      expect(screen.getByRole('link', { name: 'The Brief' })).toHaveAttribute('href', '/');
      expect(screen.getByRole('link', { name: 'Reference' })).toHaveAttribute('href', '/reference');
    },
  );

  it('names no other edition', async () => {
    repositories = fakeClientRepositories('smsf');
    render(await NotInEditionPage());

    expect(document.body.textContent).not.toMatch(/corporate|SMSF|trustee|board/i);
  });
});
