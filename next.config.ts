import type { NextConfig } from 'next';

// One static route, exported to plain files for static hosting.
// PREVIEW=1 makes asset URLs relative so the same build can run from a sub-path.
const config: NextConfig = {
  output: 'export',
  reactStrictMode: true,
  images: { unoptimized: true },
  assetPrefix: process.env.PREVIEW ? '.' : undefined,
  distDir: process.env.PREVIEW ? '.next-preview' : '.next',
};
export default config;
