import { describe, it, expect } from 'vitest';
import { readHighlights, readReleaseNotes } from './releaseNotes.js';

describe('readReleaseNotes', () => {
  it('returns null when there are no notes, which differs from notes that mention nothing', () => {
    expect(readReleaseNotes(null)).toBeNull();
    expect(readReleaseNotes(undefined)).toBeNull();
    expect(readReleaseNotes('   \n')).toBeNull();
    expect(readReleaseNotes('Updated translations.')).toEqual({
      mentions_security: false,
      mentions_breaking_change: false,
      advisory_ids: [],
      highlights: ['Updated translations.'],
    });
  });

  it('flags notes that talk about security', () => {
    expect(readReleaseNotes('Security: hardened the USB stack.')!.mentions_security).toBe(true);
    expect(readReleaseNotes('Addresses two vulnerabilities in signing.')!.mentions_security).toBe(true);
    expect(readReleaseNotes('No known exploit.')!.mentions_security).toBe(true);
  });

  it('does not match security inside another word', () => {
    expect(readReleaseNotes('Insecurity of the old backup format is documented.')!.mentions_security).toBe(false);
  });

  it('reads CVE and GHSA ids in canonical form, once each', () => {
    const facts = readReleaseNotes(
      'Fixes cve-2026-1234 and CVE-2026-1234, see GHSA-CFGH-23f4-mpqr and CVE-2025-987654.',
    )!;

    expect(facts.advisory_ids).toEqual(['CVE-2026-1234', 'CVE-2025-987654', 'GHSA-cfgh-23f4-mpqr']);
    // An advisory id is a mention of security even where the word is absent.
    expect(facts.mentions_security).toBe(true);
  });

  it('ignores strings that only look like advisory ids', () => {
    expect(readReleaseNotes('Build CVE-26-1 and GHSA-0000-0000-0000.')!.advisory_ids).toEqual([]);
  });

  it('caps the ids it keeps', () => {
    const body = Array.from({ length: 15 }, (_, i) => `CVE-2026-${1000 + i}`).join(' ');
    expect(readReleaseNotes(body)!.advisory_ids).toHaveLength(10);
  });

  it('flags a breaking change however it is written', () => {
    expect(readReleaseNotes('BREAKING CHANGE: new backup format')!.mentions_breaking_change).toBe(true);
    expect(readReleaseNotes('Breaking-changes are listed below')!.mentions_breaking_change).toBe(true);
    expect(readReleaseNotes('Nothing is breaking here')!.mentions_breaking_change).toBe(false);
  });

  it('keeps none of the persuasive text', () => {
    const facts = readReleaseNotes('Critical security fix — update immediately!')!;
    expect(JSON.stringify(facts)).not.toMatch(/critical|immediately|fix/i);
  });
});

describe('readHighlights', () => {
  const GENERATED = [
    "## What's Changed",
    '* Add coin control to the send screen by @alice in https://github.com/o/r/pull/412',
    '* Fix Trezor Safe 5 signing for **Taproot** inputs (#418)',
    '- [Docs] Update the [backup guide](https://example.com/guide)',
    '* Bump electron from 1.2.3 to 1.2.4 in a1b2c3d4e5',
    '',
    '## New Contributors',
    '* @bob made their first contribution in https://github.com/o/r/pull/400',
    '',
    '**Full Changelog**: https://github.com/o/r/compare/v1...v2',
  ].join('\n');

  it('reads the list items as plain text, without links, credits or refs', () => {
    expect(readHighlights(GENERATED)).toEqual([
      'Add coin control to the send screen',
      'Fix Trezor Safe 5 signing for Taproot inputs',
      '[Docs] Update the backup guide',
      'Bump electron from 1.2.3 to 1.2.4',
    ]);
  });

  it('stops at boilerplate sections, so contributors and checksums are not the release', () => {
    expect(readHighlights(GENERATED).join(' ')).not.toMatch(/contribution|Full Changelog/);
    expect(readHighlights('- New fee screen\n## SHA256 checksums\n- abc  sparrow.dmg')).toEqual([
      'New fee screen',
    ]);
  });

  it('drops items that urge or rate rather than describe', () => {
    expect(
      readHighlights('- Critical fix, please update immediately\n- Users should upgrade now\n- Adds BIP-388 wallet policies'),
    ).toEqual(['Adds BIP-388 wallet policies']);
  });

  it('falls back to the first plain lines when the notes have no list', () => {
    expect(
      readHighlights('Bitcoin Core 31.3 is now available.\n\nThis release includes bug fixes and translation updates.'),
    ).toEqual(['Bitcoin Core 31.3 is now available.', 'This release includes bug fixes and translation updates.']);
  });

  it('caps the count and the length of each item', () => {
    const many = Array.from({ length: 10 }, (_, i) => `- Change number ${i} to the wallet`).join('\n');
    expect(readHighlights(many)).toHaveLength(6);
    const long = readHighlights(`- ${'word '.repeat(60)}`)[0];
    expect(long.length).toBeLessThanOrEqual(141);
    expect(long.endsWith('…')).toBe(true);
  });
});
