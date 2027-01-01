/**
 * golden regression test for the JoSAA/CSAB predictors
 *
 * compare: pnpm --filter @ejam/predictors test
 * refresh: GOLDEN_UPDATE=1 pnpm --filter @ejam/predictors test
 *          (only after an intended change to results, e.g. new engine maths)
 * debug:   GOLDEN_DUMP_DIR=/tmp/golden-a pnpm --filter @ejam/predictors exec vitest run src/shared/golden
 *          writes every case's full JSON; diff two dumps to see what moved
 *
 * the fixture is tied to the data it was recorded against; when the index or the
 * registry files differ, the comparison is skipped with a warning instead of failing
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { goldenCases } from "./cases";
import {
  casesSha256,
  type GoldenFixture,
  goldenFingerprint,
  runGoldenCase,
  runGoldenMatrix,
} from "./runner";

const FIXTURE_PATH = fileURLToPath(
  new URL("./predictions.golden.json", import.meta.url),
);
const UPDATE = process.env.GOLDEN_UPDATE === "1";
const DUMP_DIR = process.env.GOLDEN_DUMP_DIR;
// generous so a slow CI machine does not fail the full matrix
const TIMEOUT_MS = 900_000;

function readFixture(): GoldenFixture | null {
  if (!existsSync(FIXTURE_PATH)) return null;
  return JSON.parse(readFileSync(FIXTURE_PATH, "utf-8")) as GoldenFixture;
}

const fixture = readFixture();
const fingerprint = goldenFingerprint();
const sameData =
  fixture !== null &&
  JSON.stringify(fixture.fingerprint) === JSON.stringify(fingerprint);

if (!UPDATE && fixture && !sameData) {
  console.warn(
    "golden fixture was recorded against different data; comparison skipped.\n" +
      `recorded: ${JSON.stringify(fixture.fingerprint)}\n` +
      `current:  ${JSON.stringify(fingerprint)}\n` +
      "refresh with: GOLDEN_UPDATE=1 pnpm --filter @ejam/predictors test",
  );
}

describe.runIf(UPDATE)("golden fixture update", () => {
  it(
    "records the current predictor outputs",
    async () => {
      const { fixture: next } = await runGoldenMatrix({ dumpDir: DUMP_DIR });
      writeFileSync(FIXTURE_PATH, `${JSON.stringify(next, null, 1)}\n`);
      expect(next.results.length).toBe(next.case_count);
    },
    TIMEOUT_MS,
  );
});

describe.runIf(!UPDATE && sameData)("JoSAA/CSAB golden outputs", () => {
  it(
    "reproduces every recorded result byte for byte",
    async () => {
      const recorded = fixture as GoldenFixture;
      const cases = goldenCases();
      expect(casesSha256(cases)).toBe(recorded.cases_sha256);

      const { fixture: current } = await runGoldenMatrix({
        cases,
        dumpDir: DUMP_DIR,
      });
      const mismatches = current.results.flatMap((hash, index) =>
        hash === recorded.results[index]
          ? []
          : [`#${index} ${cases[index].id}`],
      );
      expect(mismatches.slice(0, 20)).toEqual([]);

      // the last entries are still in each predictor's result cache, so this
      // pass exercises the cache-hit path, which must serialise identically
      const tail = cases.length - 60;
      for (const [offset, entry] of cases.slice(tail).entries()) {
        const outcome = await runGoldenCase(entry, fingerprint);
        expect(outcome.hash, entry.id).toBe(recorded.results[tail + offset]);
      }
    },
    TIMEOUT_MS,
  );
});
