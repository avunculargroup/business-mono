import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { MINUTE_AUTH_TEMPLATES, renderMinuteAuthTemplate } from '@platform/shared';

/**
 * The two Supabase email templates Minute's sign-in sends. They live in
 * `supabase/templates/` and are pasted into the hosted project by hand, so
 * nothing else connects them to the code that handles their links. Same
 * reasoning as `serviceStatement.test.ts` reading a migration.
 *
 * `magic_link` goes to an existing user (ordinary sign-in); `confirmation`
 * ("Confirm signup") goes to a new one, which is every invitation.
 *
 * Both are generated from the shared Minute email layout in
 * `@platform/shared` (`src/minuteEmail/auth.ts`), so they match every other
 * email a subscriber gets. Run with UPDATE_EMAIL_TEMPLATES=1 to rewrite the
 * files from it; every other run fails if a file and its source disagree.
 */
const fileFor = (name: string) =>
  fileURLToPath(new URL(`../../../supabase/templates/${name}.html`, import.meta.url));

if (process.env.UPDATE_EMAIL_TEMPLATES) {
  for (const name of MINUTE_AUTH_TEMPLATES) {
    writeFileSync(fileFor(name), renderMinuteAuthTemplate(name).html);
  }
}

const templates = MINUTE_AUTH_TEMPLATES.map((name) => ({
  name,
  html: readFileSync(fileFor(name), 'utf8'),
}));

const configToml = readFileSync(
  fileURLToPath(new URL('../../../supabase/config.toml', import.meta.url)),
  'utf8',
);

describe.each(templates)('$name template', ({ name, html }) => {
  it('is what the shared Minute email layout renders', () => {
    expect(html).toBe(renderMinuteAuthTemplate(name).html);
  });

  it('has the subject the shared layout gives it in config.toml', () => {
    expect(configToml).toContain(`subject = "${renderMinuteAuthTemplate(name).subject}"`);
  });

  it('links to /auth/confirm through RedirectTo with a token hash', () => {
    // lib/authLinks.ts gives RedirectTo a query string, so `&` is right here.
    expect(html).toContain('href="{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=email"');
  });

  it('never sends a PKCE ConfirmationURL or a SiteURL link', () => {
    // ConfirmationURL is the same-browser link this replaces; SiteURL would
    // drop the invitation token that rides on RedirectTo.
    expect(html).not.toContain('.ConfirmationURL');
    expect(html).not.toContain('.SiteURL');
  });

  it('carries the code for signing in on another device', () => {
    expect(html).toContain('{{ .Token }}');
  });

  it('loads its images from Minute, which serves them without a session', () => {
    for (const [, src] of html.matchAll(/<img[^>]*src="([^"]+)"/g)) {
      expect(src).toMatch(/^https:\/\/minute\.btreasury\.com\.au\/[^/]+\.png$/);
    }
  });

  it('names the company by its trading name in the endorsement line', () => {
    expect(html).toContain('by Bitcoin Treasury Solutions');
  });
});
