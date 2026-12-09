/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: false, // react-leaflet + React 19 double-mount in dev breaks map init
  devIndicators: false,
  outputFileTracingIncludes: { "/**": ["./data/processed/**"] },
};
export default nextConfig;
