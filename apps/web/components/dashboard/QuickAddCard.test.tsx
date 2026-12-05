import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { createFakeSupabase, type FakeSupabaseClient } from '@/test/mocks/supabase';

let supabase: FakeSupabaseClient;
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => supabase) }));
vi.mock('@/lib/referenceData', () => ({
  getCompanyOptions: vi.fn(async () => [{ id: 'c1', name: 'Acme' }]),
  getTeamMemberOptions: vi.fn(async () => [{ id: 'm1', full_name: 'Ada' }]),
}));
// QuickAdd is the interactive client child; stub it and assert what it is handed.
vi.mock('./QuickAdd', () => ({
  QuickAdd: (props: Record<string, unknown[]>) => (
    <div data-testid="quick-add">
      {Object.entries(props).map(([k, v]) => `${k}:${v.length}`).join(' ')}
    </div>
  ),
}));

import { QuickAddCard } from './QuickAddCard';

beforeEach(() => {
  supabase = createFakeSupabase();
});

describe('QuickAddCard', () => {
  it('loads the four picklists and hands them to QuickAdd', async () => {
    supabase.__setResponse('projects', { data: [{ id: 'p1', name: 'P' }], error: null });
    supabase.__setResponse('contacts', { data: [{ id: 'k1' }, { id: 'k2' }], error: null });

    render(await QuickAddCard());

    expect(supabase.__buildersFor('projects')[0].eq).toHaveBeenCalledWith('status', 'active');
    expect(supabase.__buildersFor('contacts')[0].limit).toHaveBeenCalledWith(100);
    expect(screen.getByTestId('quick-add')).toHaveTextContent(
      'companies:1 teamMembers:1 projects:1 contacts:2',
    );
  });
});
