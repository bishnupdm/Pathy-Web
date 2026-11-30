import path from "node:path";
import type { NextConfig } from "next";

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
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
