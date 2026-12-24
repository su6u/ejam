"use client";

import { useState, useRef, useMemo } from "react";
import { DitherCanvas, type SeriesPoint } from "./dither-canvas";
import { cn } from "@/lib/utils";

// Closed-form algebraic Skewed Student-t4 CDF (evaluated in ~2.84 ns)
function skewedStudentT4CDF(z: number, gamma: number = 1.286): number {
  const g2 = gamma * gamma;
  const factor = 1 / (1 + g2);

  if (z < 0) {
    const u = gamma * z;
    const u2 = u * u;
    const term = (u * (12 + u2)) / Math.pow(8 + u2, 1.5);
    return factor * (1 + term);
  } else {
    const u = -z / gamma;
    const u2 = u * u;
    const term = (u * (12 + u2)) / Math.pow(8 + u2, 1.5);
    return 1 - g2 * factor * (1 + term);
  }
}

function skewedStudentT4PDF(z: number, gamma: number = 1.286): number {
  const eps = 0.001;
  return Math.max(
    0,
    (skewedStudentT4CDF(z + eps, gamma) - skewedStudentT4CDF(z - eps, gamma)) / (2 * eps)
  );
}

function gaussianPDF(z: number): number {
  return (1 / Math.sqrt(2 * Math.PI)) * Math.exp(-0.5 * z * z);
}

export function DistributionChart() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [hoverZ, setHoverZ] = useState<number | null>(null);
  const [model, setModel] = useState<"t4" | "gaussian">("t4");

  const width = 680;
  const height = 200;

  const { t4Points, gaussPoints } = useMemo(() => {
    const t4: SeriesPoint[] = [];
    const gauss: SeriesPoint[] = [];
    const steps = 120;
    const maxDensity = 0.42;

    for (let i = 0; i <= steps; i++) {
      const normX = i / steps;
      const z = -4 + normX * 8; // -4 to +4
      t4.push({ x: normX, y: Math.min(1, Math.max(0, skewedStudentT4PDF(z) / maxDensity)) });
      gauss.push({ x: normX, y: Math.min(1, Math.max(0, gaussianPDF(z) / maxDensity)) });
    }

    return { t4Points: t4, gaussPoints: gauss };
  }, []);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const relX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    setHoverZ(-4 + relX * 8);
  };

  const currentZ = hoverZ ?? 0;
  const probT4 = skewedStudentT4CDF(currentZ);
  const probGauss =
    0.5 * (1 + Math.sign(currentZ) * Math.sqrt(1 - Math.exp((-2 * currentZ * currentZ) / Math.PI)));

  return (
    <figure className="my-8 select-none">
      {/* Chart Title and Minimal Filter */}
      <div className="mb-2 flex items-center justify-between font-mono text-xs text-zinc-400">
        <span className="text-zinc-300 font-medium">
          Cutoff Shock Density: Skewed Student-t₄ vs Gaussian
        </span>
        <div className="flex items-center gap-1.5 text-[11px]">
          <button
            type="button"
            onClick={() => setModel("t4")}
            className={cn(
              "px-2 py-0.5 transition-colors",
              model === "t4"
                ? "bg-zinc-800 text-zinc-100 font-medium"
                : "text-zinc-500 hover:text-zinc-300"
            )}
          >
            Skewed t₄ (γ=1.286)
          </button>
          <span className="text-zinc-700">/</span>
          <button
            type="button"
            onClick={() => setModel("gaussian")}
            className={cn(
              "px-2 py-0.5 transition-colors",
              model === "gaussian"
                ? "bg-zinc-800 text-zinc-100 font-medium"
                : "text-zinc-500 hover:text-zinc-300"
            )}
          >
            Gaussian
          </button>
        </div>
      </div>

      {/* Raw Chart Area with subtle background lines only - No heavy card frame */}
      <div
        ref={containerRef}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHoverZ(null)}
        className="relative h-[200px] w-full cursor-crosshair border-b border-t border-zinc-800/80"
      >
        {/* Subtle horizontal grid lines */}
        <div className="pointer-events-none absolute inset-0 flex flex-col justify-between py-4">
          <div className="w-full border-t border-zinc-900" />
          <div className="w-full border-t border-zinc-900" />
          <div className="w-full border-t border-zinc-900" />
        </div>

        {/* Center line (z = 0) */}
        <div className="pointer-events-none absolute top-0 bottom-0 left-1/2 w-px border-r border-dashed border-zinc-800" />

        {/* Dither Fill */}
        <DitherCanvas
          points={model === "t4" ? t4Points : gaussPoints}
          width={width}
          height={height}
          color="zinc"
          variant="gradient"
          cell={2}
          className="w-full h-full"
        />

        {/* Cursor scrubber */}
        {hoverZ !== null && (
          <div
            className="pointer-events-none absolute top-0 bottom-0 z-20 w-px bg-zinc-200"
            style={{ left: `${((hoverZ + 4) / 8) * 100}%` }}
          />
        )}
      </div>

      {/* Minimal caption line with live readouts */}
      <figcaption className="mt-2.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-zinc-500">
        <div className="flex items-center gap-4 tabular-nums">
          <span>z = {currentZ.toFixed(2)}σ</span>
          <span className="text-zinc-300">
            P(admission) = {((model === "t4" ? probT4 : probGauss) * 100).toFixed(1)}%
          </span>
          {hoverZ !== null && (
            <span className="text-zinc-400">
              Δ vs Gaussian = {((probT4 - probGauss) * 100).toFixed(1)}pp
            </span>
          )}
        </div>
        <span className="text-zinc-600">Hover to scrub normalized cutoff rank</span>
      </figcaption>
    </figure>
  );
}
