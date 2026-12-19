import type { ClientEditionConfig } from './types';
import { SHARED_COPY } from './shared';

/** The Boards edition: CFOs, directors and audit committees. */
export const CORPORATE: ClientEditionConfig = {
  key: 'corporate',
  name: 'Corporate',
  routes: [
    'brief',
    'editions',
    'indicators',
    'signals',
    'register',
    'library',
    'prepare',
    'account',
  ],
  // A CFO cares first about what the accountants and the treasury tooling are
  // doing. Ordering only: the whole feed is shown.
  signalWeights: ['accounting', 'treasury', 'licensing', 'registration_status', 'custody'],
  copy: {
    ...SHARED_COPY,
    ledes: {
      ...SHARED_COPY.ledes,
      signals:
        'Changes at custodians, exchanges, regulators and standard-setters, each dated and '
        + 'sourced. Accounting and treasury changes are listed first.',
      library:
        'Reference notes for taking a bitcoin treasury question to a board and an auditor, '
        + 'covering accounting treatment, board policy and audit committee questions.',
      prepare:
        'Answer the questions a board or auditor will ask, and take away a draft board paper, '
        + 'audit committee note or treasury policy.',
      prepareTemplate:
        '{count} lines of enquiry a board or auditor will raise, each with the reason it comes '
        + 'up and the latest figures where they apply. What you write stays on this device.',
    },
    notes: {
      ...SHARED_COPY.notes,
      prepareStorage:
        'Packs are saved in this browser only. We cannot see them or recover them, so use '
        + 'Download working copy to keep a backup or to pass a draft to a colleague.',
    },
  },
};
