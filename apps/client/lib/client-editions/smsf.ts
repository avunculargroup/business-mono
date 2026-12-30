import type { ClientEditionConfig } from './types';
import { SHARED_COPY } from './shared';

/**
 * The Trustees edition.
 *
 * No Register: it is corporate-only, and RLS returns trustees no rows from it
 * whatever this list says.
 */
export const SMSF: ClientEditionConfig = {
  key: 'smsf',
  name: 'SMSF',
  routes: [
    'brief',
    'editions',
    'indicators',
    'signals',
    'library',
    'glossary',
    'law',
    'reports',
    'prepare',
    'account',
  ],
  // A trustee cares first about whether a provider is still on the register,
  // whether its reserves are still being attested and whether it is closing a
  // service. Ordering only: the whole feed is shown.
  signalWeights: [
    'regulatory_change',
    'staleness',
    'discontinuity',
    'incident',
    'advisory',
    'policy_change',
    'pricing_change',
    'corporate_event',
  ],
  copy: {
    ...SHARED_COPY,
    ledes: {
      ...SHARED_COPY.ledes,
      signals:
        'Changes at custodians, exchanges, regulators and standard-setters, each dated and '
        + 'sourced. Register changes, missing updates and services ending are listed first.',
      library:
        'Reference notes for trustees, covering the trust deed, the sole purpose test, keeping '
        + 'fund assets separate and the 30 June valuation.',
      prepare:
        'Answer the questions your co-trustees and auditor will ask, and take away a draft '
        + 'trustee minute, strategy addendum or audit evidence checklist.',
      prepareTemplate:
        '{count} lines of enquiry a co-trustee or auditor will raise, each with the reason it '
        + 'comes up and the latest figures where they apply. What you write stays on this device.',
    },
    notes: {
      ...SHARED_COPY.notes,
      prepareStorage:
        'Packs are saved in this browser only. We cannot see them or recover them, so use '
        + 'Download working copy to keep a backup or to pass a draft to a co-trustee.',
    },
  },
};
