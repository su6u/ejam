#!/usr/bin/env tsx
/**
 * builds josaa predictor index from cutoff parquets
 * model from EJAM_JOSAA_MODEL: v5 (default) runs packages/predictor-model through uv,
 * v4 runs the DuckDB SQL below. prediction_year from EJAM_PREDICTION_YEAR, else the
 * season being forecast (next year's once the current season is over); v4 pool shift
 * from nta stats or env
 **/

import { execSync, spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import {
  resolveManifestVersionForBuild,
  writeIndexLineageSidecar,
} from "../../lib/index-lineage.js";
import { REPO_ROOT as ROOT } from "../../repo-root.js";
import {
  defaultPredictionYear,
  heteroSigmaFloorSql,
  inSeasonCaseSql,
  JAM_INSEASON,
  JAM_JOSAA_V4,
  JAM_JOSAA_V5,
  JAM_TUNED,
  poolMultiplierSql,
  resolvePoolShiftPct,
  yearWeightsCaseSql,
} from "./model-config.js";

const JOSAA_CUTOFFS = path.join(
  ROOT,
  "data",
  "datasets",
  "engineering",
  "jee",
  "josaa",
  "cutoffs",
);
const OUTPUT_DIR = path.join(
  ROOT,
  "data",
  "tools",
  "college-predictor",
  "josaa",
);
const OUTPUT_FILE = path.join(OUTPUT_DIR, "predictor-index.parquet");

function latestCutoffYear(): number {
  const years = fs
    .readdirSync(JOSAA_CUTOFFS)
    .filter((d) => d.startsWith("year="))
    .map((d) => Number.parseInt(d.slice(5), 10))
    .filter(Number.isFinite);
  return Math.max(...years);
}

function resolvePredictionYear(): number {
  const raw = process.env.EJAM_PREDICTION_YEAR;
  if (!raw) return defaultPredictionYear(latestCutoffYear());
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < 2000 || parsed > 2100) {
    throw new Error(`EJAM_PREDICTION_YEAR must be a 4-digit year, got: ${raw}`);
  }
  return parsed;
}

type JosaaModel = "v4" | "v5";

function resolveModel(): JosaaModel {
  const raw = (process.env.EJAM_JOSAA_MODEL ?? "v5").toLowerCase();
  if (raw === "v4" || raw === "v5") return raw;
  throw new Error(`EJAM_JOSAA_MODEL must be v4 or v5, got: ${raw}`);
}

/**
 * jam-josaa-v5 runs offline in Python (packages/predictor-model): sibling pooling,
 * minimum-CRPS scale model, round profiles, retention. Needs uv on PATH.
 */
function buildV5(predictionYear: number): void {
  const seatMatrix = path.join(
    ROOT,
    "data",
    "datasets",
    "engineering",
    "jee",
    "josaa",
    "seat-matrix",
    `year=${predictionYear}`,
    "seat-matrix.parquet",
  );
  const reportFile = path.join(OUTPUT_DIR, "_build_report.json");
  const args = [
    "run",
    "--package",
    "ejam-predictor-model",
    "ejam-build-josaa",
    "--cutoffs",
    JOSAA_CUTOFFS,
    "--year",
    String(predictionYear),
    "--out",
    OUTPUT_FILE,
    "--report",
    reportFile,
    ...(fs.existsSync(seatMatrix) ? ["--seat-matrix", seatMatrix] : []),
    ...(process.env.EJAM_JOSAA_ROUNDS
      ? ["--rounds", process.env.EJAM_JOSAA_ROUNDS]
      : []),
  ];
  console.log(`Running uv ${args.join(" ")}`);
  const result = spawnSync("uv", args, { cwd: ROOT, stdio: "inherit" });
  if (result.error || result.status !== 0) {
    console.error(
      "v5 model build failed (is uv installed?). EJAM_JOSAA_MODEL=v4 builds the old DuckDB index.",
      result.error ?? "",
    );
    process.exit(1);
  }
  if (fs.existsSync(reportFile)) fs.unlinkSync(reportFile);
}

function findAllCutoffParquets(): string[] {
  const files: string[] = [];
  const years = fs
    .readdirSync(JOSAA_CUTOFFS)
    .filter((d) => d.startsWith("year="));
  for (const yearDir of years) {
    const rounds = fs
      .readdirSync(path.join(JOSAA_CUTOFFS, yearDir))
      .filter((d) => d.startsWith("round="));
    for (const roundDir of rounds) {
      const parquetPath = path.join(
        JOSAA_CUTOFFS,
        yearDir,
        roundDir,
        "cutoffs.parquet",
      );
      if (fs.existsSync(parquetPath)) files.push(parquetPath);
    }
  }
  return files;
}

