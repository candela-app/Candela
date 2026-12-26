/** @type {import('next').NextConfig} */
process.env.NEXT_IGNORE_INCORRECT_LOCKFILE = '1';

const path = require('path');
const backendUrl = process.env.BACKEND_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

// A live website whose sign-in buttons or contact form point at localhost is worse than a failed deploy.
if (process.env.VERCEL && process.env.VERCEL_ENV !== 'preview') {
  if (!process.env.NEXT_PUBLIC_APP_URL) throw new Error('Set NEXT_PUBLIC_APP_URL to the application address.');
  if (backendUrl.includes('localhost')) throw new Error('Set BACKEND_URL to the backend address.');
}

module.exports = {
  reactStrictMode: true,
  transpilePackages: ['@candela/shared'],
  webpack: (config) => {
    config.resolve.alias['@candela/shared/assets'] = path.resolve(__dirname, '../../packages/shared/assets');
    return config;
  },
  // The contact form is the only thing here that talks to the backend.
  async rewrites() {
    return [{ source: '/api/contact', destination: `${backendUrl}/api/contact` }];
  },
};
