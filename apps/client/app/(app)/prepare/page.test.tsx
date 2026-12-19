import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { ClientDataContext } from '@platform/data';
import { fakeClientRepositories } from '@/test/mocks/repositories';

let repositories: ClientDataContext;
vi.mock('@/lib/repositories', async () => {
  const actual = await vi.importActual<typeof import('@/lib/repositories')>('@/lib/repositories');
  return { ...actual, requireClientRepositories: vi.fn(async () => repositories) };
});

// Packs live on the device; the server page's job is the templates.
vi.mock('./LocalPacks', () => ({ LocalPacks: () => null }));

import { CLIENT_EDITIONS } from '@/lib/client-editions';
import PreparePage from './page';

beforeEach(() => {
  repositories = fakeClientRepositories();
});

describe('PreparePage', () => {
  it('takes its lede from the edition config', async () => {
    render(await PreparePage());

    expect(screen.getByText(CLIENT_EDITIONS.corporate.copy.ledes.prepare)).toBeInTheDocument();
  });

  it('asks for the templates of the subscriber’s edition', async () => {
    repositories = fakeClientRepositories('smsf');
    const templates = vi.spyOn(repositories.prepare, 'templates');
    render(await PreparePage());

    expect(templates).toHaveBeenCalledWith(expect.anything(), 'smsf');
  });
});
