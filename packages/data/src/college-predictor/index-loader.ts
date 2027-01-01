/**
 * shared JoSAA/CSAB index loader — loads manifest-pinned predictor_index parquet
 * verifies sha256 before read so provenance declared in the API is enforced at load time
 **/

import {
  assertResolvedDataset,
  manifestPathToDataRoot,
  verifyDatasetSha256,
} from "../dependency-resolver/dataset-path";
import { readParquetRows } from "./duckdb-parquet";
import type { CollegePredictorIndexRow } from "./engine";

export type PredictorIndexDeps = {
  resolvedDatasets: Array<{
    dataset: string;
    path: string;
    sha256: string;
  }>;
};

/**
 * parsed index rows keyed by manifest dataset path + sha256 — the index only changes when
 * the data pipeline rebuilds it, so the sha256 is the cache generation
 */
const _indexCache = new Map<string, CollegePredictorIndexRow[]>();
/** concurrent loads of the same generation share one parquet read + parse */
const _indexLoads = new Map<string, Promise<CollegePredictorIndexRow[]>>();

function cacheKeyForDataset(path: string, sha256: string): string {
  return `${path}:${sha256}`;
}

export async function getPredictorIndexFromDeps(
  deps: PredictorIndexDeps,
  dataset = "predictor_index",
): Promise<CollegePredictorIndexRow[]> {
  const entry = assertResolvedDataset(deps.resolvedDatasets, dataset);
  const key = cacheKeyForDataset(entry.path, entry.sha256);
  const cached = _indexCache.get(key);
  if (cached) return cached;

  const inFlight = _indexLoads.get(key);
  if (inFlight) return inFlight;

  const load = (async () => {
    verifyDatasetSha256(entry.path, entry.sha256);
    const filePath = manifestPathToDataRoot(entry.path);
    const rows = await readParquetRows<CollegePredictorIndexRow>(filePath);
    _indexCache.set(key, rows);
    return rows;
  })();

  _indexLoads.set(key, load);
  try {
    return await load;
  } finally {
    _indexLoads.delete(key);
  }
}

/** @deprecated use getPredictorIndexFromDeps — kept for scripts that run outside the API */
export async function getJosaaIndex(): Promise<CollegePredictorIndexRow[]> {
  const { join, resolve } = await import("node:path");
  const { resolveDataRoot } = await import("../data-root");
  const indexPath = resolve(
    process.env.EJAM_DIST_DATA_ROOT ??
      join(resolveDataRoot(), "tools", "college-predictor", "josaa"),
    "predictor-index.parquet",
  );
  const rows = await readParquetRows<CollegePredictorIndexRow>(indexPath);
  return rows;
}

/** exposed for tests only — resets the module-level cache */
export function _resetPredictorIndexCache(): void {
  _indexCache.clear();
  _indexLoads.clear();
}

/** @deprecated alias for _resetPredictorIndexCache */
export function _resetJosaaIndexCache(): void {
  _resetPredictorIndexCache();
}
