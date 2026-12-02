import { notFound } from 'next/navigation';
import { getRepositories } from '@/lib/repositories';
import { resolveReadContext } from '@platform/data-supabase';
import { PageHeader } from '@/components/app-shell/PageHeader';
import { DraftPane } from '@/components/content/DraftPane';

export default async function ContentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const repositories = await getRepositories();

  // One read. The page used to run four, three of them conditional on what the
  // first returned — a thread has segments, a social draft has feedback, a
  // LinkedIn post has a character limit.
  const item = await repositories.content.getDetail(resolveReadContext(), id);
  if (!item) notFound();

  return (
    <>
      <PageHeader title={item.title || 'Untitled'} backHref="/content" />
      {/* The editor's own action bar replaces the shell's tab bar on a phone. */}
      <div data-hide-app-nav>
        <DraftPane item={item} hrefFor={(slug) => `/content/${slug}`} />
      </div>
    </>
  );
}
