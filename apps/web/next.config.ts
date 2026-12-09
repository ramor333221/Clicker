import type { NextConfig } from 'next';
import { resolve } from 'node:path';

const apiUrl = process.env.API_URL ?? 'http://localhost:3001';
/** Forward /api to the API: always in development, and in a build made with API_URL (end-to-end tests). */
const proxyApi = process.env.NODE_ENV === 'development' || Boolean(process.env.API_URL);

const config: NextConfig = {
  // The Docker image sets BUILD_STANDALONE=1 for a small, self-contained server.
  // Local Windows builds skip it: standalone output needs symlink permission there.
  ...(process.env.BUILD_STANDALONE === '1'
    ? { output: 'standalone' as const, outputFileTracingRoot: resolve(__dirname, '../..') }
    : {}),
  reactStrictMode: true,
  poweredByHeader: false,
  transpilePackages: ['@klikerim/contracts', '@klikerim/domain'],
  // Locally the dashboard (port 3000) forwards API calls to the API (port 3001), so the session
  // cookie stays same-origin. In production Caddy does this routing.
  async rewrites() {
    return proxyApi ? [{ source: '/api/:path*', destination: `${apiUrl}/api/:path*` }] : [];
  },
};

export default config;
