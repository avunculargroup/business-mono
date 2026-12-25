import type { Signal, SignalAdvisory, SignalRelease } from '@platform/data';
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
  // Something expected on a schedule did not appear: an attestation or proof
  // of reserves, or a new version from a repository that usually ships one.
  staleness: 'Expected update missing',
  // An end-of-life notice ("will be discontinued") or an archived repository,
  // not an outage.
  discontinuity: 'End of service',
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
 * What each kind of change means, for a reader who does not work with software
 * or registers. Shown under the feed for the kinds on the page.
 *
 * Each says what happened and what the label refers to, never what to do about
 * it or whether it is good or bad: Minute is general information, and "you
 * should update" is advice however kindly meant.
 */
export const SIGNAL_EXPLANATIONS: Readonly<Record<EcosystemChangeType, string>> = {
  release:
    'The maker published a new version of its app or device software. The two numbers show '
    + 'the version it replaced and the new one.',
  advisory:
    'The maker published a formal notice of a security weakness in its software, usually '
    + 'listing the versions affected and the versions that resolve it.',
  staleness:
    'Something that usually appears on a regular schedule, such as a reserves attestation or a '
    + 'new software version, has not appeared for longer than usual. It records that nothing '
    + 'arrived, not why.',
  discontinuity:
    'The maker said it will stop offering something, or marked its code project as archived, '
    + 'which means no further changes are planned there.',
  policy_change:
    'A published document changed: terms of service, a privacy policy, a custody agreement, or '
    + 'the licence the software is released under.',
  pricing_change: 'The provider changed its published fees.',
  regulatory_change:
    "This provider's entry on a public register, such as AUSTRAC's register of digital currency "
    + 'exchanges or an ASIC register, was added, removed or changed status.',
  corporate_event:
    'News about the company itself, such as a capital raise, an acquisition, a change of '
    + 'leadership or action by a regulator.',
  incident: 'The provider reported an outage or other problem on its status page.',
  mention: 'The provider was named in a source Minute follows.',
  other: 'A change that fits none of the other kinds.',
};

/** Terms that appear in the facts under a change, explained the same way. */
export const SIGNAL_TERMS = {
  prerelease: {
    term: 'Pre-release',
    meaning:
      'A test version the maker published before the final one, often called a beta or a '
      + 'release candidate.',
  },
  releaseNotes: {
    term: 'Release notes',
    meaning:
      "The maker's own description of what changed in a version. Minute lists only what the "
      + 'notes mention, not the notes themselves; the source link opens them in full.',
  },
  advisoryIds: {
    term: 'CVE and GHSA numbers',
    meaning:
      'Public reference numbers for a specific security weakness, so that makers, researchers '
      + 'and users can all refer to the same issue.',
  },
  severity: {
    term: 'Severity',
    meaning:
      "The publisher's own rating of a security weakness, on a scale they set. It is their "
      + 'assessment, not ours.',
  },
} as const;

export type SignalTermKey = keyof typeof SIGNAL_TERMS;

/**
 * The facts a subscriber reads under a change, in plain words, with the terms
 * they use.
 *
 * Each line says what the source published and is checkable on the linked
 * page. "The notes mention security" is a fact about the notes; "a security
 * fix" or "update now" would be our reading, which is advice. So the words
 * attribute everything to the source and never describe the software.
 */
export function signalFacts(signal: Pick<Signal, 'release' | 'advisory'>): {
  facts: string[];
  terms: SignalTermKey[];
} {
  const facts: string[] = [];
  const terms = new Set<SignalTermKey>();

  const release: SignalRelease | null = signal.release;
  if (release?.prerelease) {
    facts.push('Pre-release');
    terms.add('prerelease');
  }
  const notes = release?.notes;
  if (notes?.mentionsSecurity) facts.push('Release notes mention security');
  if (notes?.mentionsBreakingChange) facts.push('Release notes mention a breaking change');
  if (notes && notes.advisoryIds.length > 0) {
    facts.push(`Release notes name ${notes.advisoryIds.join(', ')}`);
    terms.add('advisoryIds');
  }
  if (notes && facts.some((fact) => fact.startsWith('Release notes'))) terms.add('releaseNotes');

  const advisory: SignalAdvisory | null = signal.advisory;
  if (advisory) {
    terms.add('advisoryIds');
    if (advisory.severity) {
      facts.push(`Severity set by the publisher: ${advisory.severity}`);
      terms.add('severity');
    }
    if (advisory.affectedRange) facts.push(`Affected versions: ${advisory.affectedRange}`);
    if (advisory.patchedVersions) facts.push(`Patched versions: ${advisory.patchedVersions}`);
  }

  return { facts, terms: [...terms] };
}
