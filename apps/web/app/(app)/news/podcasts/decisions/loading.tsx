import { PageLoading } from '@/components/app-shell/PageLoading';

export default function Loading() {
  return <PageLoading title="Needs a decision" backHref="/news/podcasts" backLabel="Podcast ingestion" variant="feed" />;
}
