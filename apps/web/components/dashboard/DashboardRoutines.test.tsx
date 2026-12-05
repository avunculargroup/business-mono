import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { createFakeSupabase, type FakeSupabaseClient } from '@/test/mocks/supabase';

let supabase: FakeSupabaseClient;
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => supabase) }));
vi.mock('./RoutineTile', () => ({
  RoutineTile: ({ routine }: { routine: { name: string } }) => <div data-testid="tile">{routine.name}</div>,
}));

import { DashboardRoutines } from './DashboardRoutines';

beforeEach(() => {
  supabase = createFakeSupabase();
});

describe('DashboardRoutines', () => {
  it('reads active dashboard routines with a result and renders a tile each', async () => {
    supabase.__setResponse('routines', {
      data: [
        { id: 'r1', name: 'Morning brief', dashboard_title: null, last_run_at: null, last_result: {}, timezone: 'UTC' },
        { id: 'r2', name: 'Market report', dashboard_title: null, last_run_at: null, last_result: {}, timezone: 'UTC' },
      ],
      error: null,
    });

    render(await DashboardRoutines());

    const [query] = supabase.__buildersFor('routines');
    expect(query.eq).toHaveBeenCalledWith('show_on_dashboard', true);
    expect(query.eq).toHaveBeenCalledWith('is_active', true);
    expect(query.not).toHaveBeenCalledWith('last_result', 'is', null);
    expect(screen.getAllByTestId('tile').map((t) => t.textContent)).toEqual(['Morning brief', 'Market report']);
  });
});
