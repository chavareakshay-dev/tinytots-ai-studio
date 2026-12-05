import type { NextConfig } from "next";
import path from "node:path";
import { config as loadEnv } from "dotenv";

// The repository keeps a single .env at the root so Prisma CLI and Next.js
// share one source of truth. Existing process.env values always win.
loadEnv({ path: path.resolve(process.cwd(), "../../.env") });
loadEnv({ path: path.resolve(process.cwd(), ".env") });

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // The E2E server is reached via 127.0.0.1; keep dev asset requests same-origin.
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  transpilePackages: [
    "@tinytots/shared",
    "@tinytots/validation",
    "@tinytots/database",
    "@tinytots/ai-core",
    "@tinytots/video-engine",
  ],
  serverExternalPackages: ["@prisma/client"],
  experimental: {
    optimizePackageImports: ["lucide-react"],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), payment=()",
          },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
        ],
      },
      {
        source: "/sw.js",
        headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }],
      },
    ];
  },
};

export default nextConfig;
