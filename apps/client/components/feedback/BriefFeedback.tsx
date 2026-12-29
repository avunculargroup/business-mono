'use client';

import { useEffect, useState } from 'react';
import {
  CLIENT_FEEDBACK,
  type ClientBriefSection,
  type ClientFeedback,
  type ClientSectionReason,
} from '@platform/data';
import { recordFeedback } from '@/app/actions/feedback';
import {
  BRIEF_RATING_LABELS,
  REASON_LABELS,
  SECTION_LABELS,
  loadPromptState,
  markAnswered,
  nextPrompt,
  savePromptState,
  type PromptDecision,
} from '@/lib/feedback';
import styles from './feedback.module.css';

type Slot = ClientBriefSection | 'end';

/**
 * The Brief's one question, when it has one.
 *
 * Placed at the foot of every section and at the end of the Brief; at most one
 * of them shows, decided on the device by `nextPrompt` (see `lib/feedback.ts`
 * for how often it asks). Nothing renders on the server or before that
 * decision, so a Brief with no question looks exactly as it did before.
 */
export function BriefFeedback({
  briefId,
  sections,
  slot,
}: {
  briefId: string;
  /** The Brief's sections as rendered, in order. */
  sections: readonly ClientBriefSection[];
  slot: Slot;
}) {
  const [decision, setDecision] = useState<PromptDecision>({ kind: 'none' });

  useEffect(() => {
    const next = nextPrompt(loadPromptState(), briefId, sections, new Date());
    savePromptState(next.state);
    setDecision(next.decision);
    // `sections` is a fresh array each render of the server page; its contents
    // are what matter, and they cannot change while the page is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [briefId, sections.join(',')]);

  if (decision.kind === 'section' && decision.section === slot) {
    return <QuietLine briefId={briefId} section={decision.section} />;
  }
  if (decision.kind === 'brief' && slot === 'end') {
    return <EndOfBrief briefId={briefId} sections={sections} />;
  }
  return null;
}

type Step = 'ask' | 'more' | 'sending' | 'done' | 'failed';

function useAnswer(briefId: string) {
  const [step, setStep] = useState<Step>('ask');

  async function send(feedback: ClientFeedback) {
    setStep('sending');
    const { ok } = await recordFeedback(feedback);
    if (ok) savePromptState(markAnswered(loadPromptState(), briefId, new Date()));
    setStep(ok ? 'done' : 'failed');
  }

  return { step, setStep, send };
}

function Outcome({ step }: { step: Step }) {
  if (step === 'done') return <p className={styles.outcome} role="status">Noted. Thank you.</p>;
  if (step === 'failed') {
    return (
      <p className={styles.outcome} role="status">
        That didn’t go through. You can tell us from Help and feedback in Account.
      </p>
    );
  }
  return null;
}

/** A small line under one section: Useful? Yes · Not quite. */
function QuietLine({ briefId, section }: { briefId: string; section: ClientBriefSection }) {
  const { step, setStep, send } = useAnswer(briefId);
  const [reasons, setReasons] = useState<ClientSectionReason[]>([]);

  if (step === 'done' || step === 'failed') {
    return (
      <div className={styles.quiet}>
        <Outcome step={step} />
      </div>
    );
  }

  if (step === 'ask') {
    return (
      <div className={styles.quiet} role="group" aria-label={`Was ${SECTION_LABELS[section]} useful?`}>
        <span className={styles.quietAsk}>Useful?</span>
        <button
          type="button"
          className={styles.textButton}
          onClick={() => send({ kind: 'section', briefId, section, rating: 'useful', reasons: [] })}
        >
          Yes
        </button>
        <span aria-hidden="true" className={styles.dot}>
          ·
        </span>
        <button type="button" className={styles.textButton} onClick={() => setStep('more')}>
          Not quite
        </button>
      </div>
    );
  }

  return (
    <div className={styles.panel} role="group" aria-label="What would have made it better?">
      <p className={styles.panelAsk}>What would have made it better? Optional.</p>
      <Chips
        options={CLIENT_FEEDBACK.sectionReasons.map((key) => ({ key, label: REASON_LABELS[key] }))}
        picked={reasons}
        onToggle={(key) => setReasons(toggle(reasons, key))}
      />
      <button
        type="button"
        className={styles.send}
        disabled={step === 'sending'}
        onClick={() => send({ kind: 'section', briefId, section, rating: 'not_quite', reasons })}
      >
        Send
      </button>
    </div>
  );
}

/** One question after the last section: How was today's Brief? */
function EndOfBrief({ briefId, sections }: { briefId: string; sections: readonly ClientBriefSection[] }) {
  const { step, setStep, send } = useAnswer(briefId);
  const [rating, setRating] = useState<'mixed' | 'not_for_me' | null>(null);
  const [picked, setPicked] = useState<ClientBriefSection[]>([]);

  if (step === 'done' || step === 'failed') {
    return (
      <div className={styles.end}>
        <Outcome step={step} />
      </div>
    );
  }

  return (
    <div className={styles.end} role="group" aria-label="How was today’s Brief?">
      <p className={styles.endAsk}>How was today’s Brief?</p>
      <div className={styles.ratings}>
        {CLIENT_FEEDBACK.briefRatings.map((key) => (
          <button
            key={key}
            type="button"
            className={styles.rating}
            aria-pressed={rating === key}
            disabled={step === 'sending'}
            onClick={() => {
              if (key === 'useful') {
                void send({ kind: 'brief', briefId, rating: 'useful', sections: [] });
              } else {
                setRating(key);
                setStep('more');
              }
            }}
          >
            {BRIEF_RATING_LABELS[key]}
          </button>
        ))}
      </div>

      {rating ? (
        <>
          <p className={styles.panelAsk}>Which part could be better? Optional.</p>
          <Chips
            options={sections.map((key) => ({ key, label: SECTION_LABELS[key] }))}
            picked={picked}
            onToggle={(key) => setPicked(toggle(picked, key))}
          />
          <button
            type="button"
            className={styles.send}
            disabled={step === 'sending'}
            onClick={() => send({ kind: 'brief', briefId, rating, sections: picked })}
          >
            Send
          </button>
        </>
      ) : null}
    </div>
  );
}

function Chips<K extends string>({
  options,
  picked,
  onToggle,
}: {
  options: Array<{ key: K; label: string }>;
  picked: K[];
  onToggle: (key: K) => void;
}) {
  return (
    <div className={styles.chips}>
      {options.map((option) => (
        <button
          key={option.key}
          type="button"
          className={styles.chip}
          aria-pressed={picked.includes(option.key)}
          onClick={() => onToggle(option.key)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function toggle<K>(list: K[], key: K): K[] {
  return list.includes(key) ? list.filter((one) => one !== key) : [...list, key];
}
