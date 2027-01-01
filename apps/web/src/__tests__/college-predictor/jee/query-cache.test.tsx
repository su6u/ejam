// @vitest-environment jsdom

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  _resetJeeResultCache,
  useJeePredictorQuery,
} from "@/hooks/predictor-query/jee/use-jee-query";
import type { PredictorQueryOptions } from "@/hooks/predictor-query/types";
import { loadPredictionDecoder } from "@/lib/predictor-adapters";

// the page preloads the response decoder while idle; do the same so timings match
beforeAll(async () => {
  await loadPredictionDecoder();
});

const OPTIONS: PredictorQueryOptions = {
  predictorExamId: "jee-main",
  rank: "12345",
  apiSeatType: "OPEN",
  apiGender: "Gender-Neutral",
  quota: "os",
  homeState: "Maharashtra",
  has_ews_certificate: false,
  include_all: true,
  mhtCandidatureType: "type-a",
  mhtCategory: "open",
  mhtLadiesSeatEligible: false,
  mhtHomeUniversity: "",
  mhtTfwsEligible: false,
  mhtPwdCategory: "",
  mhtOrphanCertificate: false,
  mhtMinorityCommunity: "",
  filters: { instituteTypes: new Set(), bands: new Set() },
  sortBy: "balanced",
  searchQuery: "",
};

const PROGRAM = {
  institute_id: "nit-x",
  program_id: "civil",
  seat_type: "OPEN",
  quota: "OS",
  gender: "Gender-Neutral",
  instype: "NIT",
  degree: "B.Tech",
  duration_years: 4,
  weighted_mean: 1000,
  predicted_closing_rank: 1000,
  sigma_effective: 50,
  cumulative_probability: 0.5,
  band: "iffy",
  data_quality: "sufficient",
  years_of_data: 4,
  last_data_year: 2025,
  fill_round: 6,
  round_probs: [0.1, 0.2, 0.3, 0.4, 0.5, 0.5],
};

function okBody() {
  return {
    ok: true,
    exam_id: "jee-main",
    result: {
      programs: [PROGRAM],
      metadata: {
        total_matching: 1,
        total_above_threshold: 1,
        threshold_used: 0.1,
        hidden_count: 0,
        total_matching_programs: 1,
        displayed_programs: 1,
        hidden_programs: 0,
        active_filters: {},
      },
    },
    provenance: {
      exam_id: "jee-main",
      manifest_version: "v0.0.0",
      datasets_used: [],
      generated_at: "2026-01-01T00:00:00.000Z",
    },
  };
}

function stubFetch() {
  const fetchMock = vi.fn(
    async (_input: RequestInfo | URL, _init?: RequestInit) => ({
      ok: true,
      status: 200,
      json: async () => okBody(),
    }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function predictCalls(fetchMock: ReturnType<typeof stubFetch>) {
  return fetchMock.mock.calls.filter(
    ([input]) => !String(input).includes("warm=1"),
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  _resetJeeResultCache();
});

describe("JEE query: lean view, warm-up and result cache", () => {
  it("asks the predict function to warm up once per exam on mount", async () => {
    const fetchMock = stubFetch();
    const first = renderHook(() => useJeePredictorQuery(OPTIONS));
    const second = renderHook(() => useJeePredictorQuery(OPTIONS));
    await act(async () => {});
    const warm = fetchMock.mock.calls.filter(([input]) =>
      String(input).includes("warm=1"),
    );
    expect(warm).toHaveLength(1);
    expect(String(warm[0]?.[0])).toBe("/api/predict/jee-main?warm=1");
    expect(warm[0]?.[1]?.method).toBe("POST");
    first.unmount();
    second.unmount();
  });

  it("requests the lean view and answers a repeated input without a second request", async () => {
    const fetchMock = stubFetch();
    const { result } = renderHook(() => useJeePredictorQuery(OPTIONS));
    await act(async () => {
      await result.current.trigger();
    });
    expect(predictCalls(fetchMock)).toHaveLength(1);
    expect(String(predictCalls(fetchMock)[0]?.[0])).toBe(
      "/api/predict/jee-main?view=lean",
    );
    const firstData = result.current.data;
    expect(firstData?.programs).toHaveLength(1);

    let fromCache: boolean | undefined;
    await act(async () => {
      fromCache = await result.current.trigger();
    });
    expect(fromCache).toBe(false);
    expect(predictCalls(fetchMock)).toHaveLength(1);
    expect(result.current.data).toBe(firstData);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it("does not reuse a result for a different input", async () => {
    const fetchMock = stubFetch();
    const { result } = renderHook(() => useJeePredictorQuery(OPTIONS));
    await act(async () => {
      await result.current.trigger();
    });
    await act(async () => {
      await result.current.trigger("54321");
    });
    expect(predictCalls(fetchMock)).toHaveLength(2);
  });
});
