import type { ClientEditionConfig } from './types';

/**
 * Copy and settings both editions share.
 *
 * Moved word for word from the pages that used to hold it. The rewrite is a
 * separate task and starts here. A string lives in this file unless the
 * editions differ, and each edition overrides only its own.
 */
export const SHARED_COPY: ClientEditionConfig['copy'] = {
  ledes: {
    editions:
      'Every Brief Minute has published, newest first. An edition shows what was published '
      + 'that day: its report and findings.',
    indicators:
      'Macro and on-chain series, as reference data. Each carries its source and its update '
      + 'cadence. Nothing here is a reading, a score or a view; the figures are the figures.',
    signals:
      'What has changed at the vendors, registers and standards that matter. Every entry is '
      + 'a stated change with a date and a source. A release is an event, not news — nothing '
      + 'here is characterised as good or bad.',
    register:
      'Entities that have disclosed a bitcoin position, as reported. Every figure carries '
      + 'its basis and the date it was true. Where something has not been disclosed, the entry '
      + 'says so rather than leaving a gap.',
    // Overridden by each edition.
    library: '',
    reference:
      'Everything Minute keeps. The Brief is the front page; each item in it links to its page '
      + 'here.',
    prepare:
      'Work through a structured set of questions and take away a document that reads as '
      + 'though someone who understood the obligations wrote it. The questions are ours. The '
      + 'answers are yours, and they stay on this device.',
    prepareTemplate:
      '{count} lines of enquiry. Each one is a question a board, a co-trustee or an auditor '
      + 'will ask, with the reason it gets asked and the current state of any relevant fact. '
      + 'What you write stays on this device.',
    account: '{name} — subscription, seats, and what has been acknowledged.',
    notInEdition: 'This section is not part of your edition of Minute.',
  },
  briefMargin: {
    report: 'Narrated from the findings below. The narrator never sees raw series.',
    findings:
      'A finding appears only after it clears a materiality floor. On days when none does, '
      + 'the Brief says so.',
    changes:
      'Changes on the registers and provider pages Minute watches. Each row links to its source.',
    indicators: 'Shown in one colour. A rise is a figure, not news.',
  },
  pastEditionMargin: {
    report:
      'As published on this date. What changed and the indicators are not reconstructed for '
      + 'past editions.',
    findings: 'A finding appears only after it clears a materiality floor.',
  },
  referenceDescriptions: {
    editions: 'Every past Brief, by date.',
    indicators: 'Each series with its source and update cadence.',
    signals: 'Changes on the registers and provider pages Minute watches.',
    register: 'Entities holding bitcoin: what each disclosed, and where.',
    library: 'Dated, reviewed reference material for your role.',
  },
  referenceCaptions: {
    markets: 'What the numbers did, and when',
    precedent: 'How others handled accounting, custody and disclosure',
  },
};
