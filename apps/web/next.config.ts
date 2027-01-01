import path from "node:path";
import type { NextConfig } from "next";
import { Agentation as AgentationStub } from "./src/lib/agentation-stub";

void AgentationStub;

const monorepoRoot = path.join(import.meta.dirname, "../..");

const isProd = process.env.NODE_ENV === "production";

/**
 * Vercel's edge already serves brotli, so Next's compressor would only buffer the stream
 * there; a plain `next start` host has nothing else compressing, so it stays on elsewhere
 */
const onVercel = Boolean(process.env.VERCEL);

const staticAssetCache =
  "public, max-age=2592000, stale-while-revalidate=86400";

const nextConfig: NextConfig = {
  outputFileTracingRoot: monorepoRoot,
  outputFileTracingIncludes: {
    // the predictor route reads parquet and manifest files at request time; never narrow
    // this glob, a missing data file surfaces as a 500 at runtime, not as a build error
    "/api/predict/[exam_id]": ["./data/**/*", "../../data/**/*"],
  },
  images: {
    // every asset under public/ is already sized and encoded, and the svg logo would
    // otherwise need dangerouslyAllowSVG
    unoptimized: true,
  },
  compress: !onVercel,
  async headers() {
    return [
      {
        source: "/media/:path*",
        headers: [{ key: "Cache-Control", value: staticAssetCache }],
      },
      {
        source: "/exams/:path*",
        headers: [{ key: "Cache-Control", value: staticAssetCache }],
      },
      {
        source: "/icons/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=604800, must-revalidate",
          },
        ],
      },
      {
        source: "/identity/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=604800, must-revalidate",
          },
        ],
      },
    ];
  },
  experimental: {
    // the only dependency with per-component modules that Next does not rewrite by default;
    // keeps a root-barrel import from pulling in every component
    optimizePackageImports: ["@base-ui/react"],
  },
  turbopack: {
    resolveAlias: isProd
      ? {
          agentation: "./src/lib/agentation-stub.ts",
        }
      : {},
  },
};

export default nextConfig;
