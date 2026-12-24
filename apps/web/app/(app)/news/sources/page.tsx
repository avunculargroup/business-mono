import { createClient } from '@/lib/supabase/server';
import { PageHeader } from '@/components/app-shell/PageHeader';
import { NewsSourcesClient, type SourceStats } from './NewsSourcesClient';
import { ReportWatchHealth } from './ReportWatchHealth';
import { PaywalledDomains, type PaywalledDomainRow } from './PaywalledDomains';
import { PublisherVetting, type PublisherRow, type QueueRow } from './PublisherVetting';
import { RESEARCH_INBOUND_DOMAIN } from '@/lib/news/emailSource';
import type { NewsSourceRecord, ReportWatchHealthRow } from '@platform/shared';

export default async function NewsSourcesPage() {
  const supabase = await createClient();

  const [
    { data: sources },
    { data: episodes },
    { data: health },
    { data: paywalled },
    { data: queue },
    { data: publishers },
  ] = await Promise.all([
    // A source bound to a research company discovers that company's filings
    // for /research, never for the feed, and this form cannot edit its
    // binding. It still appears in the health panel below.
    supabase
      .from('news_sources')
      .select('*')
      .is('research_company_id', null)
      .order('name', { ascending: true }),
    // Per-source episode + transcript-coverage counts for the feed list. Small
    // data set (pre-revenue), so aggregate in JS rather than via an RPC.
    supabase.from('podcast_episodes').select('source_id, transcript_status'),
    // The view already sorts worst-first and filters to report_watch sources.
    // It returns nothing until the first report watch is configured, and the
    // panel renders nothing on an empty list.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (supabase.from('v_report_watch_health' as any).select('*') as any),
    supabase.from('paywalled_domains').select('id, domain').order('domain', { ascending: true }),
    // Sites with regular stories and no vetted publisher, busiest first.
    supabase.from('v_publisher_queue').select('host, items_30d, strong_30d, brief_drops').limit(40),
    supabase
      .from('publishers')
      .select('id, name, status, publisher_domains(host)')
      .order('name', { ascending: true }),
  ]);

  const stats: Record<string, SourceStats> = {};
  for (const ep of episodes ?? []) {
    const id = (ep as { source_id: string | null }).source_id;
    if (!id) continue;
    const row = (stats[id] ??= { episodes: 0, available: 0 });
    row.episodes += 1;
    if ((ep as { transcript_status: string }).transcript_status === 'available') row.available += 1;
  }

  return (
    <>
      <PageHeader title="News sources" />
      <ReportWatchHealth rows={(health ?? []) as unknown as ReportWatchHealthRow[]} />
      <NewsSourcesClient
        initialSources={(sources ?? []) as unknown as NewsSourceRecord[]}
        stats={stats}
        inboundDomain={RESEARCH_INBOUND_DOMAIN}
      />
      <PublisherVetting
        initialQueue={(queue ?? []).map(
          (q): QueueRow => ({
            host: q.host ?? '',
            items30d: Number(q.items_30d ?? 0),
            strong30d: Number(q.strong_30d ?? 0),
            briefDrops: Number(q.brief_drops ?? 0),
          }),
        )}
        initialPublishers={(publishers ?? []).map(
          (p): PublisherRow => ({
            id: p.id,
            name: p.name,
            status: p.status as PublisherRow['status'],
            hosts: (p.publisher_domains ?? []).map((d) => d.host).sort(),
          }),
        )}
      />
      <PaywalledDomains initialDomains={(paywalled ?? []) as PaywalledDomainRow[]} />
    </>
  );
}
