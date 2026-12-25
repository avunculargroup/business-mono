import { PageLoading } from '@/components/app-shell/PageLoading';

export default function Loading() {
  return <PageLoading backHref="/news" backLabel="News feed" variant="article" />;
}
