import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import type { ClientDataContext } from '@platform/data';
import { fakeClientRepositories, withEmptyReads } from '@/test/mocks/repositories';

let repositories: ClientDataContext;
vi.mock('@/lib/repositories', async () => {
  const actual = await vi.importActual<typeof import('@/lib/repositories')>('@/lib/repositories');
  return { ...actual, requireClientRepositories: vi.fn(async () => repositories) };
});

import { CLIENT_EDITIONS } from '@/lib/client-editions';
import ReferencePage from './page';

beforeEach(() => {
  repositories = fakeClientRepositories();
});

describe('ReferencePage', () => {
  it('renders the three groups and the eight sections', async () => {
    render(await ReferencePage());

    for (const group of ['Markets', 'Precedent', 'Terms']) {
      expect(screen.getByRole('heading', { level: 2, name: group })).toBeInTheDocument();
    }
    for (const [label, href] of [
      ['Editions', '/editions'],
      ['Indicators', '/indicators'],
      ['Signals', '/signals'],
      ['Reports', '/reports'],
      ['Register', '/register'],
      ['Library', '/library'],
      ['Law and rulings', '/law'],
      ['Glossary', '/glossary'],
    ]) {
      expect(screen.getByRole('link', { name: new RegExp(`^${label}`) })).toHaveAttribute(
        'href',
        href,
      );
    }
    expect(screen.queryByRole('heading', { name: 'Ecosystem' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^Directory/ })).not.toBeInTheDocument();
  });

  it('takes its lede, captions and descriptions from the edition config', async () => {
    render(await ReferencePage());

    const { copy } = CLIENT_EDITIONS.corporate;
    expect(screen.getByText(copy.ledes.reference)).toBeInTheDocument();
    expect(screen.getByText(copy.referenceCaptions.markets)).toBeInTheDocument();
    expect(screen.getByText(copy.referenceDescriptions.register!)).toBeInTheDocument();
  });

  it('leaves the Register out of the SMSF edition, and does not read it', async () => {
    const list = vi.fn(async () => []);
    repositories = withEmptyReads(fakeClientRepositories('smsf'), { register: { list } });

    render(await ReferencePage());

    expect(screen.queryByRole('link', { name: /^Register/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Library/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Law and rulings/ })).toBeInTheDocument();
    expect(list).not.toHaveBeenCalled();
  });

  it('puts each section under its group', async () => {
    render(await ReferencePage());

    const precedent = screen.getByRole('region', { name: 'Precedent' });
    expect(within(precedent).getAllByRole('link')).toHaveLength(3);
    expect(within(precedent).getByRole('link', { name: /^Register/ })).toBeInTheDocument();
  });

  it('shows counts where a read gives them', async () => {
    render(await ReferencePage());

    expect(screen.getByText('2 indicators')).toBeInTheDocument();
    expect(screen.getByText(/^\d+ records?$/)).toBeInTheDocument();
    // The archive's total, read from a one-row page.
    expect(screen.getByText('2 editions')).toBeInTheDocument();
  });

  it('hides a meta whose read fails, and still renders the page', async () => {
    repositories = withEmptyReads(fakeClientRepositories(), {
      register: {
        list: async () => {
          throw new Error('register unavailable');
        },
      },
    });

    render(await ReferencePage());

    expect(screen.queryByText(/records?$/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Register/ })).toBeInTheDocument();
    expect(screen.getByText('2 indicators')).toBeInTheDocument();
  });

  it('shows no meta rather than a zero for an empty read', async () => {
    repositories = withEmptyReads(fakeClientRepositories(), {
      signals: { list: async () => [] },
    });

    render(await ReferencePage());

    expect(screen.queryByText(/this week$/)).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/\b0 /);
  });

  it('offers nothing that does not exist yet', async () => {
    render(await ReferencePage());

    expect(document.body.textContent).not.toMatch(/Media|Papers/);
  });
});
