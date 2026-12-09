import type { NextConfig } from 'next';
import { resolve } from 'node:path';

const config: NextConfig = {
  // The Docker image sets BUILD_STANDALONE=1 for a small, self-contained server.
  // Local Windows builds skip it: standalone output needs symlink permission there.
  ...(process.env.BUILD_STANDALONE === '1'
    ? { output: 'standalone' as const, outputFileTracingRoot: resolve(__dirname, '../..') }
    : {}),
  reactStrictMode: true,
  poweredByHeader: false,
};

export default config;
