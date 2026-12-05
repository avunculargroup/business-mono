import { createClient } from '@/lib/supabase/server';
import { RoutineTile } from './RoutineTile';

/** Tiles for active routines flagged show_on_dashboard that have a result to show. */
export async function DashboardRoutines() {
  const supabase = await createClient();
  const { data: dashboardRoutines } = await supabase
    .from('routines')
    .select('id, name, dashboard_title, last_run_at, last_result, timezone')
    .eq('show_on_dashboard', true)
    .eq('is_active', true)
    .not('last_result', 'is', null)
    .order('last_run_at', { ascending: false });

  return (
    <>
      {dashboardRoutines?.map((r) => (
        <RoutineTile
          key={r.id}
          routine={{
            id: r.id,
            name: r.name,
            dashboard_title: r.dashboard_title,
            last_run_at: r.last_run_at,
            last_result: r.last_result as React.ComponentProps<typeof RoutineTile>['routine']['last_result'],
            timezone: r.timezone,
          }}
        />
      ))}
    </>
  );
}
