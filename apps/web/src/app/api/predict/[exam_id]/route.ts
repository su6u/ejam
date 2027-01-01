/**
 * GET/POST /api/predict/{exam_id}
 * generic prediction endpoint — config lookup, input validation, exam dispatch, standard response
 * exam-specific predictors plug in via the registry; this handler never imports exam internals
 */

import { createHash } from "node:crypto";
import type {
  PredictionErrorResponse,
  PredictionProvenance,
  PredictionSuccessResponse,
} from "@ejam/data";
import { PredictionInputError } from "@ejam/data";
import { decodeCollegePredictorUrlParams } from "@ejam/data/college-predictor";
import {
  buildPredictionProvenance,
  loadLatestManifest,
  resolveExamDependencies,
} from "@ejam/data/dependency-resolver";
import { loadExamConfig } from "@ejam/data/exam-config";
import {
  decodeMhtCetUrlParams,
  encodeMhtCetPagedPredictionResult,
  MhtCetPredictionResult,
} from "@ejam/data/mht-cet/browser";
import { getPredictor } from "@ejam/predictors/registry";
import { type NextRequest, NextResponse } from "next/server";

type RouteParams = { params: Promise<{ exam_id: string }> };

/**
 * predictions are deterministic for a given predictor index build, so a shared cache may
 * serve them briefly while the index version is stable — 300s fresh keeps a rebuild
 * visible within minutes, a day of stale-while-revalidate keeps traffic off the origin
 */
const PREDICTION_CACHE_CONTROL =
  "public, max-age=0, s-maxage=300, stale-while-revalidate=86400";

/** instance lifetime rather than request lifetime — the deployed bundle is immutable */
const isCacheableEnv = process.env.NODE_ENV === "production";
const MANIFEST_CACHE_TTL_MS = 60_000;

const _examConfigCache = new Map<
  string,
  Awaited<ReturnType<typeof loadExamConfig>>
>();
let _manifestCache: {
  loadedAt: number;
  manifest: ReturnType<typeof loadLatestManifest>;
} | null = null;

/** exam config is read from YAML on every call; memoize it per instance in production */
function cachedExamConfig(examId: string) {
  if (!isCacheableEnv) return loadExamConfig(examId);
  const cached = _examConfigCache.get(examId);
  if (cached) return cached;
  const examConfig = loadExamConfig(examId);
  _examConfigCache.set(examId, examConfig);
  return examConfig;
}

/** manifest is a directory scan + JSON parse per call; a short TTL still picks up deploys */
function cachedLatestManifest() {
  if (!isCacheableEnv) return loadLatestManifest();
  const now = Date.now();
  if (_manifestCache && now - _manifestCache.loadedAt < MANIFEST_CACHE_TTL_MS) {
    return _manifestCache.manifest;
  }
  const manifest = loadLatestManifest();
  _manifestCache = { loadedAt: now, manifest };
  return manifest;
}

