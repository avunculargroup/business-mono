import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { ClientDataContext } from '@platform/data';
import { fakeClientRepositories } from '@/test/mocks/repositories';

let repositories: ClientDataContext;
vi.mock('@/lib/repositories', async () => {
  const actual = await vi.importActual<typeof import('@/lib/repositories')>('@/lib/repositories');
  return { ...actual, requireClientRepositories: vi.fn(async () => repositories) };
});

import { CLIENT_EDITIONS } from '@/lib/client-editions';
import HowWeMakeMoneyPage from './page';

beforeEach(() => {
  repositories = fakeClientRepositories();
});

describe('HowWeMakeMoneyPage', () => {
  it.each(['corporate', 'smsf'] as const)('renders the %s edition copy', async (edition) => {
    repositories = fakeClientRepositories(edition);
    render(await HowWeMakeMoneyPage());

    const copy = CLIENT_EDITIONS[edition].copy;
    expect(screen.getByText(copy.ledes.howWeMakeMoney)).toBeInTheDocument();
    for (const section of copy.howWeMakeMoney) {
      expect(screen.getByRole('heading', { level: 2, name: section.heading })).toBeInTheDocument();
      expect(screen.getByText(section.body)).toBeInTheDocument();
    }
  });

  it('names both sources of revenue and rules out referral fees and paid placement', async () => {
    render(await HowWeMakeMoneyPage());
    const text = document.body.textContent ?? '';

    expect(text).toMatch(/subscriptions/i);
    expect(text).toMatch(/workshops, facilitation and coaching/i);
    expect(text).toMatch(/no referral fees/i);
    expect(text).toMatch(/no one pays to appear/i);
  });

  it('mentions no directory and no licensing position', async () => {
    render(await HowWeMakeMoneyPage());
    const text = document.body.textContent ?? '';

    expect(text).not.toMatch(/directory/i);
    expect(text).not.toMatch(/\bAFSL?\b|authorised representative|licensee/i);
  });

  it('links back to Account', async () => {
    render(await HowWeMakeMoneyPage());

    expect(screen.getByRole('link', { name: '← Account' })).toHaveAttribute('href', '/account');
  });
});
