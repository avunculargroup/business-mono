import { PageLoading } from '@/components/app-shell/PageLoading';

export default function Loading() {
  return <PageLoading title="Podcast library" backHref="/news/podcasts" backLabel="Podcast ingestion" variant="cards" />;
}
