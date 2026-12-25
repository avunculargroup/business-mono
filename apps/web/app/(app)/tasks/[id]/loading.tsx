import { PageLoading } from '@/components/app-shell/PageLoading';

export default function Loading() {
  return <PageLoading backHref="/tasks" backLabel="Back to tasks" variant="detail" />;
}
