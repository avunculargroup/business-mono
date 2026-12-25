// Tokens first: globals.css and every *.module.css consume them. Same import
// order as apps/web and apps/demo — Minute is the platform's design system
// applied to a client surface, not a second one.
import '@platform/ui/tokens.css';
import './globals.css';
import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';

/**
 * Fonts are self-hosted rather than linked from Google, matching `apps/demo`.
 *
 * The reason here is different from the demo's. This is an authenticated app
 * behind a login, so nobody is evaluating whether it works offline — but a
 * subscriber may well open it on conference wifi in a board meeting, which is
 * the exact moment a blocking stylesheet in `<head>` is worst. `next/font`
 * serves the faces from this app's own origin, so there is no third-party
 * request in the critical path.
 *
 * The faces are committed in `./fonts` (the demo's latin subsets and OFL
 * files) and read by `next/font/local`, so the build never fetches them either.
 * `next/font/google` fetched at build time, and now and then Google's reply
 * made it fail with "TypeError: Cannot read properties of null (reading '1')".
 * Each file is a variable font, so one file per style covers every weight.
 */
const display = localFont({
  src: [
    { path: './fonts/PlayfairDisplay-latin.woff2', weight: '400 700', style: 'normal' },
    { path: './fonts/PlayfairDisplay-Italic-latin.woff2', weight: '400 700', style: 'italic' },
  ],
  display: 'swap',
  adjustFontFallback: 'Times New Roman',
  variable: '--font-display-loaded',
});

const body = localFont({
  src: './fonts/DMSans-latin.woff2',
  weight: '400 600',
  style: 'normal',
  display: 'swap',
  variable: '--font-body-loaded',
});

const mono = localFont({
  src: './fonts/JetBrainsMono-latin.woff2',
  weight: '400 500',
  style: 'normal',
  display: 'swap',
  adjustFontFallback: false,
  variable: '--font-mono-loaded',
});

/**
 * Run Minute's server in Tokyo (hnd1), next to the Supabase project.
 *
 * Minute's server talks to nothing but Supabase, and the database is in
 * ap-northeast-1. From the default region (Washington DC) each call crossed
 * the Pacific, about 150 ms a time, and The Brief makes eight in a row. Set
 * here, the layout passes it to every page below it; the two route handlers
 * set it themselves because a route handler has no layout.
 */
export const preferredRegion = 'hnd1';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export const metadata: Metadata = {
  // The product name, not the directory name. Minute is what subscribers see;
  // `client` is what the repository calls it.
  title: {
    default: 'Minute',
    template: '%s · Minute',
  },
  description:
    'Minute, by Bitcoin Treasury Solutions. A monitored, sourced view of the landscape, '
    + 'and the artefacts a finance professional needs to take it into a room.',
  // Invite-only and paid. There is nothing here for a search engine, and a
  // subscriber's surface being indexable would be a surprise to them.
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en-AU"
      className={`${display.variable} ${body.variable} ${mono.variable}`}
    >
      <body>{children}</body>
    </html>
  );
}
