import { describe, expect, it } from "vitest";
import { defaultPredictionYear, JAM_JOSAA, JAM_JOSAA_V5 } from "./model-config";

describe("defaultPredictionYear", () => {
  it("forecasts the next season once this year's season is over", () => {
    expect(defaultPredictionYear(2026, new Date(2026, 11, 26))).toBe(2027);
    expect(defaultPredictionYear(2026, new Date(2026, 8, 1))).toBe(2027);
  });

  it("forecasts this year's season while it can still be running", () => {
    expect(defaultPredictionYear(2026, new Date(2026, 6, 15))).toBe(2026);
    expect(defaultPredictionYear(2026, new Date(2026, 7, 31))).toBe(2026);
  });

  it("forecasts the calendar year before its first round is published", () => {
    expect(defaultPredictionYear(2026, new Date(2027, 2, 1))).toBe(2027);
  });
});

describe("active model", () => {
  it("is jam-josaa-v5", () => {
    expect(JAM_JOSAA).toBe(JAM_JOSAA_V5);
  });
});
