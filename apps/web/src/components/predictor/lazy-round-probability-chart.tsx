/**
 * loads the round chart module after the page is up; once preloaded it renders on the
 * sheet's first render like a static import, and until then a box of the chart's size holds
 * its place
 **/

"use client";

import { useEffect, useState } from "react";
import type { RoundChartRow } from "./round-probability-chart";

type ChartModule = typeof import("./round-probability-chart");

let loaded: ChartModule | null = null;
let loading: Promise<ChartModule> | null = null;

export function preloadRoundProbabilityChart(): Promise<ChartModule> {
  loading ??= import("./round-probability-chart").then((mod) => {
    loaded = mod;
    return mod;
  });
  return loading;
}

/** preload once the browser is idle (the user has not opened a sheet yet) */
export function preloadRoundProbabilityChartWhenIdle(): () => void {
  if (loaded || typeof window === "undefined") return () => {};
  const run = () => {
    void preloadRoundProbabilityChart().catch(() => {
      loading = null;
    });
  };
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(run, { timeout: 2000 });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(run, 300);
  return () => window.clearTimeout(id);
}

export function LazyRoundProbabilityChart({
  isMhtCet,
  rows,
}: {
  isMhtCet: boolean;
  rows: RoundChartRow[];
}) {
  const [mod, setMod] = useState<ChartModule | null>(loaded);
  useEffect(() => {
    if (mod) return;
    let live = true;
    preloadRoundProbabilityChart()
      .then((next) => {
        if (live) setMod(next);
      })
      .catch(() => {
        loading = null;
      });
    return () => {
      live = false;
    };
  }, [mod]);
  if (!mod) {
    return (
      <div
        aria-hidden
        className={isMhtCet ? "mt-3 h-36 w-full" : "mt-3 h-44 w-full"}
      />
    );
  }
  return <mod.RoundProbabilityChartBody isMhtCet={isMhtCet} rows={rows} />;
}
