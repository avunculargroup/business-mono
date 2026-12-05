import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getPrincipal, getRepositories } from '@/lib/repositories';
import { resolveReadContext } from '@platform/data-supabase';
import { UserProvider } from '@/providers/UserProvider';
import { RepositoryProvider } from '@/providers/RepositoryProvider';
import { ToastProvider } from '@platform/ui/ToastProvider';
import { AppShell } from '@/components/app-shell/AppShell';
import { Toast } from '@platform/ui/Toast';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // The gate goes through getPrincipal, which is cache()-wrapped, so this and
  // every page and repository bundle under it share one auth round trip.
  const [supabase, principal] = await Promise.all([createClient(), getPrincipal()]);

  if (!principal) {
    redirect('/login');
  }

  const repositories = await getRepositories();

  // Started, not awaited: the shell paints without the approvals badge, and the
  // Sidebar fills it in when the count lands. Only the member row gates render.
  const pendingCount = repositories.agentActivity.countPending(resolveReadContext());

  const { data: member } = await supabase
    .from('team_members')
    .select('*')
    .eq('id', principal.userId)
    .single();

  if (!member) {
    redirect('/login');
  }

  return (
    <UserProvider user={member}>
      <RepositoryProvider principal={principal}>
        <ToastProvider>
          <AppShell pendingCount={pendingCount}>
            {children}
          </AppShell>
          <Toast />
        </ToastProvider>
      </RepositoryProvider>
    </UserProvider>
  );
}
