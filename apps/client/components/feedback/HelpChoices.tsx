'use client';

import { useState } from 'react';
import { CLIENT_FEEDBACK, type ClientFeedback } from '@platform/data';
import { recordFeedback } from '@/app/actions/feedback';
import { IDEA_LABELS, PROBLEM_LABELS } from '@/lib/feedback';
import page from '@/components/Page.module.css';
import styles from './feedback.module.css';

type Sent = Record<string, 'sending' | 'done' | 'failed'>;

/**
 * The two sets of taps on Help and feedback: something not working, and what
 * to cover next. Each tap is recorded on its own, and says so.
 */
export function HelpChoices() {
  const [sent, setSent] = useState<Sent>({});

  async function tap(id: string, feedback: ClientFeedback) {
    setSent((now) => ({ ...now, [id]: 'sending' }));
    const { ok } = await recordFeedback(feedback);
    setSent((now) => ({ ...now, [id]: ok ? 'done' : 'failed' }));
  }

  const status = (ids: string[]) => {
    const states = ids.map((id) => sent[id]).filter(Boolean);
    if (states.includes('failed')) return 'That didn’t go through. Please write to us instead.';
    if (states.includes('done')) return 'Noted. Thank you.';
    return null;
  };

  const problems = CLIENT_FEEDBACK.problems.map((topic) => `problem:${topic}`);
  const ideas = CLIENT_FEEDBACK.ideas.map((topic) => `idea:${topic}`);

  return (
    <>
      <section className={page.section}>
        <h2 className={page.sectionTitle}>Something isn’t working</h2>
        <div className={styles.chips}>
          {CLIENT_FEEDBACK.problems.map((topic) => {
            const id = `problem:${topic}`;
            return (
              <button
                key={id}
                type="button"
                className={styles.chip}
                aria-pressed={sent[id] === 'done'}
                disabled={sent[id] === 'sending' || sent[id] === 'done'}
                onClick={() => tap(id, { kind: 'problem', topic })}
              >
                {PROBLEM_LABELS[topic]}
              </button>
            );
          })}
        </div>
        <p className={styles.outcome} role="status">
          {status(problems) ?? 'We see which one you tapped and your account, nothing more.'}
        </p>
      </section>

      <section className={page.section}>
        <h2 className={page.sectionTitle}>What would you like covered next?</h2>
        <div className={styles.chips}>
          {CLIENT_FEEDBACK.ideas.map((topic) => {
            const id = `idea:${topic}`;
            return (
              <button
                key={id}
                type="button"
                className={styles.chip}
                aria-pressed={sent[id] === 'done'}
                disabled={sent[id] === 'sending' || sent[id] === 'done'}
                onClick={() => tap(id, { kind: 'idea', topic })}
              >
                {IDEA_LABELS[topic]}
              </button>
            );
          })}
        </div>
        <p className={styles.outcome} role="status">
          {status(ideas) ?? ''}
        </p>
      </section>
    </>
  );
}
