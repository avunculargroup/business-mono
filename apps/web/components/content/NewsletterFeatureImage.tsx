'use client';

/* eslint-disable @next/next/no-img-element -- pictures from many publishers' hosts, shown as they are */

import { useCallback, useEffect, useState, useTransition } from 'react';
import { useToast } from '@platform/ui/ToastProvider';
import { loadFeatureImages, pickFeatureImage, type FeatureImageGallery } from '@/app/actions/newsletterFeatureImage';
import { creditFor } from '@/lib/newsletter/featureImage';
import styles from './NewsletterFeatureImage.module.css';
import reviewStyles from './NewsletterReview.module.css';

// The newsletter's feature image: a gallery of the pictures from the stories
// in this issue, and the one picked, which runs full width under the masthead.
// A press on a picture picks it straight away; "No picture" takes it off.

type Props = {
  workflowRunId: string;
  /** Shown under the gallery, e.g. that a Mailjet draft needs updating to take it. */
  note?: string;
};

export function NewsletterFeatureImage({ workflowRunId, note }: Props) {
  const { success, error } = useToast();
  const [gallery, setGallery] = useState<FeatureImageGallery | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const load = useCallback(async () => {
    const result = await loadFeatureImages(workflowRunId);
    if ('error' in result) setLoadError(result.error);
    else {
      setLoadError(null);
      setGallery(result.gallery);
    }
  }, [workflowRunId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loadError) {
    return (
      <div className={reviewStyles.card}>
        <span className={reviewStyles.sectionLabel}>Feature image</span>
        <p className={reviewStyles.reason}>{loadError}</p>
      </div>
    );
  }
  if (!gallery) {
    return (
      <div className={reviewStyles.card}>
        <span className={reviewStyles.sectionLabel}>Feature image</span>
        <p className={reviewStyles.quiet}>Finding this issue&apos;s pictures…</p>
      </div>
    );
  }

  const { options, picked, locked } = gallery;
  const pickedUrl = picked?.original_url ?? null;

  const pick = (imageUrl: string | null) => {
    if (locked || isPending || imageUrl === pickedUrl) return;
    setBusy(imageUrl ?? 'none');
    startTransition(async () => {
      const result = await pickFeatureImage(workflowRunId, imageUrl);
      setBusy(null);
      if ('error' in result) {
        error(result.error);
        return;
      }
      setGallery({ ...gallery, picked: result.picked });
      success(result.picked ? 'Picture picked.' : 'No picture for this issue.');
    });
  };

  return (
    <section className={reviewStyles.card} aria-labelledby={`feature-${workflowRunId}`}>
      <span id={`feature-${workflowRunId}`} className={reviewStyles.sectionLabel}>
        Feature image
      </span>

      {picked ? (
        <figure className={styles.chosen}>
          <img src={picked.url} alt={picked.story_title ?? 'The feature image'} className={styles.chosenImage} />
          <figcaption className={styles.credit}>
            {picked.credit ? `Picture: ${picked.credit}` : 'Picture'}
            {picked.story_title ? ` · from “${picked.story_title}”` : ''}
          </figcaption>
        </figure>
      ) : (
        <p className={reviewStyles.quiet}>
          {options.length === 0
            ? "None of this issue's stories came with a picture, so it goes without one."
            : 'No picture yet. Pick one of the pictures from this issue’s stories, and it runs under the masthead with a credit to its publisher.'}
        </p>
      )}

      {locked ? (
        <p className={reviewStyles.quiet}>{locked}</p>
      ) : (
        options.length > 0 && (
          <ul className={styles.grid} aria-label="Pictures from this issue's stories">
            <li>
              <button
                type="button"
                className={styles.tile}
                aria-pressed={pickedUrl === null}
                disabled={isPending}
                data-busy={busy === 'none' || undefined}
                onClick={() => pick(null)}
              >
                <span className={`${styles.thumb} ${styles.none}`}>No picture</span>
              </button>
            </li>
            {options.map((option) => {
              const credit = creditFor(option);
              const chosen = option.image_url === pickedUrl;
              return (
                <li key={option.image_url}>
                  <button
                    type="button"
                    className={styles.tile}
                    aria-pressed={chosen}
                    aria-label={`Use the picture from ${credit ?? 'this story'}: ${option.story_title}`}
                    disabled={isPending}
                    data-busy={busy === option.image_url || undefined}
                    onClick={() => pick(option.image_url)}
                  >
                    <img src={option.image_url} alt="" loading="lazy" referrerPolicy="no-referrer" className={styles.thumb} />
                    {chosen && (
                      <span className={styles.tick} aria-hidden="true">
                        ✓
                      </span>
                    )}
                    <span className={styles.story}>{option.story_title}</span>
                    {credit && <span className={styles.source}>{credit}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        )
      )}

      {note && !locked && options.length > 0 && <p className={reviewStyles.quiet}>{note}</p>}
    </section>
  );
}
