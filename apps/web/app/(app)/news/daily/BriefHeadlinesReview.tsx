'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Button } from '@platform/ui/Button';
import { ConfirmDialog } from '@platform/ui/ConfirmDialog';
import { useToast } from '@platform/ui/ToastProvider';
import { NEWS_CATEGORY_LABELS, type NewsCategory } from '@platform/shared';
import {
  publishBriefEdition,
  reinstateBriefHeadline,
  withdrawBriefEdition,
  withdrawBriefHeadline,
} from '@/app/actions/briefHeadlines';
import type { BriefEdition, EditionReview } from './briefEdition';
import styles from './BriefHeadlinesReview.module.css';

// Why a candidate never reached Lex, in a founder's words.
export const ELIGIBILITY_LABELS: Record<string, string> = {
  podcast: 'Podcast episode',
  email_issue: 'Newsletter issue',
  unresolved_link: 'Link could not be resolved',
  bad_title: 'Unusable title',
  unvetted_publisher: 'Publisher not vetted yet',
  ignored_publisher: 'Publisher ignored',
  archived: 'Archived',
  no_category: 'No category',
};

const CLASS_LABELS: Record<string, string> = {
  valuation_adjacent: 'Talks about price or valuation',
  advice_adjacent: 'Reads like advice',
  solvency_adjacent: 'About a firm’s solvency',
};

const STATUS_LABELS: Record<BriefEdition['status'], string> = {
  pending: 'Waiting for you',
  published: 'Live in Minute',
  empty: 'Live, no headlines',
  withdrawn: 'Withdrawn',
};

interface Props {
  edition: BriefEdition | null;
  today: string;
}

function dateLabel(iso: string): string {
  return new Date(`${iso}T00:00:00`).toLocaleDateString('en-AU', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

/**
 * Today's "In the news" for Minute subscribers, as Lex left it. In review mode
 * an edition waits here until a founder publishes it.
 */
export function BriefHeadlinesReview({ edition: initial, today }: Props) {
  const [edition, setEdition] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const { success, error } = useToast();

  if (!edition) {
    return (
      <section className={styles.panel} aria-labelledby="brief-headlines">
        <h2 id="brief-headlines" className={styles.title}>
          Minute headlines
        </h2>
        <p className={styles.intro}>No edition yet. The first one starts after the next daily curation run.</p>
      </section>
    );
  }

  const isToday = edition.editionDate === today;
  const live = edition.status === 'published' || edition.status === 'empty';
  const passing = edition.reviews.filter((r) => r.verdict === 'neutral' || r.verdict === 'reinstated');
  const withheld = edition.reviews.filter((r) => r.verdict === 'withheld');
  const dropped = edition.reviews.filter((r) => r.verdict === 'dropped');
  const liveHeadlines = edition.headlines.filter((h) => !h.withdrawn);

  const run = async (key: string, fn: () => Promise<{ error: string } | { success: true }>, done: string) => {
    setBusy(key);
    const result = await fn();
    setBusy(null);
    if ('error' in result) {
      error(result.error);
      return false;
    }
    success(done);
    return true;
  };

  const handlePublish = async () => {
    setBusy('publish');
    const result = await publishBriefEdition(edition.id);
    setBusy(null);
    if ('error' in result) return error(result.error);
    setEdition({ ...edition, status: result.status as BriefEdition['status'] });
    success(result.headlines > 0 ? `${result.headlines} headlines are live in Minute` : 'Published as a quiet day');
  };

  const handleReinstate = async (review: EditionReview) => {
    const ok = await run(`reinstate:${review.id}`, () => reinstateBriefHeadline(review.id), 'Headline reinstated');
    if (!ok) return;
    setEdition({
      ...edition,
      status: edition.status === 'empty' ? 'published' : edition.status,
      reviews: edition.reviews.map((r) => (r.id === review.id ? { ...r, verdict: 'reinstated' } : r)),
    });
  };

  const handleWithdrawHeadline = async (id: string) => {
    const ok = await run(`withdraw:${id}`, () => withdrawBriefHeadline(id), 'Headline withdrawn');
    if (!ok) return;
    setEdition({
      ...edition,
      headlines: edition.headlines.map((h) => (h.id === id ? { ...h, withdrawn: true } : h)),
    });
  };

  const handleWithdrawEdition = async () => {
    const ok = await run('withdraw-edition', () => withdrawBriefEdition(edition.id), 'Edition withdrawn');
    setConfirmWithdraw(false);
    if (ok) setEdition({ ...edition, status: 'withdrawn' });
  };

  return (
    <section className={styles.panel} aria-labelledby="brief-headlines">
      <div className={styles.header}>
        <div>
          <h2 id="brief-headlines" className={styles.title}>
            Minute headlines
          </h2>
          <p className={styles.intro}>
            {isToday ? 'Today' : dateLabel(edition.editionDate)} ·{' '}
            <span className={styles.status} data-status={edition.status}>
              {STATUS_LABELS[edition.status]}
            </span>
          </p>
        </div>
        <div className={styles.actions}>
          {edition.status === 'pending' && (
            <Button size="sm" onClick={handlePublish} loading={busy === 'publish'}>
              {passing.length > 0 ? `Publish ${passing.length}` : 'Publish as a quiet day'}
            </Button>
          )}
          {live && (
            <Button size="sm" variant="secondary" onClick={() => setConfirmWithdraw(true)}>
              Withdraw edition
            </Button>
          )}
        </div>
      </div>

      {edition.status === 'pending' && (
        <ReviewList title="Ready to publish" empty="No headlines passed. Publishing shows subscribers a quiet day.">
          {passing.map((r) => (
            <Row key={r.id} review={r} />
          ))}
        </ReviewList>
      )}

      {live && (
        <ReviewList title="Live in Minute" empty="Subscribers see a quiet day.">
          {liveHeadlines.map((h) => (
            <li key={h.id} className={styles.row}>
              <div className={styles.rowText}>
                <a href={h.sourceUrl} target="_blank" rel="noopener noreferrer" className={styles.rowTitle}>
                  {h.title}
                </a>
                <span className={styles.rowMeta}>
                  {h.sourceName} · {NEWS_CATEGORY_LABELS[h.category as NewsCategory] ?? h.category}
                  {h.paywalled ? ' · Paywall' : ''}
                </span>
              </div>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => handleWithdrawHeadline(h.id)}
                loading={busy === `withdraw:${h.id}`}
              >
                Withdraw
              </Button>
            </li>
          ))}
        </ReviewList>
      )}

      {withheld.length > 0 && edition.status !== 'withdrawn' && (
        <ReviewList title="Withheld by Lex">
          {withheld.map((r) => (
            <Row key={r.id} review={r}>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => handleReinstate(r)}
                loading={busy === `reinstate:${r.id}`}
              >
                Reinstate
              </Button>
            </Row>
          ))}
        </ReviewList>
      )}

      {dropped.length > 0 && (
        <details className={styles.dropped}>
          <summary>{dropped.length} not eligible</summary>
          <ul className={styles.list}>
            {dropped.map((r) => (
              <Row key={r.id} review={r} />
            ))}
          </ul>
          {dropped.some((r) => r.eligibility === 'unvetted_publisher') && (
            <p className={styles.intro}>
              Vet publishers under <Link href="/news/sources#publishers">News sources</Link> so their stories can be
              used.
            </p>
          )}
        </details>
      )}

      {confirmWithdraw && (
        <ConfirmDialog
          open
          onClose={() => setConfirmWithdraw(false)}
          onConfirm={handleWithdrawEdition}
          title="Withdraw this edition?"
          description="Subscribers stop seeing these headlines straight away. Minute shows the previous edition if it is still recent."
          confirmLabel="Withdraw"
          loading={busy === 'withdraw-edition'}
        />
      )}
    </section>
  );
}

