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
      library:
        'Reference material for taking a treasury question through a board and past an auditor. '
        + 'Sections on accounting treatment, board policy and audit committee questions sit '
        + 'alongside the shared material.',
    },
  },
};
