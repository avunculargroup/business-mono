import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';

// Drift guard: the mark in the top bar, on the sign-in page and in the browser
// tab must be the design skill's mark, byte for byte. `public/bts-logo.svg` and
// `app/icon.svg` are deliberate copies because Next serves `public/` and the
// `app/icon` convention, and the skill folder is outside the app. Change all
// three in the same commit. `app/favicon.ico` and `app/apple-icon.png` are
// rasterised from the same file; regenerate them when it changes.
const APP_SVG = join(import.meta.dirname, '..', 'public', 'bts-logo.svg');
const ICON_SVG = join(import.meta.dirname, '..', 'app', 'icon.svg');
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

describe('app/icon.svg', () => {
  it('is identical to the bts-design skill asset', () => {
    expect(readFileSync(ICON_SVG, 'utf8')).toBe(readFileSync(SKILL_SVG, 'utf8'));
  });
});
