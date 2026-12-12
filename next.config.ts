import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Keep tracing scoped to this app, not a parent folder with another lockfile.
  outputFileTracingRoot: process.cwd(),
};

export default nextConfig;