function buildSQL(
  parquetFiles: string[],
  predictionYear: number,
  poolShiftPct: number,
): string {
  const unionParts = parquetFiles.map(
    (f) => `SELECT * FROM read_parquet('${f}')`,
  );
  const unionAll = unionParts.join("\nUNION ALL\n");
  const yearWeightCase = yearWeightsCaseSql();
  const {
    trendGapMultiplier,
    trendCapPct,
    windowSize,
    sparseYearsThreshold,
    sigmaInflation,
  } = JAM_TUNED;

  return `
CREATE TEMP TABLE raw_cutoffs AS
${unionAll};

-- normalize rounds (some years have 7, fold 7 into 6) and instype
-- the raw JoSAA PDFs encode IIITs as '3IT' — rewrite to canonical 'IIIT'
-- so no downstream code ever sees the raw artifact; CFI stays as-is
CREATE TEMP TABLE normalized AS
SELECT
  institute_id, program_id, seat_type, quota, gender,
  CASE WHEN instype = '3IT' THEN 'IIIT' ELSE instype END AS instype,
  degree, duration_years,
  year,
  LEAST(round, 6) AS round,
  closing_rank
FROM raw_cutoffs;

-- keep only the max closing_rank per (program, year, round) after normalization
CREATE TEMP TABLE deduped AS
SELECT
  institute_id, program_id, seat_type, quota, gender,
  instype, degree, duration_years,
  year, round,
  MAX(closing_rank) AS closing_rank
FROM normalized
GROUP BY institute_id, program_id, seat_type, quota, gender,
         instype, degree, duration_years, year, round;

-- jam-josaa-v4 anchor: per-year final round closing rank + late progression velocity (Formula C)
CREATE TEMP TABLE ranked_rounds AS
SELECT
  institute_id, program_id, seat_type, quota, gender,
  instype, degree, duration_years, year, round, closing_rank,
  ROW_NUMBER() OVER (
    PARTITION BY institute_id, program_id, seat_type, quota, gender, year
    ORDER BY round DESC
  ) AS rn
FROM deduped;

CREATE TEMP TABLE anchor_round AS
WITH final_r AS (
  SELECT * FROM ranked_rounds WHERE rn = 1
),
penult_r AS (
  SELECT * FROM ranked_rounds WHERE rn = 2
)
SELECT
  f.institute_id, f.program_id, f.seat_type, f.quota, f.gender,
  f.instype, f.degree, f.duration_years, f.year, f.round,
  ROUND(
    f.closing_rank + ${JAM_TUNED.monotonicAnchorAlpha} * GREATEST(0, f.closing_rank - COALESCE(p.closing_rank, f.closing_rank))
  )::INTEGER AS closing_rank
FROM final_r f
LEFT JOIN penult_r p
  ON f.institute_id = p.institute_id
  AND f.program_id = p.program_id
  AND f.seat_type = p.seat_type
  AND f.quota = p.quota
  AND f.gender = p.gender
  AND f.year = p.year;

-- last-round closing rank per year — used only for per-round trajectory columns
CREATE TEMP TABLE last_round AS
WITH ranked AS (
  SELECT *,
    ROW_NUMBER() OVER (
      PARTITION BY institute_id, program_id, seat_type, quota, gender, year
      ORDER BY round DESC
    ) AS rn
  FROM deduped
)
SELECT * FROM ranked WHERE rn = 1;

-- year weights from JAM_TUNED — Huber robust M-estimation bounds influence of anomalous years (Formula D)
CREATE TEMP TABLE year_weights AS
WITH windowed AS (
  SELECT
    institute_id, program_id, seat_type, quota, gender, year, closing_rank,
    ROW_NUMBER() OVER (
      PARTITION BY institute_id, program_id, seat_type, quota, gender
      ORDER BY year DESC
    ) AS yr
  FROM anchor_round
  QUALIFY yr <= ${windowSize}
),
group_std AS (
  SELECT
    institute_id, program_id, seat_type, quota, gender,
    STDDEV_POP(closing_rank) AS inter_year_std
  FROM windowed
  GROUP BY institute_id, program_id, seat_type, quota, gender
),
median_others AS (
  SELECT
    a.institute_id, a.program_id, a.seat_type, a.quota, a.gender, a.year,
    MEDIAN(b.closing_rank) AS med_others
  FROM windowed a
  JOIN windowed b
    ON a.institute_id = b.institute_id
    AND a.program_id = b.program_id
    AND a.seat_type = b.seat_type
    AND a.quota = b.quota
    AND a.gender = b.gender
    AND a.year != b.year
  GROUP BY a.institute_id, a.program_id, a.seat_type, a.quota, a.gender, a.year
)
SELECT
  w.institute_id, w.program_id, w.seat_type, w.quota, w.gender,
  w.year, w.yr,
  CASE
    WHEN gs.inter_year_std IS NOT NULL
      AND gs.inter_year_std > 0
      AND mo.med_others IS NOT NULL
    THEN
      ROUND(
        (CASE w.yr ${yearWeightCase} END) *
        GREATEST(${JAM_TUNED.huberMinFloor}, LEAST(1.0, (${JAM_TUNED.huberK} * gs.inter_year_std) / GREATEST(1.0, ABS(w.closing_rank - mo.med_others))))
      , 4)
    ELSE CASE w.yr ${yearWeightCase} END
  END AS w
FROM windowed w
LEFT JOIN group_std gs USING (institute_id, program_id, seat_type, quota, gender)
LEFT JOIN median_others mo USING (institute_id, program_id, seat_type, quota, gender, year);

-- per-round weighted means (for the round-by-round probability trajectory)
CREATE TEMP TABLE round_stats AS
SELECT
  d.institute_id, d.program_id, d.seat_type, d.quota, d.gender,
  d.round,
  ROUND(SUM(d.closing_rank * yw.w) / SUM(yw.w))::INTEGER AS round_weighted_mean
FROM deduped d
JOIN year_weights yw
  ON d.institute_id = yw.institute_id
  AND d.program_id = yw.program_id
  AND d.seat_type = yw.seat_type
  AND d.quota = yw.quota
  AND d.gender = yw.gender
  AND d.year = yw.year
GROUP BY d.institute_id, d.program_id, d.seat_type, d.quota, d.gender, d.round;

-- pivot per-round means into columns
CREATE TEMP TABLE round_pivot AS
SELECT
  institute_id, program_id, seat_type, quota, gender,
  MAX(CASE WHEN round = 1 THEN round_weighted_mean END) AS round1_mean,
  MAX(CASE WHEN round = 2 THEN round_weighted_mean END) AS round2_mean,
  MAX(CASE WHEN round = 3 THEN round_weighted_mean END) AS round3_mean,
  MAX(CASE WHEN round = 4 THEN round_weighted_mean END) AS round4_mean,
  MAX(CASE WHEN round = 5 THEN round_weighted_mean END) AS round5_mean,
  MAX(CASE WHEN round = 6 THEN round_weighted_mean END) AS round6_mean
FROM round_stats
GROUP BY institute_id, program_id, seat_type, quota, gender;

-- fill_round: weighted median of last-round-with-data per year
CREATE TEMP TABLE fill_rounds AS
WITH last_rounds AS (
  SELECT
    institute_id, program_id, seat_type, quota, gender, year,
    MAX(round) AS last_round
  FROM deduped
  GROUP BY institute_id, program_id, seat_type, quota, gender, year
)
SELECT
  lr.institute_id, lr.program_id, lr.seat_type, lr.quota, lr.gender,
  ROUND(SUM(lr.last_round * yw.w) / SUM(yw.w))::INTEGER AS fill_round
FROM last_rounds lr
JOIN year_weights yw
  ON lr.institute_id = yw.institute_id
  AND lr.program_id = yw.program_id
  AND lr.seat_type = yw.seat_type
  AND lr.quota = yw.quota
  AND lr.gender = yw.gender
  AND lr.year = yw.year
GROUP BY lr.institute_id, lr.program_id, lr.seat_type, lr.quota, lr.gender;

-- latest published round of the prediction year itself, when the season is live
CREATE TEMP TABLE current_season AS
WITH ranked AS (
  SELECT institute_id, program_id, seat_type, quota, gender, round, closing_rank,
    ROW_NUMBER() OVER (
      PARTITION BY institute_id, program_id, seat_type, quota, gender
      ORDER BY round DESC
    ) AS rn
  FROM deduped
  WHERE year = ${predictionYear}
)
SELECT institute_id, program_id, seat_type, quota, gender,
  round::INTEGER AS anchor_round,
  closing_rank::INTEGER AS anchor_closing_rank
FROM ranked WHERE rn = 1;

-- weighted overall stats using round-weighted anchor data
CREATE TEMP TABLE weighted AS
SELECT
  ar.institute_id, ar.program_id, ar.seat_type, ar.quota, ar.gender,
  ar.instype, ar.degree, ar.duration_years,
  ar.year, ar.closing_rank,
  yw.w, yw.yr
FROM anchor_round ar
JOIN year_weights yw
  ON ar.institute_id = yw.institute_id
  AND ar.program_id = yw.program_id
  AND ar.seat_type = yw.seat_type
  AND ar.quota = yw.quota
  AND ar.gender = yw.gender
  AND ar.year = yw.year;

CREATE TEMP TABLE wmean AS
SELECT
  institute_id, program_id, seat_type, quota, gender,
  SUM(closing_rank * w) / SUM(w) AS wm
FROM weighted
GROUP BY institute_id, program_id, seat_type, quota, gender;

CREATE TEMP TABLE stats AS
SELECT
  d.institute_id, d.program_id, d.seat_type, d.quota, d.gender,
  ANY_VALUE(d.instype) AS instype,
  ANY_VALUE(d.degree) AS degree,
  ANY_VALUE(d.duration_years) AS duration_years,
  ROUND(ANY_VALUE(m.wm))::INTEGER AS weighted_mean,
  ROUND(SQRT(SUM(d.w * POWER(d.closing_rank - m.wm, 2)) / SUM(d.w)))::INTEGER AS weighted_std,
  CASE
    WHEN (SUM(d.w * d.year * d.year) - POWER(SUM(d.w * d.year), 2) / SUM(d.w)) = 0 THEN 0
    ELSE ROUND(
      (SUM(d.w * d.year * d.closing_rank) - SUM(d.w * d.year) * SUM(d.w * d.closing_rank) / SUM(d.w))
      / (SUM(d.w * d.year * d.year) - POWER(SUM(d.w * d.year), 2) / SUM(d.w))
    )::INTEGER
  END AS trend_slope,
  COUNT(*)::INTEGER AS years_of_data,
  MAX(d.year)::INTEGER AS last_data_year,
  MIN(d.closing_rank)::INTEGER AS min_closing_rank,
  MAX(d.closing_rank)::INTEGER AS max_closing_rank
FROM weighted d
JOIN wmean m
  ON d.institute_id = m.institute_id
  AND d.program_id = m.program_id
  AND d.seat_type = m.seat_type
  AND d.quota = m.quota
  AND d.gender = m.gender
GROUP BY d.institute_id, d.program_id, d.seat_type, d.quota, d.gender;

-- final index (jam-josaa-v4)
-- sigma_base: heteroscedastic power-law floor (Formula B: max(8, 0.25 * r^0.85))
-- predicted_closing_rank: gap-aware projection with sigmoidal elastic pool shift (Formula A)
COPY (
  SELECT
    s.institute_id, s.program_id, s.seat_type, s.quota, s.gender,
    s.instype, s.degree, s.duration_years,
    s.weighted_mean,
    s.weighted_std,
    s.trend_slope,
    GREATEST(s.weighted_std, ${heteroSigmaFloorSql("s.weighted_mean")})::INTEGER AS sigma_base,
    CASE
      WHEN cs.anchor_round >= ${JAM_INSEASON.minAnchorRound}
        THEN GREATEST(1, ROUND(cs.anchor_closing_rank * EXP(${inSeasonCaseSql("logDrift")}) * ${inSeasonCaseSql("sigmaRatio")}))::INTEGER
      WHEN s.years_of_data < ${sparseYearsThreshold}
        THEN ROUND(GREATEST(s.weighted_std, ${heteroSigmaFloorSql("s.weighted_mean")}) * ${sigmaInflation})::INTEGER
      ELSE GREATEST(s.weighted_std, ${heteroSigmaFloorSql("s.weighted_mean")})::INTEGER
    END AS sigma_effective,
    CASE
      WHEN cs.anchor_round >= ${JAM_INSEASON.minAnchorRound}
        THEN GREATEST(1, ROUND(cs.anchor_closing_rank * EXP(${inSeasonCaseSql("logDrift")})))::INTEGER
      ELSE ROUND(
        (
          s.weighted_mean
          + GREATEST(
              LEAST(COALESCE(s.trend_slope, 0), s.weighted_mean * ${trendCapPct}),
              -s.weighted_mean * ${trendCapPct}
            ) * ${trendGapMultiplier} * (${predictionYear} - s.last_data_year)
        ) * ${poolMultiplierSql(poolShiftPct, `(${predictionYear} - s.last_data_year)`)}
      )::INTEGER
    END AS predicted_closing_rank,
    CASE
      WHEN s.years_of_data = 1 THEN 'pooled'
      WHEN s.years_of_data = 2 THEN 'inferred'
      WHEN s.years_of_data >= ${sparseYearsThreshold} THEN 'sufficient'
    END AS data_quality,
    s.years_of_data,
    s.last_data_year,
    s.min_closing_rank,
    s.max_closing_rank,
    rp.round1_mean,
    rp.round2_mean,
    rp.round3_mean,
    rp.round4_mean,
    rp.round5_mean,
    rp.round6_mean,
    COALESCE(fr.fill_round, 6)::INTEGER AS fill_round,
    cs.anchor_round,
    cs.anchor_closing_rank
  FROM stats s
  LEFT JOIN round_pivot rp
    ON s.institute_id = rp.institute_id
    AND s.program_id = rp.program_id
    AND s.seat_type = rp.seat_type
    AND s.quota = rp.quota
    AND s.gender = rp.gender
  LEFT JOIN fill_rounds fr
    ON s.institute_id = fr.institute_id
    AND s.program_id = fr.program_id
    AND s.seat_type = fr.seat_type
    AND s.quota = fr.quota
    AND s.gender = fr.gender
  LEFT JOIN current_season cs
    ON s.institute_id = cs.institute_id
    AND s.program_id = cs.program_id
    AND s.seat_type = cs.seat_type
    AND s.quota = cs.quota
    AND s.gender = cs.gender
  ORDER BY s.instype, s.institute_id, s.program_id, s.seat_type, s.quota, s.gender
) TO '${OUTPUT_FILE}' (FORMAT PARQUET, COMPRESSION ZSTD);
  `;
}

