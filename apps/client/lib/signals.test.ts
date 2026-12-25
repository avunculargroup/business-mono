import { describe, expect, it } from 'vitest';
import { EcosystemChangeType } from '@platform/shared';
import { CLIENT_EDITIONS } from './client-editions';
import { SIGNAL_LABELS, releaseFacts, signalLabel, signalWeight } from './signals';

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
    expect(signalLabel('staleness')).toBe('Attestation overdue');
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

describe('releaseFacts', () => {
  it('says nothing for a change that is not a release', () => {
    expect(releaseFacts(null)).toEqual([]);
  });

  it('says nothing when a release had no notes and is not a pre-release', () => {
    expect(releaseFacts({ prerelease: false, notes: null })).toEqual([]);
  });

  it('attributes every fact to the release notes', () => {
    expect(
      releaseFacts({
        prerelease: true,
        notes: {
          mentionsSecurity: true,
          mentionsBreakingChange: true,
          advisoryIds: ['CVE-2026-31337', 'GHSA-cfgh-23f4-mpqr'],
        },
      }),
    ).toEqual([
      'Pre-release',
      'Release notes mention security',
      'Release notes mention a breaking change',
      'Release notes name CVE-2026-31337, GHSA-cfgh-23f4-mpqr',
    ]);
  });

  it('never turns a fact into advice or a judgment', () => {
    // The narrator's forbidden list, plus the words a vendor uses to sell an upgrade.
    const forbidden = /\b(should|must|need to|recommend|advise|urgent|immediate|critical|important|safe|unsafe|risky|fix(es|ed)?|patch(ed)?|update now|upgrade)\b/i;
    const all = releaseFacts({
      prerelease: true,
      notes: { mentionsSecurity: true, mentionsBreakingChange: true, advisoryIds: ['CVE-2026-1234'] },
    });

    for (const line of all) expect(line).not.toMatch(forbidden);
  });
});
