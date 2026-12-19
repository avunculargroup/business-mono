import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import { PageSkeleton, type SkeletonVariant } from '@platform/ui/PageSkeleton';
import { PageHeader } from './PageHeader';
import headerStyles from './PageHeader.module.css';
import styles from './PageLoading.module.css';

interface PageLoadingProps {
  /** The page's own title, when it is fixed. Leave out for a page titled by its record. */
  title?: string;
  backHref?: string;
  backLabel?: string;
  /** Shape of the page below the header. */
  variant: SkeletonVariant;
  rows?: number;
  cards?: number;
}

/**
 * The `loading.tsx` body for a page under `app/(app)`.
 *
 * Keeps the page's real header bar, with its real title where the title is
 * fixed, so a click changes only the content area. Without it the white bar
 * vanished on every click and came back when the page landed, which moved
 * everything below it. A page titled by its record (a contact, a task) shows a
 * grey title in the same bar, and keeps its back link.
 */
export function PageLoading({ title, backHref, backLabel, variant, rows, cards }: PageLoadingProps) {
  return (
    <>
      {title ? (
        <PageHeader title={title} backHref={backHref} backLabel={backLabel} />
      ) : (
        <header className={headerStyles.header}>
          <div className={headerStyles.left}>
            {backHref && (
              <Link href={backHref} className={headerStyles.back} aria-label={backLabel ?? 'Back'}>
                <ChevronLeft size={18} strokeWidth={1.5} />
                <span>{backLabel ?? 'Back'}</span>
              </Link>
            )}
            <div className={styles.title} data-testid="loading-title" />
          </div>
        </header>
      )}
      <PageSkeleton variant={variant} hasToolbar={false} hasHeader={false} rows={rows} cards={cards} />
    </>
  );
}
