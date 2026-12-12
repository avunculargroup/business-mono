import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';

// Drift guard: the mark in the top bar must be the design skill's mark, byte
// for byte. `public/bts-logo.svg` is a deliberate copy because Next serves
// `public/` and the skill folder is outside the app. Change both in the same
// commit.
const APP_SVG = join(import.meta.dirname, '..', 'public', 'bts-logo.svg');
const SKILL_SVG = join(
  import.meta.dirname,
  '..',
  '..',
  '..',
  '.claude/skills/bts-design/assets/bts-logo.svg',
);

describe('public/bts-logo.svg', () => {
  it('is identical to the bts-design skill asset', () => {
    expect(readFileSync(APP_SVG, 'utf8')).toBe(readFileSync(SKILL_SVG, 'utf8'));
  });
});
