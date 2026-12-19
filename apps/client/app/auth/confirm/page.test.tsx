import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

// Rendering must never touch Supabase: a scanner's GET would spend the token.
const createClient = vi.fn();
vi.mock('@/lib/supabase/server', () => ({ createClient }));
vi.mock('@/app/actions/confirm', () => ({ confirmLink: vi.fn() }));

import ConfirmPage from './page';

async function renderPage(params: Record<string, string>) {
  render(await ConfirmPage({ searchParams: Promise.resolve(params) }));
}

describe('ConfirmPage', () => {
  it('renders a button carrying the token, and verifies nothing', async () => {
    await renderPage({ token_hash: 'h', type: 'email' });

    expect(screen.getByRole('button', { name: 'Continue to Minute' })).toBeInTheDocument();
    const hidden = document.querySelector<HTMLInputElement>('input[name="token_hash"]');
    expect(hidden?.value).toBe('h');
    expect(document.querySelector('input[name="invite"]')).toBeNull();
    expect(createClient).not.toHaveBeenCalled();
  });

  it('carries the invitation and says what the button does', async () => {
    await renderPage({ token_hash: 'h', type: 'email', invite: 'tok' });

    expect(screen.getByRole('heading', { level: 1, name: 'Accept your invitation' })).toBeInTheDocument();
    expect(document.querySelector<HTMLInputElement>('input[name="invite"]')?.value).toBe('tok');
  });

  it('offers a new link when the token is missing', async () => {
    await renderPage({});

    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByRole('link', { name: 'Send a new sign-in link' })).toHaveAttribute('href', '/login');
  });
});
