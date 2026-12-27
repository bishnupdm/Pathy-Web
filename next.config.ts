import path from "node:path";
import type { NextConfig } from "next";

/**
 * Where requests for the API go when it shares this application's address
 * (docs/DEPLOYMENT.md, "One address"). Read while building.
 */
const apiUrl = process.env.API_URL?.replace(/\/+$/, "");
if (process.env.NEXT_PUBLIC_API_URL === "/" && !apiUrl) {
  throw new Error("NEXT_PUBLIC_API_URL is / so API_URL must say where the API is.");
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // labman-web has its own nested .git (for a standalone Vercel deploy),
  // so Turbopack's git-boundary root detection stops here and can't see
  // the npm workspace root one level up, where `next` is hoisted into
  // node_modules. Point it there explicitly.
  turbopack: { root: path.join(__dirname, "..") },
  // Fail the production build on type errors rather than shipping them
  // (docs/PHASES.md §34: never ignore TypeScript errors). Linting is a
  // separate step — Next.js 16 removed `next lint`.
  typescript: { ignoreBuildErrors: false },
  // A report PDF is drawn while the reader waits, past the usual 30 seconds.
  experimental: { proxyTimeout: 180_000 },
  async rewrites() {
    if (!apiUrl) return [];
    return [
      { source: "/api/v1/:path*", destination: `${apiUrl}/api/v1/:path*` },
      { source: "/health", destination: `${apiUrl}/health` },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
        ],
      },
    ];
  },
};

export default nextConfig;
