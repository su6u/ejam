/**
 * runs the golden input matrix through the registered JoSAA/CSAB predictors
 * results are hashed as their exact JSON text, so a match means byte-identical
 * API payloads (key order, number formatting, optional-key omission included)
 */

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { resolveDataRoot, resolveRegistryRoot } from "@ejam/data";
import { getPredictor } from "../../registry";
import { type GoldenCase, type GoldenExamId, goldenCases } from "./cases";

/** manifest-relative index path per exam, mirrors data/reference/taxonomy/exams/*.yaml */
export const GOLDEN_INDEX_PATHS: Record<GoldenExamId, string> = {
  "jee-main": "tools/college-predictor/josaa/predictor-index.parquet",
  "jee-advanced": "tools/college-predictor/josaa/predictor-index.parquet",
  csab: "tools/college-predictor/csab/predictor-index.parquet",
};

export type GoldenFingerprint = Record<string, string>;

export type GoldenFixture = {
  /** sha256 of every file the outputs depend on — the fixture only applies to this data */
  fingerprint: GoldenFingerprint;
  /** sha256 of the ordered case ids, so a changed matrix is detected rather than misread */
  cases_sha256: string;
  case_count: number;
  /** per case, in matrix order: 24-hex prefix of sha256(JSON.stringify(result)) */
  results: string[];
};

function sha256Hex(value: string | Uint8Array): string {
  return createHash("sha256").update(value).digest("hex");
}

export function goldenFingerprint(): GoldenFingerprint {
  const dataRoot = resolveDataRoot();
  const registryRoot = resolveRegistryRoot();
  const fingerprint: GoldenFingerprint = {};
  for (const path of new Set(Object.values(GOLDEN_INDEX_PATHS))) {
    fingerprint[path] = sha256Hex(readFileSync(join(dataRoot, path)));
  }
  for (const file of ["institutes.json", "programs.json"]) {
    fingerprint[`reference/engineering/${file}`] = sha256Hex(
      readFileSync(join(registryRoot, "engineering", file)),
    );
  }
  return fingerprint;
}

export function casesSha256(cases: GoldenCase[]): string {
  return sha256Hex(cases.map((entry) => entry.id).join("\n"));
}

function depsFor(examId: GoldenExamId, fingerprint: GoldenFingerprint) {
  const path = GOLDEN_INDEX_PATHS[examId];
  return {
    examId,
    resolvedDatasets: [
      { dataset: "predictor_index", path, sha256: fingerprint[path] },
    ],
  };
}

export type GoldenOutcome = {
  hash: string;
  /** full JSON text, only kept when a dump directory is requested */
  json?: string;
};

/**
 * one case → hash of the exact JSON the API would embed as `result`
 * schema rejections are part of the contract too, so they hash their issues
 */
export async function runGoldenCase(
  entry: GoldenCase,
  fingerprint: GoldenFingerprint,
  keepJson = false,
): Promise<GoldenOutcome> {
  const predictor = await getPredictor(entry.examId);
  if (!predictor) throw new Error(`predictor ${entry.examId} not registered`);
  const parsed = predictor.inputSchema.safeParse(entry.input);
  const json = parsed.success
    ? JSON.stringify(
        (
          await predictor.predict(
            parsed.data,
            depsFor(entry.examId, fingerprint),
          )
        ).result,
      )
    : JSON.stringify({
        invalid: parsed.error.issues.map((issue) => ({
          path: issue.path.map(String),
          message: issue.message,
        })),
      });
  return {
    hash: sha256Hex(json).slice(0, 24),
    ...(keepJson ? { json } : {}),
  };
}

export async function runGoldenMatrix(options: {
  cases?: GoldenCase[];
  dumpDir?: string;
}): Promise<{ fixture: GoldenFixture; cases: GoldenCase[] }> {
  const cases = options.cases ?? goldenCases();
  const fingerprint = goldenFingerprint();
  const results: string[] = [];
  if (options.dumpDir) mkdirSync(options.dumpDir, { recursive: true });
  for (const [index, entry] of cases.entries()) {
    const outcome = await runGoldenCase(
      entry,
      fingerprint,
      Boolean(options.dumpDir),
    );
    results.push(outcome.hash);
    if (options.dumpDir && outcome.json !== undefined) {
      writeFileSync(
        join(options.dumpDir, `${String(index).padStart(5, "0")}.json`),
        `${JSON.stringify({ id: entry.id })}\n${outcome.json}\n`,
      );
    }
  }
  return {
    cases,
    fixture: {
      fingerprint,
      cases_sha256: casesSha256(cases),
      case_count: cases.length,
      results,
    },
  };
}
