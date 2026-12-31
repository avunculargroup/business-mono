import { createClient } from '@/lib/supabase/server';
import { PageHeader } from '@/components/app-shell/PageHeader';
import { isAwaitingReview, isLive, sortAwaiting, sortQueue, type ReviewableRow } from '@/lib/compliance/queue';
import {
  documentReadiness,
  profileFieldsUsedBy,
  type ProfileField,
} from '@/lib/compliance/documents';
import { blastRadius } from '@/lib/clients/operations';
import { ReviewQueue, type QueueItem } from './ReviewQueue';
import { CompanyProfileForm } from './CompanyProfileForm';
import { DocumentList, type DocumentRow } from './DocumentList';
import { LibrarySections, type LibrarySectionRow } from './LibrarySections';
import { toDraftChecks } from '@/lib/compliance/draftChecks';
import { GlossaryEntries, type GlossaryEntryRow } from './GlossaryEntries';
import { LawEntries, type LawEntryRow } from './LawEntries';
import type { LibraryPreviewEntry, ReportPreviewEntry } from './GlossaryPreview';
import styles from './compliance.module.css';

/**
 * The Lex approval queue for Minute.
 *
 * Two tables gate what a paying subscriber can see — `prepare_templates` and
 * `client_library_entries` — and both carry a CHECK constraint saying nothing
 * goes live without a named reviewer. Until this page existed the only way to
 * satisfy those constraints was an UPDATE written by hand into a migration
 * header, which is a workable answer once and an unworkable one every quarter.
 *
 * It also carries the company profile and the compliance documents, which are
 * a different act from a review — publishing a Service Statement is not signing
 * one off — but the same job: the things that have to be true before a
 * subscriber can use Minute. Keeping them on one page means the profile field
 * that blocks the gate is next to the document it blocks.
 *
 * Everything ships as a draft, so on first load this page is the whole backlog.
 */
export const dynamic = 'force-dynamic';

type TemplateRow = {
  id: string;
  slug: string;
  title: string;
  status: string;
  version: string;
  artefact_type: string;
  client_type: string;
  body: string;
  lex_reviewed_at: string | null;
  review_due_date: string | null;
};

type LibraryRow = {
  id: string;
  section_id: string;
  slug: string;
  title: string;
  body: string;
  status: string;
  lex_reviewed_at: string | null;
  review_due_date: string | null;
  lex_verdict: unknown;
  copy_flags: unknown;
  draft_sources: unknown;
  regulatory_references: string[] | null;
};

type LibraryBriefRecord = {
  id: string;
  section_id: string;
  title: string;
  status: string;
  error: string | null;
  created_at: string;
};

type GlossaryRecord = {
  id: string;
  slug: string;
  term: string;
  category: string;
  summary: string;
  body: string;
  related_slugs: string[] | null;
  status: string;
  aliases: string[] | null;
  metric_keys: string[] | null;
  lex_reviewed_at: string | null;
  review_due_date: string | null;
};

type GlossaryLinkRecord = {
  id: string;
  entry_id: string;
  kind: string;
  title: string;
  url: string;
  source_name: string;
  length_note: string | null;
  status: string;
  checked_at: string | null;
  sort_order: number;
};

type LawRecord = {
  id: string;
  slug: string;
  kind: LawEntryRow['kind'];
  title: string;
  citation: string;
  body: string;
  standing: string;
  standing_note: string | null;
  standing_checked_at: string | null;
  standing_check_due: string | null;
  client_type: string;
  status: string;
  lex_reviewed_at: string | null;
  review_due_date: string | null;
};

type LawSourceRecord = {
  id: string;
  entry_id: string;
  title: string;
  url: string;
  source_name: string;
  is_primary: boolean;
  sort_order: number;
};

type ReportRecord = {
  id: string;
  slug: string;
  title: string;
  publisher_name: string;
  report_kind: string;
  published_on: string | null;
  source_url: string;
  summary: string;
  key_points: string[] | null;
  status: string;
  lex_reviewed_at: string | null;
  review_due_date: string | null;
  lex_verdict: unknown;
  copy_flags: unknown;
};

