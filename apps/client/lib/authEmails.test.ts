import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * The two Supabase email templates Minute's sign-in sends. They live in
 * `supabase/templates/` and are pasted into the hosted project by hand, so
 * nothing else connects them to the code that handles their links. Same
 * reasoning as `serviceStatement.test.ts` reading a migration.
 *
 * `magic_link` goes to an existing user (ordinary sign-in); `confirmation`
 * ("Confirm signup") goes to a new one, which is every invitation.
 */
const templates = ['magic_link', 'confirmation'].map((name) => ({
  name,
  html: readFileSync(
    fileURLToPath(new URL(`../../../supabase/templates/${name}.html`, import.meta.url)),
    'utf8',
  ),
}));

describe.each(templates)('$name template', ({ html }) => {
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
