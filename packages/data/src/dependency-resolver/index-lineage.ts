/**
 * runtime reader for index lineage sidecars — Node-only
 * sidecars are written at index build time; cutoffs appear as linked provenance
 */

import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { resolveDataRoot } from "../data-root";

const IndexLineageEntry = z.object({
  path: z.string(),
  sha256: z.string(),
});

const IndexLineageReference = IndexLineageEntry.extend({
  dataset: z.string(),
});

export const IndexLineage = z.object({
  index_dataset: z.string(),
  built_at: z.string(),
  manifest_version: z.string().optional(),
  source_cutoffs: z.array(IndexLineageEntry),
  source_references: z.array(IndexLineageReference).optional(),
  model_configuration: IndexLineageEntry.optional(),
});
export type IndexLineage = z.infer<typeof IndexLineage>;

function dataRoot(): string {
  return resolveDataRoot();
}

/**
 * every prediction response carries the sidecar, so it is parsed once per file version
 * (path + mtime + size) instead of read, parsed and validated on every request
 */
const _sidecarCache = new Map<
  string,
  { version: string; lineage: IndexLineage | null }
>();

export function readIndexLineageSidecar(
  indexManifestPath: string,
): IndexLineage | null {
  const sidecarPath = indexManifestPath.replace(/\.parquet$/, ".lineage.json");
  const absolute = join(dataRoot(), sidecarPath);
  let version: string;
  try {
    const stat = statSync(absolute);
    version = `${stat.mtimeMs}:${stat.size}`;
  } catch {
    _sidecarCache.delete(absolute);
    return null;
  }
  const cached = _sidecarCache.get(absolute);
  if (cached && cached.version === version) return cached.lineage;
  let lineage: IndexLineage | null = null;
  try {
    const parsed = IndexLineage.safeParse(
      JSON.parse(readFileSync(absolute, "utf-8")),
    );
    lineage = parsed.success ? parsed.data : null;
  } catch {
    lineage = null;
  }
  _sidecarCache.set(absolute, { version, lineage });
  return lineage;
}