type LibrarySectionRecord = {
  id: string;
  key: string;
  title: string;
  client_type: string;
  sort_order: number;
};

function toReviewable(
  row: Pick<TemplateRow, 'id' | 'slug' | 'title' | 'status' | 'lex_reviewed_at' | 'review_due_date'>,
): ReviewableRow {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    status: row.status,
    lexReviewedAt: row.lex_reviewed_at,
    reviewDueDate: row.review_due_date,
  };
}

export default async function CompliancePage() {
  const supabase = await createClient();

  // Two round-trips rather than one embedded select: the tables are unrelated,
  // and the bridge types carry no PostgREST relationship metadata to join on.
  const [
    templates,
    library,
    librarySections,
    documents,
    generations,
    profileRow,
    glossary,
    glossaryLinks,
    law,
    lawSources,
    libraryBriefs,
    reports,
  ] = await Promise.all([
    supabase
      .from('prepare_templates')
      .select(
        'id, slug, title, status, version, artefact_type, client_type, body, lex_reviewed_at, review_due_date',
      ),
    supabase
      .from('client_library_entries')
      .select(
        'id, section_id, slug, title, body, status, lex_reviewed_at, review_due_date, lex_verdict, copy_flags, draft_sources, regulatory_references',
      ),
    supabase
      .from('client_library_sections')
      .select('id, key, title, client_type, sort_order'),
    supabase
      .from('compliance_documents')
      .select('id, doc_type, title, version, body, status, effective_from'),
    // Blast radius. `prepare_generations` exists, in its own comment, so that
    // "if a template is later found to be wrong, this answers who received
    // it" — and nothing read it until now, so the question could not be asked.
    supabase
      .from('prepare_generations')
      .select('account_id, template_id, template_version, event, generated_at'),
    supabase
      .from('company_profile')
      .select(
        'legal_name, trading_name, abn, acn, registered_address, registered_state, registered_postcode, public_phone, public_email, public_website, complaints_contact, complaints_email, complaints_phone, privacy_policy_url',
      )
      .maybeSingle(),
    supabase
      .from('client_glossary_entries')
      .select(
        'id, slug, term, category, summary, body, related_slugs, status, aliases, metric_keys, lex_reviewed_at, review_due_date',
      ),
    supabase
      .from('client_glossary_links')
      .select('id, entry_id, kind, title, url, source_name, length_note, status, checked_at, sort_order'),
    supabase
      .from('client_law_entries')
      .select(
        'id, slug, kind, title, citation, body, standing, standing_note, standing_checked_at, standing_check_due, client_type, status, lex_reviewed_at, review_due_date',
      ),
    supabase
      .from('client_law_sources')
      .select('id, entry_id, title, url, source_name, is_primary, sort_order'),
    // Drafted briefs are already in the queue as entries, so only the ones
    // still on their way, or stuck, are read.
    supabase
      .from('client_library_briefs')
      .select('id, section_id, title, status, error, created_at')
      .in('status', ['pending', 'drafting', 'failed']),
    // Reports the draft step wrote, each waiting for a founder.
    supabase
      .from('client_reports')
      .select(
        'id, slug, title, publisher_name, report_kind, published_on, source_url, summary, key_points, status, lex_reviewed_at, review_due_date, lex_verdict, copy_flags',
      ),
  ]);

  const generationRows = ((generations.data ?? []) as Array<{
    account_id: string;
    template_id: string;
    template_version: string;
    event: string;
    generated_at: string;
  }>).map((row) => ({
    accountId: row.account_id,
    templateId: row.template_id,
    templateVersion: row.template_version,
    event: row.event,
    generatedAt: row.generated_at,
  }));

  const templateRows = (templates.data ?? []) as TemplateRow[];
  const libraryRows = (library.data ?? []) as LibraryRow[];
  const glossaryRows = ((glossary.data ?? []) as GlossaryRecord[]).sort((a, b) =>
    a.term.localeCompare(b.term),
  );
  const glossaryLinkRows = ((glossaryLinks.data ?? []) as GlossaryLinkRecord[]).sort(
    (a, b) => a.sort_order - b.sort_order,
  );

  const lawRows = ((law.data ?? []) as LawRecord[]).sort(
    (a, b) => a.kind.localeCompare(b.kind) || a.title.localeCompare(b.title),
  );
  const lawSourceRows = ((lawSources.data ?? []) as LawSourceRecord[]).sort(
    (a, b) => Number(b.is_primary) - Number(a.is_primary) || a.sort_order - b.sort_order,
  );

  const reportRows = ((reports.data ?? []) as ReportRecord[]).sort((a, b) =>
    a.title.localeCompare(b.title),
  );

  // The live version of each template slug, so a draft of the next version can
  // say which one publishing it replaces.
  const liveVersionBySlug = new Map(
    templateRows.filter((row) => row.status === 'active').map((row) => [row.slug, row.version]),
  );

  const items: QueueItem[] = [
    ...templateRows.map((row) => ({
      ...toReviewable(row),
      kind: 'template' as const,
      detail: `${row.artefact_type.replace(/_/g, ' ')} · ${row.client_type} · v${row.version}`,
      body: row.body,
      version: row.version,
      // Scoped to this version, not the slug: a recall is of specific text, and
      // counting every version would send someone chasing packs built from
      // wording that was never in question.
      reach: blastRadius(generationRows, row.id, row.version),
      replacesVersion:
        row.status !== 'active' && liveVersionBySlug.get(row.slug) !== row.version
          ? liveVersionBySlug.get(row.slug)
          : undefined,
    })),
    ...libraryRows.map((row) => ({
      ...toReviewable(row),
      kind: 'library' as const,
      detail: 'Library entry',
      body: row.body,
      checks: toDraftChecks(row),
    })),
    ...glossaryRows.map((row) => ({
      ...toReviewable({ ...row, title: row.term }),
      kind: 'glossary' as const,
      detail: 'Glossary entry',
      body: row.body,
    })),
    ...lawRows.map((row) => ({
      ...toReviewable(row),
      kind: 'law' as const,
      detail: `Law and rulings · ${row.citation}`,
      body: row.body,
    })),
    // No body: the summary is read in its preview, and a report is not edited
    // here. One that reads wrong is left unpublished.
    ...reportRows.map((row) => ({
      ...toReviewable(row),
      kind: 'report' as const,
      detail: `Report · ${row.publisher_name}`,
      checks: toDraftChecks({ lex_verdict: row.lex_verdict, copy_flags: row.copy_flags }),
    })),
  ];

  const reportPreviews: Record<string, ReportPreviewEntry> = Object.fromEntries(
    reportRows.map((row) => [
      row.id,
      {
        title: row.title,
        publisherName: row.publisher_name,
        kind: row.report_kind,
        publishedOn: row.published_on,
        sourceUrl: row.source_url,
        summary: row.summary,
        keyPoints: row.key_points ?? [],
      },
    ]),
  );

  const lawEntries: LawEntryRow[] = lawRows.map((row) => ({
    id: row.id,
    slug: row.slug,
    kind: row.kind,
    title: row.title,
    citation: row.citation,
    standing: row.standing,
    standingNote: row.standing_note,
    standingCheckedAt: row.standing_checked_at,
    standingCheckDue: row.standing_check_due,
    clientType: row.client_type,
    status: row.status,
    sources: lawSourceRows
      .filter((source) => source.entry_id === row.id)
      .map((source) => ({
        id: source.id,
        title: source.title,
        url: source.url,
        sourceName: source.source_name,
        isPrimary: source.is_primary,
      })),
  }));

  const glossaryBySlug = new Map(glossaryRows.map((row) => [row.slug, row]));
  const glossaryEntries: GlossaryEntryRow[] = glossaryRows.map((row) => ({
    id: row.id,
    slug: row.slug,
    term: row.term,
    category: row.category,
    summary: row.summary ?? '',
    body: row.body ?? '',
    related: (row.related_slugs ?? []).map((slug) => {
      const other = glossaryBySlug.get(slug);
      return { slug, term: other?.term ?? null, status: other?.status ?? null };
    }),
    status: row.status,
    aliases: row.aliases ?? [],
    metricKeys: row.metric_keys ?? [],
    links: glossaryLinkRows
      .filter((link) => link.entry_id === row.id)
      .map((link) => ({
        id: link.id,
        kind: link.kind,
        title: link.title,
        url: link.url,
        sourceName: link.source_name,
        lengthNote: link.length_note,
        status: link.status,
        checkedAt: link.checked_at,
      })),
  }));

  // Sections carry their entries, sorted the way the client app orders them:
  // by sort_order then title. Not a ranking — a stable sequence, so the page
  // does not shuffle between renders.
  const sectionRows: LibrarySectionRow[] = ((librarySections.data ?? []) as LibrarySectionRecord[])
    .sort((a, b) => a.sort_order - b.sort_order || a.title.localeCompare(b.title))
    .map((section) => ({
      id: section.id,
      key: section.key,
      title: section.title,
      clientType: section.client_type,
      entries: libraryRows
        .filter((entry) => entry.section_id === section.id)
        .map((entry) => ({
          id: entry.id,
          slug: entry.slug,
          title: entry.title,
          status: entry.status,
        })),
      briefs: ((libraryBriefs.data ?? []) as LibraryBriefRecord[])
        .filter((brief) => brief.section_id === section.id)
        .sort((a, b) => a.created_at.localeCompare(b.created_at))
        .map((brief) => ({
          id: brief.id,
          title: brief.title,
          status: brief.status,
          error: brief.error,
        })),
    }));

  const awaiting = sortAwaiting(items.filter(isAwaitingReview));

  // Each library entry as a subscriber reads it, so the queue can open it.
  const sectionTitles = new Map(sectionRows.map((section) => [section.id, section.title]));
  const libraryPreviews: Record<string, LibraryPreviewEntry> = Object.fromEntries(
    libraryRows.map((row) => [
      row.id,
      {
        sectionTitle: sectionTitles.get(row.section_id) ?? 'Library',
        title: row.title,
        body: row.body ?? '',
        references: row.regulatory_references ?? [],
      },
    ]),
  );
  const live = sortQueue(items.filter((item) => isLive(item, item.kind)));

  // A read that failed and a table that is empty look identical downstream, and
  // on this page the difference matters: an empty queue reads as "nothing to
  // review" and would be wrong. The migrations are unapplied, so this is the
  // expected state today rather than an outage.
  const readError =
    templates.error?.message
    ?? library.error?.message
    ?? documents.error?.message
    ?? librarySections.error?.message
    ?? glossary.error?.message
    ?? glossaryLinks.error?.message
    ?? law.error?.message
    ?? lawSources.error?.message
    ?? libraryBriefs.error?.message
    ?? reports.error?.message
    ?? profileRow.error?.message
    ?? null;


  const profile = (profileRow.data ?? null) as Partial<
    Record<ProfileField, string | null>
  > | null;

  // Resolved on the server, against the live profile, so the page shows what a
  // subscriber would actually get rather than what the body says before
  // substitution.
  const today = new Date().toISOString().slice(0, 10);

  const documentRows: DocumentRow[] = ((documents.data ?? []) as Array<{
    id: string;
    doc_type: string;
    title: string;
    version: string;
    body: string;
    status: string;
    effective_from: string | null;
  }>)
    .map((row) => {
      const readiness = documentReadiness(
        { body: row.body, version: row.version, effectiveFrom: row.effective_from },
        profile,
        today,
      );

      return {
        id: row.id,
        docType: row.doc_type,
        title: row.title,
        version: row.version,
        status: row.status,
        effectiveFrom: row.effective_from,
        ready: readiness.ready,
        missing: readiness.missing,
        body: readiness.body,
        rawBody: row.body,
      };
    })
    .sort(
      (a, b) => a.docType.localeCompare(b.docType) || a.version.localeCompare(b.version),
    );

  // Which profile fields matter is a property of the statement, not a constant:
  // telling someone the terms of service are blocked on a complaints phone
  // number no document mentions would be a lie.
  const statementBodies = documentRows.length > 0
    ? ((documents.data ?? []) as Array<{ doc_type: string; body: string }>)
        .filter((row) => row.doc_type === 'service_statement')
        .map((row) => row.body)
    : [];
  const usedByStatement = [
    ...new Set(statementBodies.flatMap((body) => profileFieldsUsedBy(body))),
  ];

  return (
    <>
      <PageHeader title="Compliance review" />
      <div className={styles.container}>
        <p className={styles.intro}>
          Templates and library entries reach a Minute subscriber only once someone has read them
          and said so. Recording a review here publishes what was reviewed and sets the date it
          should be read again.
        </p>

        {readError && (
          <p className={styles.readError} role="status">
            Could not read the review tables ({readError}). The client-app migrations have not been
            applied yet, so this is expected until they are — but it means the Review tab is not
            evidence that there is nothing to review.
          </p>
        )}

        <ReviewQueue
          awaiting={awaiting}
          live={live}
          glossary={Object.fromEntries(glossaryEntries.map((entry) => [entry.id, entry]))}
          library={libraryPreviews}
          reports={reportPreviews}
          law={Object.fromEntries(lawEntries.map((entry) => [entry.id, entry]))}
        >
          <section className={styles.section}>
            <h2 className={styles.sectionTitle}>Company profile</h2>
            <p className={styles.sectionLede}>
              The Service Statement resolves these at render. One blank field it uses and the gate
              serves &ldquo;not available&rdquo; rather than the document, so this is a
              prerequisite for anyone logging in rather than a settings page.
            </p>
            <CompanyProfileForm initial={profile} usedBy={usedByStatement} />
          </section>

          <section className={styles.section}>
            <h2 className={styles.sectionTitle}>Compliance documents</h2>
            <p className={styles.sectionLede}>
              Bodies come from migrations and are not edited here. Publishing supersedes the live
              version of the same type in one transaction, so there is never a moment with none.
            </p>
            <DocumentList documents={documentRows} />
          </section>

          <section className={styles.section}>
            <h2 className={styles.sectionTitle}>Library</h2>
            <p className={styles.sectionLede}>
              The reference layer a subscriber reads when a term needs explaining. `/library` shows
              sections that have at least one entry, so an empty section is invisible rather than
              empty. Entries publish through the Review tab.
            </p>
            <LibrarySections sections={sectionRows} />
          </section>

          <section className={styles.section}>
            <h2 className={styles.sectionTitle}>Glossary</h2>
            <p className={styles.sectionLede}>
              Terms the Brief links to from the end of each section. Entries publish through the
              Review tab. Each explainer link needs approving here before a subscriber sees
              it, and an article only from a publisher you have approved.
            </p>
            <GlossaryEntries entries={glossaryEntries} />
          </section>

          <section className={styles.section}>
            <h2 className={styles.sectionTitle}>Law and rulings</h2>
            <p className={styles.sectionLede}>
              Legislation, ATO rulings and court decisions, added by hand. Each needs a primary source
              on an official site before it can publish, and publishes through the Review tab.
              Check the standing every 90 days, or sooner when an appeal is running.
            </p>
            <LawEntries entries={lawEntries} today={new Date().toISOString().slice(0, 10)} />
          </section>
        </ReviewQueue>
      </div>
    </>
  );
}
