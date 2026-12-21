/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@krikbuzz/config', '@krikbuzz/shared-types', '@krikbuzz/validation'],
  poweredByHeader: false,
};

module.exports = nextConfig;
