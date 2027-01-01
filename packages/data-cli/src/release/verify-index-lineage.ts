#!/usr/bin/env tsx
/**
 * asserts index lineage sidecars list the same cutoff paths the build scripts consumed
 */

import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import type { IndexLineage } from "@ejam/data/dependency-resolver";
import { DATA_DIR } from "../lib/manifest.js";

const SIDECARS: Array<{
  sidecar: string;
  cutoffRoots: string[];
}> = [
  {
    sidecar: "tools/college-predictor/josaa/predictor-index.lineage.json",
    cutoffRoots: ["datasets/engineering/jee/josaa/cutoffs"],
  },
  {
    sidecar: "tools/college-predictor/csab/predictor-index.lineage.json",
    cutoffRoots: [
      "datasets/engineering/jee/csab/cutoffs",
      "datasets/engineering/jee/josaa/cutoffs",
    ],
  },
  {
    sidecar:
      "tools/college-predictor/maharashtra-cap/predictor-index.lineage.json",
    cutoffRoots: ["datasets/engineering/mht-cet/maharashtra-cap/cutoffs"],
  },
];

function listCutoffParquets(cutoffRoot: string): string[] {
  const base = path.join(DATA_DIR, cutoffRoot);
  const out: string[] = [];
  if (!fs.existsSync(base)) return out;
  for (const yearDir of fs
    .readdirSync(base)
    .filter((d) => d.startsWith("year="))) {
    const yearPath = path.join(base, yearDir);
    for (const roundDir of fs
      .readdirSync(yearPath)
      .filter((d) => d.startsWith("round="))) {
      const parquet = path.join(yearPath, roundDir, "cutoffs.parquet");
      if (fs.existsSync(parquet)) {
        out.push(
          path
            .join(cutoffRoot, yearDir, roundDir, "cutoffs.parquet")
            .split(path.sep)
            .join("/"),
        );
      }
    }
  }
  return out.sort();
}

function sha256File(filePath: string): string {
  const data = fs.readFileSync(filePath);
  return crypto.createHash("sha256").update(data).digest("hex");
}

function verifySidecar(
  sidecarRel: string,
  cutoffRoots: string[],
): string | null {
  const absolute = path.join(DATA_DIR, sidecarRel);
  if (!fs.existsSync(absolute)) {
    return `missing sidecar: ${sidecarRel}`;
  }
  for (const root of cutoffRoots) {
    if (!fs.existsSync(path.join(DATA_DIR, root))) {
      return `${sidecarRel}: missing cutoff root ${root}`;
    }
  }
  const lineage = JSON.parse(
    fs.readFileSync(absolute, "utf-8"),
  ) as IndexLineage;
  const expected = cutoffRoots
    .flatMap((root) => listCutoffParquets(root))
    .sort();
  const actual = lineage.source_cutoffs.map((c) => c.path).sort();
  if (expected.length !== actual.length) {
    return `${sidecarRel}: expected ${expected.length} cutoffs, sidecar has ${actual.length}`;
  }
  for (let i = 0; i < expected.length; i++) {
    if (expected[i] !== actual[i]) {
      return `${sidecarRel}: path mismatch at ${i}: ${actual[i]} vs ${expected[i]}`;
    }
  }
  for (const entry of lineage.source_cutoffs) {
    const cutoffPath = path.join(DATA_DIR, entry.path);
    if (!fs.existsSync(cutoffPath)) {
      return `${sidecarRel}: missing cutoff file ${entry.path}`;
    }
    const hash = sha256File(cutoffPath);
    if (hash !== entry.sha256) {
      return `${sidecarRel}: sha256 mismatch for ${entry.path}`;
    }
  }
  for (const entry of lineage.source_references ?? []) {
    const referencePath = path.join(DATA_DIR, entry.path);
    if (!fs.existsSync(referencePath)) {
      return `${sidecarRel}: missing reference file ${entry.path}`;
    }
    if (sha256File(referencePath) !== entry.sha256) {
      return `${sidecarRel}: sha256 mismatch for ${entry.path}`;
    }
  }
  if (lineage.model_configuration) {
    const configPath = path.join(DATA_DIR, lineage.model_configuration.path);
    if (!fs.existsSync(configPath)) {
      return `${sidecarRel}: missing model configuration ${lineage.model_configuration.path}`;
    }
    if (sha256File(configPath) !== lineage.model_configuration.sha256) {
      return `${sidecarRel}: sha256 mismatch for ${lineage.model_configuration.path}`;
    }
  }
  return null;
}

function main(): void {
  let failed = 0;
  for (const { sidecar, cutoffRoots } of SIDECARS) {
    const sidecarExists = fs.existsSync(path.join(DATA_DIR, sidecar));
    const allRootsExist = cutoffRoots.every((r) =>
      fs.existsSync(path.join(DATA_DIR, r)),
    );
    if (!sidecarExists && !allRootsExist) {
      console.log(`- skipped ${sidecar} (dataset not present locally)`);
      continue;
    }
    const err = verifySidecar(sidecar, cutoffRoots);
    if (err) {
      console.error(`✗ ${err}`);
      failed++;
    } else {
      console.log(`✓ ${sidecar}`);
    }
  }
  if (failed > 0) process.exit(1);
}

main();
