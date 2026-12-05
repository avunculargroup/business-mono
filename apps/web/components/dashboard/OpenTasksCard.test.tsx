import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { createFakeSupabase, type FakeSupabaseClient } from '@/test/mocks/supabase';

let supabase: FakeSupabaseClient;
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => supabase) }));
vi.mock('@/lib/repositories', () => ({
  getPrincipal: vi.fn(async () => ({ kind: 'team', userId: 'director-1' })),
}));

import { OpenTasksCard } from './OpenTasksCard';

beforeEach(() => {
  supabase = createFakeSupabase();
});

describe('OpenTasksCard', () => {
  it("reads the principal's open tasks without its own auth call", async () => {
    supabase.__setResponse('tasks', {
      data: [{ id: 't1', slug: 'call-acme', title: 'Call Acme', priority: 'high', due_date: null, related_contact_id: null }],
      error: null,
    });

    render(await OpenTasksCard());

    const [query] = supabase.__buildersFor('tasks');
    expect(query.eq).toHaveBeenCalledWith('assigned_to', 'director-1');
    expect(query.in).toHaveBeenCalledWith('status', ['todo', 'in_progress', 'blocked']);
    expect(query.limit).toHaveBeenCalledWith(8);
    expect(supabase.auth.getUser).not.toHaveBeenCalled();
    expect(screen.getByRole('link', { name: 'Call Acme' })).toHaveAttribute('href', '/tasks/call-acme');
  });

  it('says so when there are none', async () => {
    supabase.__setResponse('tasks', { data: [], error: null });

    render(await OpenTasksCard());

    expect(screen.getByText('No open tasks')).toBeInTheDocument();
  });
});
