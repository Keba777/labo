import type { NextConfig } from 'next';

const API = process.env.API_INTERNAL_URL || 'http://localhost:4200';

const config: NextConfig = {
  output: 'standalone',
  reactStrictMode: true,
  poweredByHeader: false,
  // In dev (and inside Docker) the browser always talks to its own origin;
  // Next proxies /api to Express so auth cookies stay first-party.
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${API}/api/:path*` }];
  },
  images: { formats: ['image/avif', 'image/webp'] },
  experimental: { optimizePackageImports: ['@phosphor-icons/react', 'recharts', 'date-fns'] },
};

export default config;
