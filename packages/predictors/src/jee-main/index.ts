/**
 * JEE Main college predictor: the NIT/IIIT/CFI rows of the shared JoSAA index, with HS/OS and
 * special-state quota resolution; the input schema checks the state against the registry
 */

import type { ExamPredictor } from "@ejam/data";
import {
  type CollegePredictionResult,
  type CollegePredictorFilters,
  type CollegePredictorIndexRow,
  getPredictorIndexFromDeps,
  loadCanonicalStates,
  predictPrograms,
} from "@ejam/data/college-predictor";
// narrow entry: the package root re-exports every module (incl. the browser duckdb reader)
import { resolveRegistryRoot } from "@ejam/data/data-root";
import { z } from "zod";
import { memoizedRows } from "../shared/enriched-rows";
import {
  finalizePredictionResult,
  resultFromCacheEntry,
} from "../shared/finalize-prediction";
import {
  createServerCacheKey,
  getServerCacheEntry,
  indexShaFromDeps,
  type ServerCacheEntry,
  setServerCacheEntry,
} from "../shared/predictor-cache";
import { QuotaApi, refineQuotaRequiresState } from "../shared/quota-input";

const JeeMainInput = z
  .object({
    rank: z.number().int().min(1).max(500000),
    seat_type: z.string().regex(/^[A-Za-z0-9 ()-]+$/),
    gender: z.string().regex(/^[A-Za-z0-9 ()-]+$/),
    quota: QuotaApi.default("OS"),
    state: z
      .string()
      .optional()
      .default("")
      .refine(
        (value) => value === "" || loadCanonicalStates().has(value),
        "state must be a canonical value from the institute registry",
      ),
    filters: z
      .object({
        institute_type: z.array(z.string()).optional(),
        state: z.array(z.string()).optional(),
        branch_name: z.union([z.string(), z.array(z.string())]).optional(),
        band: z
          .array(z.enum(["safe", "iffy", "delulu", "doesnt-matter"]))
          .optional(),
      })
      .optional(),
    has_ews_certificate: z.boolean().optional(),
    include_all: z.boolean().optional(),
  })
  .superRefine(refineQuotaRequiresState);
type JeeMainInput = z.infer<typeof JeeMainInput>;

// values must equal the registry's institute state strings: quota matching compares them
// exactly. LA has no institute yet and stays so a future one matches as soon as it is added
const SPECIAL_STATE_QUOTAS: Record<string, string> = {
  GO: "Goa",
  JK: "Jammu and Kashmir",
  LA: "Ladakh",
  AP: "Andhra Pradesh",
};
const EWS_SEAT_TYPE = "EWS";
const EWS_CAVEAT =
  "EWS seats are only available to candidates holding a valid EWS certificate issued by a competent authority. These results assume you are EWS-eligible.";

type RegistryMaps = {
  instituteStates: Map<string, string>;
  programNames: Map<string, string>;
  instituteNirf: Map<string, number | null | undefined>;
};

// keyed by input + index sha: a prediction is deterministic for one index build
const _serverCache = new Map<string, ServerCacheEntry>();

let _cachedRegistry: RegistryMaps | null = null;

async function loadRegistryMaps(): Promise<RegistryMaps> {
  if (_cachedRegistry) return _cachedRegistry;

  const { readFileSync } = await import("node:fs");
  const { resolve } = await import("node:path");
  const registryRoot = resolveRegistryRoot();
  const institutes = JSON.parse(
    readFileSync(
      resolve(registryRoot, "engineering", "institutes.json"),
      "utf-8",
    ),
  ) as Array<{ id: string; state: string; nirf_rank?: number | null }>;
  const programs = JSON.parse(
    readFileSync(
      resolve(registryRoot, "engineering", "programs.json"),
      "utf-8",
    ),
  ) as Array<{ id: string; name: string }>;

  _cachedRegistry = {
    instituteStates: new Map(institutes.map((i) => [i.id, i.state])),
    programNames: new Map(programs.map((p) => [p.id, p.name])),
    instituteNirf: new Map(institutes.map((i) => [i.id, i.nirf_rank ?? null])),
  };
  return _cachedRegistry;
}

