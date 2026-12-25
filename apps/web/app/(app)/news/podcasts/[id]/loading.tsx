import { PageLoading } from '@/components/app-shell/PageLoading';

export default function Loading() {
  return <PageLoading title="Episode" backHref="/news/podcasts" backLabel="Podcast ingestion" variant="article" />;
}