/** key-order independent serialization so equivalent inputs share one validator */
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value)
      .filter(([, entry]) => entry !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, entry]) => `${JSON.stringify(key)}:${canonicalJson(entry)}`);
    return `{${entries.join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/**
 * weak validator: the representation is semantically fixed by exam + index build + input,
 * while provenance.generated_at changes on every response
 */
function predictionEtag(opts: {
  examId: string;
  manifestVersion: string;
  indexSha256: string;
  input: unknown;
  view: string;
}): string {
  // the lean view is a different representation of the same prediction
  const view = opts.view === "full" ? "" : `:${opts.view}`;
  const digest = createHash("sha256")
    .update(`${opts.manifestVersion}:${canonicalJson(opts.input)}${view}`)
    .digest("base64url")
    .slice(0, 22);
  return `W/"${opts.examId}-${opts.indexSha256.slice(0, 12)}-${digest}"`;
}

function etagMatches(header: string | null, etag: string): boolean {
  if (!header) return false;
  if (header.trim() === "*") return true;
  const normalize = (value: string) => value.trim().replace(/^W\//, "");
  const expected = normalize(etag);
  return header.split(",").some((part) => normalize(part) === expected);
}

function errResponse(
  status: number,
  code: PredictionErrorResponse["error"]["code"],
  message: string,
  fieldErrors?: Record<string, string>,
): NextResponse<PredictionErrorResponse> {
  const body: PredictionErrorResponse = {
    ok: false,
    error: {
      code,
      message,
      ...(fieldErrors ? { field_errors: fieldErrors } : {}),
    },
  };
  return NextResponse.json(body, {
    status,
    // never let a shared cache pin a transient 4xx/5xx
    headers: { "Cache-Control": "no-store" },
  });
}

function loadConfiguredExam(
  examId: string,
):
  | { ok: true; examConfig: Awaited<ReturnType<typeof loadExamConfig>> }
  | { ok: false; response: NextResponse<PredictionErrorResponse> } {
  try {
    return { ok: true, examConfig: cachedExamConfig(examId) };
  } catch {
    return {
      ok: false,
      response: errResponse(
        404,
        "EXAM_NOT_FOUND",
        `exam "${examId}" is not configured`,
      ),
    };
  }
}

async function readPostBody(req: NextRequest): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    return null;
  }
}

async function readInput(
  req: NextRequest,
  method: "GET" | "POST",
  examId: string,
): Promise<unknown> {
  const url = new URL(req.url);
  const queryInput = url.searchParams.has("rank")
    ? examId === "mht-cet"
      ? decodeMhtCetUrlParams(url.searchParams)
      : decodeCollegePredictorUrlParams(url.searchParams)
    : null;

  if (method === "GET") return queryInput;

  const rawBody = await readPostBody(req);
  if (rawBody && typeof rawBody === "object") {
    return {
      ...rawBody,
      ...(url.searchParams.get("include_all") === "true"
        ? { include_all: true }
        : {}),
    };
  }

  return queryInput;
}

function resolveDatasets(
  examId: string,
  examConfig: Awaited<ReturnType<typeof loadExamConfig>>,
  url: URL,
):
  | {
      ok: true;
      manifestVersion: string;
      predictorIndex: { path: string; sha256: string };
    }
  | { ok: false; response: NextResponse<PredictionErrorResponse> } {
  const manifest = cachedLatestManifest();
  const yearParam = url.searchParams.get("year");
  const year = yearParam
    ? Number.parseInt(yearParam, 10)
    : new Date().getFullYear();
  const resolution = resolveExamDependencies({
    examId,
    dependencies: examConfig.data_dependencies,
    manifest,
    year,
  });
  if (!resolution.publishable) {
    const missing = resolution.missing.flatMap((m) =>
      m.required ? [m.dataset] : [],
    );
    return {
      ok: false,
      response: errResponse(
        503,
        "DEPENDENCY_UNAVAILABLE",
        `required datasets unavailable for "${examId}": ${missing.join(", ")}`,
      ),
    };
  }

  const predictorIndex = resolution.resolved.find(
    (r) => r.dataset === "predictor_index",
  );
  if (!predictorIndex) {
    return {
      ok: false,
      response: errResponse(
        503,
        "DEPENDENCY_UNAVAILABLE",
        `predictor index unavailable for "${examId}"`,
      ),
    };
  }

  return {
    ok: true,
    manifestVersion: manifest.version,
    predictorIndex: {
      path: predictorIndex.path,
      sha256: predictorIndex.sha256,
    },
  };
}

/**
 * POST ?warm=1: the page sends this when it opens, so the instance that will answer the
 * student loads the index while the rank is still being typed. best effort: no prediction,
 * no cache entry; errors surface on the real request
 */
async function warmResponse(
  examId: string,
  predictor: NonNullable<Awaited<ReturnType<typeof getPredictor>>>,
  examConfig: Awaited<ReturnType<typeof loadExamConfig>>,
  url: URL,
): Promise<NextResponse<never>> {
  if (predictor.warm) {
    try {
      const datasets = resolveDatasets(examId, examConfig, url);
      if (datasets.ok) {
        await predictor.warm({
          resolvedDatasets: [
            { dataset: "predictor_index", ...datasets.predictorIndex },
          ],
          examId,
        });
      }
    } catch {
      // the student's request reports any data problem
    }
  }
  return new NextResponse<never>(null, {
    status: 204,
    headers: { "Cache-Control": "no-store" },
  });
}

function getErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : "unknown error";
}

function isMissingDependencyError(err: unknown): boolean {
  return (
    err !== null &&
    typeof err === "object" &&
    "code" in err &&
    err.code === "ENOENT"
  );
}

function buildFieldErrors(
  issues: Array<{ path: PropertyKey[]; message: string }>,
): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of issues) {
    const path = issue.path.length
      ? issue.path.map(String).join(".")
      : "<root>";
    fieldErrors[path] = issue.message;
  }
  return fieldErrors;
}

/**
 * `?view=lean` (the site's own client): JEE-family results without `grouped_by_band` and
 * `ews_comparison`, which repeat every program and which the site never reads. the default
 * response is unchanged for API consumers
 */
type TransportView = "full" | "lean";

function transportView(url: URL): TransportView {
  return url.searchParams.get("view") === "lean" ? "lean" : "full";
}

function leanJeeResult(result: unknown): unknown {
  if (!result || typeof result !== "object" || Array.isArray(result)) {
    return result;
  }
  const {
    grouped_by_band: _grouped,
    ews_comparison: _ews,
    ...lean
  } = result as Record<string, unknown>;
  return lean;
}

/**
 * lean view: the loaded index only, since the page shows just the manifest version; the
 * default view keeps the full audit trail of linked source cutoff files
 */
function provenanceForTransport(
  provenance: PredictionProvenance,
  view: TransportView,
): PredictionProvenance {
  if (view === "full") return provenance;
  const { index_lineage: _lineage, ...rest } = provenance;
  return {
    ...rest,
    datasets_used: provenance.datasets_used.filter(
      (entry) => entry.role === "loaded",
    ),
  };
}

function encodeResultForTransport(
  examId: string,
  result: unknown,
  view: TransportView,
): unknown {
  if (examId !== "mht-cet") {
    return view === "lean" ? leanJeeResult(result) : result;
  }
  const parsed = MhtCetPredictionResult.parse(result);
  return parsed.metadata.pagination.limit === null
    ? result
    : encodeMhtCetPagedPredictionResult(parsed);
}

function validateInput(
  input: unknown,
  inputSchema: {
    safeParse: (data: unknown) => {
      success: boolean;
      data?: unknown;
      error?: {
        issues: Array<{ path: PropertyKey[]; message: string }>;
      };
    };
  },
):
  | { ok: true; data: unknown }
  | { ok: false; response: NextResponse<PredictionErrorResponse> } {
  const inputResult = inputSchema.safeParse(input);
  if (inputResult.success) {
    return { ok: true, data: inputResult.data };
  }
  if (!inputResult.error) {
    return {
      ok: false,
      response: errResponse(
        400,
        "INVALID_INPUT",
        "request body failed schema validation",
      ),
    };
  }
  const fieldErrors = buildFieldErrors(inputResult.error.issues);
  return {
    ok: false,
    response: errResponse(
      400,
      "INVALID_INPUT",
      "request body failed schema validation",
      fieldErrors,
    ),
  };
}

function unsupportedMhtCetDefenceInput(
  input: unknown,
  url: URL,
): NextResponse<PredictionErrorResponse> | null {
  if (
    url.searchParams.has("defence_category_id") ||
    url.searchParams.has("defence")
  ) {
    return errResponse(
      400,
      "INVALID_INPUT",
      "Defence reservation prediction is not supported",
      {
        "eligibilities.defence_category_id":
          "Defence reservation prediction is not supported",
      },
    );
  }
  if (
    input !== null &&
    typeof input === "object" &&
    "eligibilities" in input &&
    input.eligibilities !== null &&
    typeof input.eligibilities === "object" &&
    Object.hasOwn(input.eligibilities, "defence_category_id")
  ) {
    return errResponse(
      400,
      "INVALID_INPUT",
      "Defence reservation prediction is not supported",
      {
        "eligibilities.defence_category_id":
          "Defence reservation prediction is not supported",
      },
    );
  }
  return null;
}

async function handlePrediction(
  req: NextRequest,
  { params }: RouteParams,
  method: "GET" | "POST",
): Promise<NextResponse<PredictionSuccessResponse | PredictionErrorResponse>> {
  const { exam_id } = await params;
  const url = new URL(req.url);
  const configured = loadConfiguredExam(exam_id);
  if (!configured.ok) return configured.response;
  if (exam_id === "mht-cet" && process.env.MHT_CET_ENABLED === "false") {
    return errResponse(
      503,
      "DEPENDENCY_UNAVAILABLE",
      "MHT-CET predictor is disabled by configuration",
    );
  }

  const predictor = await getPredictor(exam_id);
  if (!predictor) {
    return errResponse(
      501,
      "PREDICTOR_NOT_REGISTERED",
      `predictor for "${exam_id}" is not yet implemented`,
    );
  }

  if (method === "POST" && url.searchParams.get("warm") === "1") {
    return warmResponse(exam_id, predictor, configured.examConfig, url);
  }

  const input = await readInput(req, method, exam_id);
  if (!input) {
    const message =
      method === "GET"
        ? "query params must include a valid rank"
        : "request body must be valid JSON or query params must include rank";
    return errResponse(400, "INVALID_INPUT", message);
  }
  if (exam_id === "mht-cet") {
    const defenceError = unsupportedMhtCetDefenceInput(input, url);
    if (defenceError) return defenceError;
  }

  let validationResult: ReturnType<typeof validateInput>;
  try {
    validationResult = validateInput(input, predictor.inputSchema);
  } catch (err) {
    return errResponse(
      500,
      "INTERNAL_ERROR",
      `input validation failed: ${getErrorMessage(err)}`,
    );
  }
  if (!validationResult.ok) return validationResult.response;

  let dependencyResult: ReturnType<typeof resolveDatasets>;
  try {
    dependencyResult = resolveDatasets(exam_id, configured.examConfig, url);
  } catch (err) {
    const msg = getErrorMessage(err);
    if (exam_id === "mht-cet") {
      return errResponse(
        503,
        "DEPENDENCY_UNAVAILABLE",
        `MHT-CET data manifest is unavailable: ${msg}`,
      );
    }
    return errResponse(
      500,
      "INTERNAL_ERROR",
      `dependency resolution failed: ${msg}`,
    );
  }
  if (!dependencyResult.ok) return dependencyResult.response;

  try {
    const { result } = await predictor.predict(validationResult.data, {
      resolvedDatasets: [
        { dataset: "predictor_index", ...dependencyResult.predictorIndex },
      ],
      examId: exam_id,
    });

    const view = transportView(url);
    const body: PredictionSuccessResponse = {
      ok: true,
      exam_id,
      result: encodeResultForTransport(exam_id, result, view),
      provenance: provenanceForTransport(
        buildPredictionProvenance({
          examId: exam_id,
          manifestVersion: dependencyResult.manifestVersion,
          predictorIndex: dependencyResult.predictorIndex,
        }),
        view,
      ),
    };
    const etag = predictionEtag({
      examId: exam_id,
      manifestVersion: dependencyResult.manifestVersion,
      indexSha256: dependencyResult.predictorIndex.sha256,
      input: validationResult.data,
      view,
    });
    const responseHeaders = {
      "Cache-Control": PREDICTION_CACHE_CONTROL,
      ETag: etag,
    };
    // conditional GET only — a 304 is meaningless for POST
    if (
      method === "GET" &&
      etagMatches(req.headers.get("if-none-match"), etag)
    ) {
      return new NextResponse<
        PredictionSuccessResponse | PredictionErrorResponse
      >(null, { status: 304, headers: responseHeaders });
    }
    return NextResponse.json(body, {
      status: 200,
      headers: responseHeaders,
    });
  } catch (err) {
    if (err instanceof PredictionInputError) {
      return errResponse(400, "INVALID_INPUT", err.message, err.fieldErrors);
    }
    if (isMissingDependencyError(err)) {
      // keep the client contract stable, but make the missing path visible in logs
      console.error(`predictor data missing for "${exam_id}"`, err);
      return errResponse(
        503,
        "DEPENDENCY_UNAVAILABLE",
        `predictor data is unavailable for "${exam_id}"`,
      );
    }
    console.error(`prediction failed for "${exam_id}"`, err);
    return errResponse(500, "INTERNAL_ERROR", "prediction failed");
  }
}

export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(
  req: NextRequest,
  params: RouteParams,
): Promise<NextResponse<PredictionSuccessResponse | PredictionErrorResponse>> {
  try {
    return await handlePrediction(req, params, "POST");
  } catch (err) {
    return errResponse(500, "INTERNAL_ERROR", getErrorMessage(err));
  }
}

export async function GET(
  req: NextRequest,
  params: RouteParams,
): Promise<NextResponse<PredictionSuccessResponse | PredictionErrorResponse>> {
  try {
    return await handlePrediction(req, params, "GET");
  } catch (err) {
    return errResponse(500, "INTERNAL_ERROR", getErrorMessage(err));
  }
}
