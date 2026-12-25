import { describe, it, expect } from 'vitest';
import { readReleaseNotes } from './releaseNotes.js';

describe('readReleaseNotes', () => {
  it('returns null when there are no notes, which differs from notes that mention nothing', () => {
    expect(readReleaseNotes(null)).toBeNull();
    expect(readReleaseNotes(undefined)).toBeNull();
    expect(readReleaseNotes('   \n')).toBeNull();
    expect(readReleaseNotes('Updated translations.')).toEqual({
      mentions_security: false,
      mentions_breaking_change: false,
      advisory_ids: [],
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

  it('keeps none of the text', () => {
    const facts = readReleaseNotes('Critical security fix — update immediately!')!;
    expect(JSON.stringify(facts)).not.toMatch(/critical|immediately|fix/i);
  });
});