async function main(): Promise<void> {
  const predictionYear = resolvePredictionYear();
  const model = resolveModel();
  const poolShiftPct = resolvePoolShiftPct();
  console.log("Building college predictor index...");
  console.log(
    `algorithm=${model === "v5" ? JAM_JOSAA_V5 : JAM_JOSAA_V4}  prediction_year=${predictionYear}  pool_shift=${(poolShiftPct * 100).toFixed(2)}%`,
  );

  const parquetFiles = findAllCutoffParquets();
  console.log(`Found ${parquetFiles.length} cutoff parquet files`);

  if (parquetFiles.length === 0) {
    console.error("No cutoff parquet files found");
    process.exit(1);
  }

  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  const sqlFile = path.join(OUTPUT_DIR, "_build_index.sql");
  if (model === "v5") {
    buildV5(predictionYear);
  } else {
    const sql = buildSQL(parquetFiles, predictionYear, poolShiftPct);
    fs.writeFileSync(sqlFile, sql, "utf-8");
    console.log("Running DuckDB...");
    try {
      execSync(`duckdb < "${sqlFile}"`, { cwd: ROOT, stdio: "inherit" });
    } catch (err) {
      console.error("DuckDB build failed:", err);
      process.exit(1);
    }
  }

  if (fs.existsSync(OUTPUT_FILE)) {
    const stat = fs.statSync(OUTPUT_FILE);
    const manifestVersion = await resolveManifestVersionForBuild();
    const sidecar = writeIndexLineageSidecar({
      indexParquetPath: OUTPUT_FILE,
      indexDataset: "predictor_index",
      sourceCutoffPaths: parquetFiles,
      manifestVersion,
    });
    console.log(
      `Index built: ${OUTPUT_FILE} (${(stat.size / 1024).toFixed(1)} KB)`,
    );
    console.log(`Lineage sidecar: ${sidecar} (${parquetFiles.length} cutoffs)`);
  } else {
    console.error("Output file not created");
    process.exit(1);
  }

  if (fs.existsSync(sqlFile)) fs.unlinkSync(sqlFile);
  console.log("Done");
}

main();
