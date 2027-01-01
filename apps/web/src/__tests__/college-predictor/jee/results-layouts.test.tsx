// @vitest-environment jsdom

import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ResultsTable } from "@/components/predictor/results-table";
import type { PredictorDisplayProgram } from "@/lib/predictor-adapters";

function program(i: number): PredictorDisplayProgram {
  return {
    key: `nit-${i}::civil::B.Tech::4::OPEN::OS::Gender-Neutral`,
    exam: "jee",
    instituteId: `nit-${i}`,
    instituteName: `nit-${i}`,
    instituteType: "NIT",
    programId: "civil",
    programName: "Civil Engineering",
    band: "iffy",
    overallProbability: 0.5,
    predictedClosingRank: 1000 + i,
    roundProbabilities: [0.1, 0.2, 0.3, 0.4, 0.5, 0.5],
    roundCount: 6,
    seatPoolLabel: "OPEN · OS · GN",
    dataQuality: "sufficient",
    yearsOfData: 4,
    latestYear: 2025,
    degree: "B.Tech",
    durationYears: 4,
    weightedMean: 1000,
    sigmaEffective: 50,
    fillRound: 6,
  } as PredictorDisplayProgram;
}

const ROWS = [program(1), program(2), program(3)];

function renderTable() {
  return render(
    <ResultsTable
      rows={ROWS}
      allRows={ROWS}
      sortBy="balanced"
      onSortChange={() => {}}
      searchQuery=""
      onSearchChange={() => {}}
      selectedId={null}
      onSelect={() => {}}
    />,
  );
}

class NoopResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("JEE results: both layouts stay mounted", () => {
  for (const desktop of [true, false]) {
    it(`renders every row as a card and a table row (viewport lg=${desktop})`, async () => {
      vi.stubGlobal("ResizeObserver", NoopResizeObserver);
      vi.stubGlobal("matchMedia", (query: string) => ({
        matches: query.includes("min-width") ? desktop : false,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }));
      const { container } = renderTable();
      await act(async () => {});
      expect(container.querySelectorAll("li")).toHaveLength(ROWS.length);
      expect(container.querySelectorAll("tbody tr")).toHaveLength(ROWS.length);
    });
  }
});
