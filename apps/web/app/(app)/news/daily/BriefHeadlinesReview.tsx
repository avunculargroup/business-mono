'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Button } from '@platform/ui/Button';
import { ConfirmDialog } from '@platform/ui/ConfirmDialog';
import { useToast } from '@platform/ui/ToastProvider';
import { BRIEF_NO_CREDIT_SKIPPED, NEWS_CATEGORY_LABELS, type NewsCategory } from '@platform/shared';
import {
  approvePublisherHost,
  dropBriefQuote,
  ignorePublisherHost,
  keepBriefStory,
  publishBriefEdition,
  reinstateBriefHeadline,
  requestBriefLexRerun,
  withdrawBriefEdition,
  withdrawBriefHeadline,
} from '@/app/actions/briefHeadlines';
import type { BriefEdition, EditionQuote, EditionReview } from './briefEdition';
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
  // Sites decided on this screen, so the other stories from them update too.
  const [approvedHosts, setApprovedHosts] = useState<Set<string>>(new Set());
  const [ignoredHosts, setIgnoredHosts] = useState<Set<string>>(new Set());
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
  const withheld = edition.reviews.filter((r) => r.verdict === 'withheld' && !r.site);
  const toVet = edition.reviews.filter((r) => r.site && r.verdict === 'withheld');
  const dropped = edition.reviews.filter((r) => r.verdict === 'dropped');
  const liveHeadlines = edition.headlines.filter((h) => !h.withdrawn);
  const chosenQuote = edition.quotes.find((q) => q.verdict === 'chosen') ?? null;
  const droppedQuote = edition.quotes.some((q) => q.verdict === 'dropped');
  const otherQuotes = edition.quotes.filter((q) => q.verdict !== 'chosen');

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
    setEdition({
      ...edition,
      status: result.status as BriefEdition['status'],
      quoteLive: result.status === 'published' && chosenQuote !== null,
    });
    success(result.headlines > 0 ? `${result.headlines} headlines are live in Minute` : 'Published as a quiet day');
  };

  const handleDropQuote = async () => {
    const ok = await run(
      'drop-quote',
      () => dropBriefQuote(edition.id),
      live ? 'The quote is out of Minute' : "Today's quote won't go out",
    );
    if (!ok) return;
    setEdition({
      ...edition,
      quoteLive: false,
      quotes: edition.quotes.map((q) => (q.verdict === 'chosen' ? { ...q, verdict: 'dropped' } : q)),
    });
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

  const markReinstated = (review: EditionReview, keptOnItsOwn: boolean) =>
    setEdition((current) =>
      current
        ? {
            ...current,
            status: current.status === 'empty' ? 'published' : current.status,
            reviews: current.reviews.map((r) =>
              r.id === review.id
                ? { ...r, verdict: 'reinstated', site: r.site ? { ...r.site, keptOnItsOwn } : null }
                : r,
            ),
          }
        : current,
    );

  // One tap: approve the site, then put this story in with it.
  const handleApproveSite = async (review: EditionReview) => {
    const site = review.site!;
    setBusy(`approve:${review.id}`);
    if (!approvedHosts.has(site.host)) {
      const approved = await approvePublisherHost(site.host, site.name ?? suggestedName(site.host), 'internal_only');
      if ('error' in approved) {
        setBusy(null);
        return error(approved.error);
      }
      setApprovedHosts((prev) => new Set(prev).add(site.host));
    }
    const kept = await reinstateBriefHeadline(review.id);
    setBusy(null);
    if ('error' in kept) return error(kept.error);
    markReinstated(review, false);
    success(`${site.name ?? site.host} approved, and the story is in`);
  };

  const handleKeepStory = async (review: EditionReview) => {
    const ok = await run(`keep:${review.id}`, () => keepBriefStory(review.id), 'Story kept');
    if (ok) markReinstated(review, true);
  };

  const handleIgnoreSite = async (review: EditionReview) => {
    const site = review.site!;
    const ok = await run(
      `ignore:${review.id}`,
      () => ignorePublisherHost(site.host, site.name ?? site.host, 'other'),
      `${site.host} will stay out of the Brief`,
    );
    if (ok) setIgnoredHosts((prev) => new Set(prev).add(site.host));
  };

  const handleWithdrawHeadline = async (id: string) => {
    const ok = await run(`withdraw:${id}`, () => withdrawBriefHeadline(id), 'Headline withdrawn');
    if (!ok) return;
    setEdition({
      ...edition,
      headlines: edition.headlines.map((h) => (h.id === id ? { ...h, withdrawn: true } : h)),
    });
  };

  const handleRerun = async () => {
    const ok = await run('rerun', () => requestBriefLexRerun(edition.id), 'Lex is checking the headlines again');
    if (ok) setEdition({ ...edition, rerun: { status: 'pending', error: null } });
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
              {passing.length > 0
                ? `Publish ${passing.length}${chosenQuote ? ' and the quote' : ''}`
                : 'Publish as a quiet day'}
            </Button>
          )}
          {live && (
            <Button size="sm" variant="secondary" onClick={() => setConfirmWithdraw(true)}>
              Withdraw edition
            </Button>
          )}
        </div>
      </div>

      {edition.noCredit && edition.status === 'pending' && (
        <NoCreditNotice rerun={edition.rerun} busy={busy === 'rerun'} onRerun={handleRerun} />
      )}

      {edition.status !== 'withdrawn' && (
        <QuoteOfTheDay
          chosen={chosenQuote}
          others={otherQuotes}
          dropped={droppedQuote}
          status={edition.status}
          quoteLive={edition.quoteLive}
          busy={busy === 'drop-quote'}
          onDrop={handleDropQuote}
        />
      )}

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

      {toVet.length > 0 && edition.status !== 'withdrawn' && (
        <ReviewList title="New sites to vet">
          {toVet.map((r) => {
            const site = r.site!;
            const approved = approvedHosts.has(site.host);
            const ignored = ignoredHosts.has(site.host);
            return (
              <Row key={r.id} review={r}>
                <div className={styles.vetActions}>
                  {ignored ? (
                    <span className={styles.rowMeta}>Site ignored</span>
                  ) : (
                    <>
                      {!site.platform && (
                        <Button
                          size="sm"
                          variant={site.suggestion === 'approve' ? 'primary' : 'secondary'}
                          onClick={() => (approved ? handleReinstate(r) : handleApproveSite(r))}
                          loading={busy === `approve:${r.id}` || busy === `reinstate:${r.id}`}
                        >
                          {approved ? 'Add story' : 'Approve site'}
                        </Button>
                      )}
                      {!approved && (
                        <Button
                          size="sm"
                          variant={site.platform ? 'secondary' : 'ghost'}
                          onClick={() => handleKeepStory(r)}
                          loading={busy === `keep:${r.id}`}
                        >
                          Keep this story
                        </Button>
                      )}
                      {!site.platform && !approved && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleIgnoreSite(r)}
                          loading={busy === `ignore:${r.id}`}
                        >
                          Ignore site
                        </Button>
                      )}
                    </>
                  )}
                </div>
              </Row>
            );
          })}
        </ReviewList>
      )}

      {withheld.length > 0 && edition.status !== 'withdrawn' && (
        <ReviewList title={edition.noCredit ? 'Not checked by Lex' : 'Withheld by Lex'}>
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

/**
 * Said when the run found the model out of credit: what was kept, what was
 * left out, and a button to run Lex again once credit is back. Running it
 * again redoes the edition, so anything reinstated so far is replaced.
 */
function NoCreditNotice({
  rerun,
  busy,
  onRerun,
}: {
  rerun: BriefEdition['rerun'];
  busy: boolean;
  onRerun: () => void;
}) {
  const running = rerun?.status === 'pending' || rerun?.status === 'working';
  return (
    <div className={styles.noCredit} role="status">
      <p>
        <strong>Lex didn’t check these headlines because the model ran out of credit.</strong> Only the editor’s
        picks are here, unchecked. Top-ups and stories from new sites were left out.
      </p>
      {running ? (
        <p>Lex is checking them again. Refresh in a minute or two to see the result.</p>
      ) : (
        <>
          <p>Once the credit is topped up, run Lex again. It redoes this edition and replaces anything you’ve reinstated.</p>
          {rerun?.status === 'failed' && rerun.error && <p>Last try: {rerun.error}</p>}
          <Button size="sm" variant="secondary" onClick={onRerun} loading={busy}>
            Run Lex again
          </Button>
        </>
      )}
    </div>
  );
}

// Why a line was not the quote of the day, in a founder's words.
function quoteReason(quote: EditionQuote): string {
  if (quote.verdict === 'dropped') return 'You dropped it';
  if (quote.verdict === 'passed') return 'Passed every check, not picked';
  if (quote.verdict === 'withheld') return CLASS_LABELS[quote.complianceClass ?? ''] ?? 'Withheld by Lex';
  return quote.notes ?? 'Set aside';
}

/**
 * The quote of the day as Lex left it. Before publishing, Drop quote keeps it
 * out; once live, the same button takes it out of Minute. The rest of the
 * lines Lex judged sit folded underneath with the reason each was passed over.
 */
function QuoteOfTheDay({
  chosen,
  others,
  dropped,
  status,
  quoteLive,
  busy,
  onDrop,
}: {
  chosen: EditionQuote | null;
  others: EditionQuote[];
  dropped: boolean;
  status: BriefEdition['status'];
  quoteLive: boolean;
  busy: boolean;
  onDrop: () => void;
}) {
  const live = status === 'published' || status === 'empty';
  const stateLine = !chosen
    ? null
    : status === 'pending'
      ? 'Goes out with the headlines when you publish'
      : quoteLive
        ? 'Subscribers can see it now'
        : 'Not in Minute: the headline it came from is not live';

  return (
    <div className={styles.group}>
      <h3 className={styles.groupTitle}>Quote of the day</h3>
      {chosen ? (
        <figure className={styles.quote}>
          <blockquote className={styles.quoteText}>“{chosen.text}”</blockquote>
          <figcaption className={styles.rowText}>
            <span className={styles.rowTitle}>
              {chosen.speakerName}
              {chosen.speakerRole ? `, ${chosen.speakerRole}` : ''}
            </span>
            {chosen.storyTitle && <span className={styles.rowMeta}>From {chosen.storyTitle}</span>}
            {stateLine && <span className={styles.reason}>{stateLine}</span>}
          </figcaption>
          {(status === 'pending' || (live && quoteLive)) && (
            <div className={styles.vetActions}>
              <Button size="sm" variant="secondary" onClick={onDrop} loading={busy}>
                {status === 'pending' ? 'Drop quote' : 'Withdraw quote'}
              </Button>
            </div>
          )}
        </figure>
      ) : (
        <p className={styles.intro}>
          {dropped ? 'You dropped today’s quote.' : 'No quote today. Nothing in the stories was suitable.'}
        </p>
      )}
      {others.length > 0 && (
        <details className={styles.dropped}>
          <summary>
            {others.length} other {others.length === 1 ? 'line' : 'lines'} set aside
          </summary>
          <ul className={styles.list}>
            {others.map((q) => (
              <li key={q.id} className={styles.row}>
                <div className={styles.rowText}>
                  <span className={styles.rowTitle}>“{q.text}”</span>
                  <span className={styles.rowMeta}>
                    {[q.speakerName, q.storyTitle ? `from ${q.storyTitle}` : null].filter(Boolean).join(', ')}
                  </span>
                  <span className={styles.reason}>{quoteReason(q)}</span>
                </div>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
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
  const site = review.site;
  const siteLine = site
    ? site.platform
      ? `${site.name ?? site.host} is a platform, so each story is kept on its own`
      : site.suggestion === 'approve'
        ? `Lex suggests approving ${site.name ?? site.host}${site.reason ? `: ${site.reason}` : ''}`
        : site.suggestion === 'ignore'
          ? `Lex suggests ignoring ${site.host}${site.reason ? `: ${site.reason}` : ''}`
          : `${site.host} has not been vetted`
    : null;
  const reason =
    site && (review.complianceClass === 'neutral' || review.verdict === 'reinstated')
      ? null
      : review.verdict === 'dropped'
        ? review.complianceNotes === 'Over the edition limit' || review.complianceNotes === BRIEF_NO_CREDIT_SKIPPED
          ? review.complianceNotes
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
            review.verdict === 'reinstated' ? (review.site?.keptOnItsOwn ? 'Kept on its own' : 'Reinstated') : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
        {siteLine && <span className={styles.reason}>{siteLine}</span>}
        {reason && <span className={styles.reason}>{reason}</span>}
        {review.verdict === 'withheld' && review.complianceNotes && reason !== review.complianceNotes && (
          <span className={styles.notes}>{review.complianceNotes}</span>
        )}
      </div>
      {children}
    </li>
  );
}

/** imf.org → Imf, a starting point a founder can fix later on News sources. */
function suggestedName(host: string): string {
  const base = host.split('.').slice(-2, -1)[0] ?? host;
  return base.charAt(0).toUpperCase() + base.slice(1);
}
