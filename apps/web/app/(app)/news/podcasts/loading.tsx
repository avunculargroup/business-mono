import { PageLoading } from '@/components/app-shell/PageLoading';

export default function Loading() {
  return <PageLoading title="Podcast ingestion" variant="feed" cards={4} />;
}
