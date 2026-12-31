/** @type {import('next').NextConfig} */
// ESLint is not installed/configured in this repository yet. CI runs TypeScript
// and security regression checks separately; add ESLint before making it a build gate.
const nextConfig = {
  eslint: {
    ignoreDuringBuilds: true,
  },
};

module.exports = nextConfig;
