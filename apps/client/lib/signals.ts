import type { SignalRelease } from '@platform/data';
import type { EcosystemChangeType } from '@platform/shared';

/**
 * What a subscriber reads in place of the raw `change_type`.
 *
 * Plain words for a trustee or a CFO, and still neutral: a label names what
 * happened and never whether it is good or bad. Keyed by the shared type, which
 * mirrors the `ecosystem_changes.change_type` CHECK, so a new change type does
 * not compile until it has a label here.
 */
export const SIGNAL_LABELS: Readonly<Record<EcosystemChangeType, string>> = {
  release: 'New version',
  advisory: 'Security advisory',
  // Only the attestation adapter emits staleness: an attestation or proof of
  // reserves that has not appeared on its expected cadence.
  staleness: 'Attestation overdue',
  // An end-of-life notice ("will be discontinued"), not an outage.
  discontinuity: 'End of service notice',
  policy_change: 'Terms changed',
  pricing_change: 'Fees changed',
  // An AUSTRAC or ASIC register entry appeared, disappeared or changed status.
  regulatory_change: 'Register change',
  corporate_event: 'Company event',
  incident: 'Service incident',
  mention: 'Mention',
  other: 'Other change',
};

/**
 * The label for a signal's change type.
 *
 * `Signal.changeType` is a plain string at the read boundary, so a value the
 * table does not know yet still gets a readable fallback rather than a raw key.
 */
export function signalLabel(changeType: string): string {
  if (Object.hasOwn(SIGNAL_LABELS, changeType)) {
    return SIGNAL_LABELS[changeType as EcosystemChangeType];
  }
  const words = changeType.replace(/_/g, ' ').trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : 'Change';
}

/**
 * Position of a change type in an edition's weights, most relevant first.
 * Anything unlisted sorts after every listed type. Ordering only: nothing is
 * hidden from either edition.
 */
export function signalWeight(changeType: string, order: ReadonlyArray<string>): number {
  const index = order.indexOf(changeType);
  return index === -1 ? order.length : index;
}

/**
 * The release facts a subscriber reads under a new version, in plain words.
 *
 * Each line says what the vendor published and is checkable on the linked
 * page. "The notes mention security" is a fact about the notes; "a security
 * fix" or "update now" would be our reading, which is advice. So the words
 * attribute everything to the release notes and never describe the software.
 */
export function releaseFacts(release: SignalRelease | null): string[] {
  if (!release) return [];

  const facts: string[] = [];
  if (release.prerelease) facts.push('Pre-release');

  const notes = release.notes;
  if (notes?.mentionsSecurity) facts.push('Release notes mention security');
  if (notes?.mentionsBreakingChange) facts.push('Release notes mention a breaking change');
  if (notes && notes.advisoryIds.length > 0) {
    facts.push(`Release notes name ${notes.advisoryIds.join(', ')}`);
  }
  return facts;
}