function enrichRows(
  rows: CollegePredictorIndexRow[],
  registry: RegistryMaps,
): CollegePredictorIndexRow[] {
  return rows.map((row) => ({
    ...row,
    state: registry.instituteStates.get(row.institute_id),
    program_name: registry.programNames.get(row.program_id),
  }));
}

function filterByQuota(
  rows: CollegePredictorIndexRow[],
  studentState: string,
  instituteStates: Map<string, string>,
): CollegePredictorIndexRow[] {
  return rows.filter((row) => {
    const q = row.quota;
    if (q === "AI") return true;
    if (q === "HS")
      return instituteStates.get(row.institute_id) === studentState;
    if (q === "OS")
      return instituteStates.get(row.institute_id) !== studentState;
    const specialState = SPECIAL_STATE_QUOTAS[q];
    if (specialState) return studentState === specialState;
    return false;
  });
}

function resultFromCachedPrograms(
  cached: ServerCacheEntry,
  filters: CollegePredictorFilters | undefined,
): CollegePredictionResult {
  return resultFromCacheEntry(cached, filters);
}

type PredictorDeps = Parameters<ExamPredictor["predict"]>[1];

async function preparedRows(deps: PredictorDeps) {
  const [allRows, registry] = await Promise.all([
    getPredictorIndexFromDeps(deps),
    loadRegistryMaps(),
  ]);
  // non-IIT rows with registry fields, built once per loaded index (shared loader returns all instypes)
  const enrichedRows = memoizedRows(allRows, "jee-main", (rows) =>
    enrichRows(
      rows.filter((row) => row.instype !== "IIT"),
      registry,
    ),
  );
  return { enrichedRows, registry };
}

export const predictor: ExamPredictor<JeeMainInput, CollegePredictionResult> = {
  inputSchema: JeeMainInput,

  async warm(deps) {
    await preparedRows(deps);
  },

  async predict(input, deps) {
    const cacheInput = { exam_id: deps.examId, ...input };
    const cacheKey = createServerCacheKey({
      index_sha: indexShaFromDeps(deps),
      ...cacheInput,
    });
    const cached = getServerCacheEntry(_serverCache, cacheKey);
    if (cached) {
      return { result: resultFromCachedPrograms(cached, input.filters) };
    }

    const { enrichedRows, registry } = await preparedRows(deps);
    const quotaFiltered = filterByQuota(
      enrichedRows,
      input.state,
      registry.instituteStates,
    );

    let result = predictPrograms({
      indexRows: quotaFiltered,
      studentRank: input.rank,
      seatType: input.seat_type,
      quota: input.quota,
      gender: input.gender,
      includeAll: input.include_all,
      filters: input.filters,
    });
    result = finalizePredictionResult(
      result,
      input.filters,
      registry.instituteNirf,
    );

    if (input.has_ews_certificate) {
      const baseResult: CollegePredictionResult = {
        programs: result.programs,
        metadata: result.metadata,
        grouped_by_band: result.grouped_by_band,
      };
      let ews = predictPrograms({
        indexRows: quotaFiltered,
        studentRank: input.rank,
        seatType: EWS_SEAT_TYPE,
        quota: input.quota,
        gender: input.gender,
        includeAll: input.include_all,
        filters: input.filters,
      });
      ews = finalizePredictionResult(
        ews,
        input.filters,
        registry.instituteNirf,
      );
      result.ews_comparison = {
        base: baseResult,
        ews,
        caveat: EWS_CAVEAT,
      };
    }

    setServerCacheEntry(_serverCache, cacheKey, {
      programs: result.programs,
      metadata: result.metadata,
      ews_comparison: result.ews_comparison,
    });
    return { result };
  },
};
