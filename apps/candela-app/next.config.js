/** @type {import('next').NextConfig} */
process.env.NEXT_IGNORE_INCORRECT_LOCKFILE = '1';

const path = require('path');
const backendUrl = process.env.BACKEND_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

const websiteUrl = (process.env.NEXT_PUBLIC_WEBSITE_URL || 'http://localhost:3002').replace(/\/+$/, '');

// The public pages live on the website. Going live without its address would send their old links to localhost.
if (process.env.VERCEL && process.env.VERCEL_ENV !== 'preview' && !process.env.NEXT_PUBLIC_WEBSITE_URL) {
  throw new Error('Set NEXT_PUBLIC_WEBSITE_URL to the website address.');
}

const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@candela/shared', '@mediapipe/tasks-vision', 'webeyetrack', 'lottie-react'],
  webpack: (config) => {
    config.resolve.alias['@candela/shared/assets'] = path.resolve(
      __dirname,
      '../../packages/shared/assets',
    );
    config.resolve.fallback = {
      ...config.resolve.fallback,
      fs: false,
      path: false,
      crypto: false,
    };
    return config;
  },
  // Links to these pages were shared before the website had its own address.
  async redirects() {
    const website = ['/blog', '/contact', '/privacy', '/terms'].map((source) => ({
      source,
      destination: `${websiteUrl}${source}`,
      permanent: false,
    }));
    // Here rather than only in app/page.tsx, so the browser goes straight to sign-in without a blank page.
    return [{ source: '/', destination: '/login', permanent: false }, ...website];
  },
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: `${backendUrl}/api/:path*`,
      },
    ];
  },
};

module.exports = nextConfig;
