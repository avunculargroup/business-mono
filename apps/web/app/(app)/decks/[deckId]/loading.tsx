import { PageSkeleton } from '@platform/ui/PageSkeleton';

// The editor and the presenter draw their own toolbar rather than PageHeader,
// so the placeholder header stands in for it.
export default function Loading() {
  return <PageSkeleton variant="detail" />;
}
