import { PageLoading } from '@/components/app-shell/PageLoading';

export default function Loading() {
  return <PageLoading title="Collection" backHref="/news/podcasts/collections" backLabel="Collections" variant="detail" />;
}
