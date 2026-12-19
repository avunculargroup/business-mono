import { PageLoading } from '@/components/app-shell/PageLoading';

export default function Loading() {
  return <PageLoading title="Ask the library" backHref="/news/podcasts" backLabel="Podcast ingestion" variant="form" rows={1} />;
}
