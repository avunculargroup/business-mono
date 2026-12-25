// Tokens first: globals.css and every *.module.css consume them.
import '@platform/ui/tokens.css';
import './globals.css';
import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';

// Fonts are self-hosted by next/font rather than linked from Google. A Google
// stylesheet in <head> blocked the first paint until Google answered; these are
// served from HQ's own origin and preloaded. The tokens pick them up through
// the --font-*-loaded names (packages/ui/src/tokens.css).
//
// The faces are committed in ./fonts (the same latin subsets and OFL files as
// apps/demo) and read by next/font/local, so the build never fetches them.
// next/font/google fetched at build time, and now and then Google's reply made
// it fail with "TypeError: Cannot read properties of null (reading '1')",
// which took a production deploy down with it (25 Dec, after PR 516).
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

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  title: 'BTS HQ - Internal Operations',
  description: 'BTS HQ - Internal Operations',
  icons: {
    icon: [
      { url: '/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
      { url: '/favicon-16x16.png', sizes: '16x16', type: 'image/png' },
    ],
    apple: '/apple-touch-icon.png',
  },
  manifest: '/site.webmanifest',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
