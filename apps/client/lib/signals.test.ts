import { describe, expect, it } from 'vitest';
import { EcosystemChangeType } from '@platform/shared';
import { CLIENT_EDITIONS } from './client-editions';
import {
  SIGNAL_EXPLANATIONS,
  SIGNAL_LABELS,
  SIGNAL_TERMS,
  signalFacts,
  signalLabel,
  signalWeight,
} from './signals';

const CHANGE_TYPES = Object.values(EcosystemChangeType);

describe('SIGNAL_LABELS', () => {
  it('labels every change type the table can hold, and nothing else', () => {
    expect(Object.keys(SIGNAL_LABELS).sort()).toEqual([...CHANGE_TYPES].sort());
  });

  it('never shows a subscriber a raw key', () => {
    for (const label of Object.values(SIGNAL_LABELS)) {
      expect(label).not.toMatch(/_/);
      expect(label).toMatch(/^[A-Z]/);
    }
  });
});

describe('signalLabel', () => {
  it('uses the plain label for a known change type', () => {
    expect(signalLabel('regulatory_change')).toBe('Register change');
    expect(signalLabel('staleness')).toBe('Expected update missing');
  });

  it('falls back to readable words for a type it does not know', () => {
    expect(signalLabel('custody_agreement')).toBe('Custody agreement');
    expect(signalLabel('')).toBe('Change');
  });

  it('does not treat an inherited property as a label', () => {
    expect(signalLabel('toString')).toBe('ToString');
  });
});

describe('signalWeight', () => {
  const order = ['regulatory_change', 'staleness'];

  it('ranks by position, matching the whole type', () => {
    expect(signalWeight('regulatory_change', order)).toBe(0);
    expect(signalWeight('staleness', order)).toBe(1);
    // The old weights matched by prefix; a type is either listed or it is not.
    expect(signalWeight('regulatory', order)).toBe(2);
  });

  it('puts every unlisted type after every listed one', () => {
    expect(signalWeight('release', order)).toBe(order.length);
  });
});

describe.each(Object.values(CLIENT_EDITIONS))('$key signal weights', (edition) => {
  it('lists only change types the table can hold', () => {
    for (const type of edition.signalWeights) expect(CHANGE_TYPES).toContain(type);
  });

  it('lists each type once', () => {
    expect(new Set(edition.signalWeights).size).toBe(edition.signalWeights.length);
  });
});

it('puts register changes and overdue attestations first for trustees', () => {
  expect(CLIENT_EDITIONS.smsf.signalWeights.slice(0, 2)).toEqual(['regulatory_change', 'staleness']);
});

// The narrator's forbidden words, plus the words a vendor uses to sell an upgrade.
const ADVICE =
  /\b(should|must|need to|recommend|advise|urgent|immediate|critical|important|significant|concerning|safe|unsafe|risky|avoid|fix(es|ed)?|update now|upgrade)\b/i;

describe('signalFacts', () => {
  const none = { release: null, advisory: null };

  it('says nothing for a change with no published facts', () => {
    expect(signalFacts(none)).toEqual({ facts: [], terms: [] });
    expect(signalFacts({ ...none, release: { prerelease: false, notes: null } })).toEqual({
      facts: [],
      terms: [],
    });
  });

  it('attributes every release fact to the release notes', () => {
    const { facts, terms } = signalFacts({
      advisory: null,
      release: {
        prerelease: true,
        notes: {
          mentionsSecurity: true,
          mentionsBreakingChange: true,
          advisoryIds: ['CVE-2026-31337', 'GHSA-cfgh-23f4-mpqr'],
        },
      },
    });

    expect(facts).toEqual([
      'Pre-release',
      'Release notes mention security',
      'Release notes mention a breaking change',
      'Release notes name CVE-2026-31337, GHSA-cfgh-23f4-mpqr',
    ]);
    expect(terms.sort()).toEqual(['advisoryIds', 'prerelease', 'releaseNotes']);
  });

  it("gives an advisory's fields as the publisher wrote them", () => {
    const { facts, terms } = signalFacts({
      release: null,
      advisory: { severity: 'high', affectedRange: '< 5.6.0', patchedVersions: '5.6.0' },
    });

    expect(facts).toEqual([
      'Severity set by the publisher: high',
      'Affected versions: < 5.6.0',
      'Patched versions: 5.6.0',
    ]);
    expect(terms.sort()).toEqual(['advisoryIds', 'severity']);
  });

  it('never turns a fact into advice or a judgment', () => {
    const { facts } = signalFacts({
      release: {
        prerelease: true,
        notes: { mentionsSecurity: true, mentionsBreakingChange: true, advisoryIds: ['CVE-2026-1234'] },
      },
      advisory: { severity: 'high', affectedRange: '< 1.0', patchedVersions: '1.0' },
    });

    for (const line of facts) expect(line).not.toMatch(ADVICE);
  });
});

describe('the plain explanations', () => {
  it('explain every change type the table can hold', () => {
    expect(Object.keys(SIGNAL_EXPLANATIONS).sort()).toEqual([...CHANGE_TYPES].sort());
  });

  it('describe what happened and never what to do about it', () => {
    const all = [
      ...Object.values(SIGNAL_EXPLANATIONS),
      ...Object.values(SIGNAL_TERMS).map((entry) => entry.meaning),
    ];
    for (const text of all) expect(text).not.toMatch(ADVICE);
  });

  it('stay short enough to read at a glance', () => {
    for (const text of Object.values(SIGNAL_EXPLANATIONS)) expect(text.length).toBeLessThanOrEqual(220);
  });
});