function ReviewList({ title, empty, children }: { title: string; empty?: string; children: React.ReactNode[] }) {
  return (
    <div className={styles.group}>
      <h3 className={styles.groupTitle}>{title}</h3>
      {children.length === 0 ? <p className={styles.intro}>{empty}</p> : <ul className={styles.list}>{children}</ul>}
    </div>
  );
}

function Row({ review, children }: { review: EditionReview; children?: React.ReactNode }) {
  const reason =
    review.verdict === 'dropped'
      ? review.complianceNotes === 'Over the edition limit'
        ? 'Over the edition limit'
        : (ELIGIBILITY_LABELS[review.eligibility] ?? review.eligibility)
      : review.verdict === 'withheld'
        ? (CLASS_LABELS[review.complianceClass ?? ''] ?? review.complianceNotes ?? 'Withheld')
        : null;

  return (
    <li className={styles.row}>
      <div className={styles.rowText}>
        {review.url ? (
          <a href={review.url} target="_blank" rel="noopener noreferrer" className={styles.rowTitle}>
            {review.title ?? 'Untitled'}
          </a>
        ) : (
          <span className={styles.rowTitle}>{review.title ?? 'Untitled'}</span>
        )}
        <span className={styles.rowMeta}>
          {[
            review.sourceName,
            review.origin === 'top_up' ? 'Topped up' : null,
            review.verdict === 'reinstated' ? 'Reinstated' : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
        {reason && <span className={styles.reason}>{reason}</span>}
        {review.verdict === 'withheld' && review.complianceNotes && reason !== review.complianceNotes && (
          <span className={styles.notes}>{review.complianceNotes}</span>
        )}
      </div>
      {children}
    </li>
  );
}
