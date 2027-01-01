/**
 * per-index memo of the registry-enriched rows each JEE predictor works on, so the row copy
 * happens once per loaded index instead of on every request
 * safe to share across requests because nothing downstream mutates the rows
 */
import type { CollegePredictorIndexRow } from "@ejam/data/college-predictor";

type Enricher = (
  rows: CollegePredictorIndexRow[],
) => CollegePredictorIndexRow[];

const memo = new WeakMap<
  CollegePredictorIndexRow[],
  Map<string, CollegePredictorIndexRow[]>
>();

export function memoizedRows(
  allRows: CollegePredictorIndexRow[],
  subset: string,
  build: Enricher,
): CollegePredictorIndexRow[] {
  let bySubset = memo.get(allRows);
  if (!bySubset) {
    bySubset = new Map();
    memo.set(allRows, bySubset);
  }
  const cached = bySubset.get(subset);
  if (cached) return cached;
  const rows = build(allRows);
  bySubset.set(subset, rows);
  return rows;
}
