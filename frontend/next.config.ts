import path from 'node:path';
import type { NextConfig } from 'next';

const backendUrl = process.env.BACKEND_URL ?? 'http://localhost:4000';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Pin the workspace root so a stray lockfile in a parent folder can't change module resolution.
  turbopack: { root: path.resolve(import.meta.dirname) },
  poweredByHeader: false,
  // The browser only ever talks to this origin; Next.js proxies API and upload requests to Express.
  // Cookies (session + CSRF) therefore stay first-party and SameSite=Lax works without CORS.
  async rewrites() {
    return [
      { source: '/api/v1/:path*', destination: `${backendUrl}/api/v1/:path*` },
      { source: '/uploads/:path*', destination: `${backendUrl}/uploads/:path*` },
    ];
  },
  sassOptions: {
    quietDeps: true,
    silenceDeprecations: ['import', 'global-builtin', 'color-functions', 'mixed-decls', 'legacy-js-api', 'if-function'],
  },
  images: { unoptimized: true },
};

export default nextConfig;
