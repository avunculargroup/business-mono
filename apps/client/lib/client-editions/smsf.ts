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
  routes: ['brief', 'editions', 'indicators', 'signals', 'library', 'prepare', 'account'],
  // A trustee cares first about whether a provider is still registered and who
  // is holding the keys. Ordering only: the whole feed is shown.
  signalWeights: ['registration_status', 'licensing', 'custody', 'attestation', 'security'],
  copy: {
    ...SHARED_COPY,
    ledes: {
      ...SHARED_COPY.ledes,
      library:
        'Reference material for trustees. Sections on the trust deed, the sole purpose test, '
        + 'separation of assets and the 30 June valuation sit alongside the shared material.',
    },
  },
};
