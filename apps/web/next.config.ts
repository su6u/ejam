import path from "node:path";
import type { NextConfig } from "next";
import { Agentation as AgentationStub } from "./src/lib/agentation-stub";

void AgentationStub;

const monorepoRoot = path.join(import.meta.dirname, "../..");

const isProd = process.env.NODE_ENV === "production";

/**
 * Vercel's edge network negotiates brotli/gzip itself — verified on the deployed
 * build: HTML and every `/_next/static/chunks/*.js` response comes back with
 * `content-encoding: br`. Next's own compressor would only duplicate that work
 * and buffer the stream, so it stays off on Vercel. Everywhere else (a plain
 * `next start` box with no reverse proxy) nothing else compresses, so leave the
 * built-in compressor on there.
 */
const onVercel = Boolean(process.env.VERCEL);

const staticAssetCache =
  "public, max-age=2592000, stale-while-revalidate=86400";

const nextConfig: NextConfig = {
  // Trace workspace packages + data/ into serverless bundles.
  outputFileTracingRoot: monorepoRoot,
  outputFileTracingIncludes: {
    // The predictor route reads parquet + manifest files from ../../data at
    // request time, so that tree has to be traced into the function bundle.
    // Add routes here, never narrow this glob: a missing data file surfaces as
    // a 500 at runtime, not as a build error.
    "/api/predict/[exam_id]": ["./data/**/*", "../../data/**/*"],
  },
  images: {
    // Every asset under public/ is already sized and encoded (webp/svg), and the
    // logo is an svg that would otherwise need dangerouslyAllowSVG. Routing them
    // through /_next/image would add a hop and a resize for no gain.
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
    /**
     * Rewrites named imports from a barrel package to its per-symbol modules at
     * build time. `@base-ui/react` is the only dependency here that ships one
     * module per component and is *not* already in Next 16's default list
     * (`lucide-react` and `recharts` are; `motion`, `sonner`, `zod` and
     * `@tanstack/*` have no per-symbol module paths, so a rewrite for them would
     * be a no-op). We already import `@base-ui/react/*` subpaths directly — this
     * keeps a future root-barrel import from pulling every component in.
     */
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
