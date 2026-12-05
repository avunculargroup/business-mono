import { PageSkeleton } from '@platform/ui/PageSkeleton';

// The fallback for every route under (app) without a loading.tsx of its own.
// Without one, Next.js will not prefetch a dynamic route, so a click looks dead
// until the whole RSC payload lands.
export default function Loading() {
  return <PageSkeleton />;
}
