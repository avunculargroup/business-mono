import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: [
    '@platform/data',
    '@platform/data-supabase',
    '@platform/db',
    '@platform/shared',
    '@platform/ui',
  ],
  experimental: {
    // Keep a page you have just seen for 30 s in the browser's router cache, so
    // Back, or returning to the list you just left, shows it at once instead of
    // the loading screen and a fresh round trip. Next 15 keeps dynamic pages
    // for 0 s by default. Server actions that call revalidatePath still clear
    // it, and the live lists refresh themselves over Realtime.
    staleTimes: {
      dynamic: 30,
    },
  },
};

export default nextConfig;
