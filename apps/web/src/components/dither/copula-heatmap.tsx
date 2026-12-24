"use client";

import { useState, useRef, useEffect } from "react";
import { BAYER_4X4 } from "./dither-canvas";


// Empirical Kendall tau matrix from 93,334 JoSAA multi-round cutoff sequences
const ROUNDS = [1, 2, 3, 4, 5, 6];

const COPULA_DATA: Record<string, { tau: number; pTau: number; desc: string }> = {
  "1-1": { tau: 1.0, pTau: 1.0, desc: "Self-correlation" },
  "1-2": { tau: 0.959, pTau: 0.959, desc: "Tree 1: Direct queue carryover" },
  "1-3": { tau: 0.924, pTau: -0.342, desc: "Tree 2: Negative partial elasticity (rubber-band)" },
  "1-4": { tau: 0.891, pTau: 0.112, desc: "Tree 3: Long-range structural persistence" },
  "1-5": { tau: 0.865, pTau: 0.054, desc: "Tree 4: Systemic drift" },
  "1-6": { tau: 0.842, pTau: 0.021, desc: "Tree 5: Terminal boundary" },

  "2-2": { tau: 1.0, pTau: 1.0, desc: "Self-correlation" },
  "2-3": { tau: 0.984, pTau: 0.984, desc: "Tree 1: High adjacency coupling" },
  "2-4": { tau: 0.941, pTau: -0.441, desc: "Tree 2: Strongest compensatory rebound" },
  "2-5": { tau: 0.908, pTau: 0.084, desc: "Tree 3: Core branch stabilization" },
  "2-6": { tau: 0.879, pTau: 0.038, desc: "Tree 4: Final allocation dampening" },

  "3-3": { tau: 1.0, pTau: 1.0, desc: "Self-correlation" },
  "3-4": { tau: 0.996, pTau: 0.996, desc: "Tree 1: Near-comonotonic progression" },
  "3-5": { tau: 0.962, pTau: -0.318, desc: "Tree 2: Deferred release exhaustion" },
  "3-6": { tau: 0.928, pTau: 0.062, desc: "Tree 3: Terminal convergence" },

  "4-4": { tau: 1.0, pTau: 1.0, desc: "Self-correlation" },
  "4-5": { tau: 0.998, pTau: 0.998, desc: "Tree 1: Rigidity phase" },
  "4-6": { tau: 0.971, pTau: -0.215, desc: "Tree 2: Late-round queue freezing" },

  "5-5": { tau: 1.0, pTau: 1.0, desc: "Self-correlation" },
  "5-6": { tau: 0.999, pTau: 0.999, desc: "Tree 1: Final freeze" },

  "6-6": { tau: 1.0, pTau: 1.0, desc: "Self-correlation" },
};

function getCell(i: number, j: number) {
  const min = Math.min(i, j);
  const max = Math.max(i, j);
  return COPULA_DATA[`${min}-${max}`] ?? { tau: 0, pTau: 0, desc: "Uncoupled" };
}

export function CopulaHeatmap() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hovered, setHovered] = useState<{ r1: number; r2: number } | null>({ r1: 1, r2: 3 });
  const [viewMode, setViewMode] = useState<"partial" | "marginal">("partial");

  const cellPx = 28;
  const n = 6;
  const size = n * cellPx;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    canvas.width = size;
    canvas.height = size;

    const imgData = ctx.createImageData(size, size);
    const data = imgData.data;

    for (let r = 0; r < size; r++) {
      const rowIdx = Math.floor(r / cellPx);
      const bayerRow = r % 4;

      for (let c = 0; c < size; c++) {
        const colIdx = Math.floor(c / cellPx);
        const idx = (r * size + c) * 4;

        // Cell borders (1px hairline)
        if (r % cellPx === 0 || c % cellPx === 0) {
          data[idx] = 39;
          data[idx + 1] = 39;
          data[idx + 2] = 42;
          data[idx + 3] = 200;
          continue;
        }

        const roundA = rowIdx + 1;
        const roundB = colIdx + 1;
        const cell = getCell(roundA, roundB);
        const val = viewMode === "partial" ? cell.pTau : cell.tau;

        const isHovered =
          hovered &&
          ((hovered.r1 === roundA && hovered.r2 === roundB) ||
            (hovered.r1 === roundB && hovered.r2 === roundA));

        const bayerThresh = BAYER_4X4[bayerRow][c % 4];

        if (roundA === roundB) {
          // Identity diagonal
          const lit = 0.5 > bayerThresh;
          data[idx] = 113;
          data[idx + 1] = 113;
          data[idx + 2] = 122;
          data[idx + 3] = lit ? 120 : 20;
        } else if (val < 0) {
          // Negative correlation (Rubber-Band effect): Hatched dither
          const magnitude = Math.abs(val); // 0 to 1
          const isHatched = ((r + c) & 3) < 2;
          const lit = magnitude > bayerThresh;
          const alpha = lit && isHatched ? (isHovered ? 230 : 170) : 25;

          // Zinc-400 tone for negative elasticity
          data[idx] = 161;
          data[idx + 1] = 161;
          data[idx + 2] = 170;
          data[idx + 3] = alpha;
        } else {
          // Positive correlation: Dense stipple Bayer dither
          const lit = val > bayerThresh;
          const alpha = lit ? (isHovered ? 255 : 200) : 35;

          // White/zinc-100 tone
          data[idx] = 244;
          data[idx + 1] = 244;
          data[idx + 2] = 245;
          data[idx + 3] = alpha;
        }
      }
    }

    ctx.putImageData(imgData, 0, 0);
  }, [hovered, viewMode, size]);

  const activeInfo = hovered ? getCell(hovered.r1, hovered.r2) : null;

  return (
    <figure className="my-8 select-none font-mono">
      {/* Title & Mode Toggle */}
      <div className="mb-2 flex items-center justify-between text-xs text-zinc-400">
        <span className="text-zinc-300 font-medium">
          6D D-Vine Copula Matrix: {viewMode === "partial" ? "Partial Kendall τ (Conditioned)" : "Marginal Kendall τ"}
        </span>
        <div className="flex items-center gap-1.5 text-[11px]">
          <button
            type="button"
            onClick={() => setViewMode("partial")}
            className={viewMode === "partial" ? "bg-zinc-800 text-zinc-100 px-2 py-0.5" : "text-zinc-500 px-2 py-0.5 hover:text-zinc-300"}
          >
            Partial (Tree 2 Rebound)
          </button>
          <span className="text-zinc-700">/</span>
          <button
            type="button"
            onClick={() => setViewMode("marginal")}
            className={viewMode === "marginal" ? "bg-zinc-800 text-zinc-100 px-2 py-0.5" : "text-zinc-500 px-2 py-0.5 hover:text-zinc-300"}
          >
            Marginal (Tree 1)
          </button>
        </div>
      </div>

      {/* Canvas Matrix Container with Subtle Axis Labels */}
      <div className="border-b border-t border-zinc-800/80 py-4 flex flex-col sm:flex-row items-center gap-6">
        <div className="relative">
          {/* Top Axis Labels */}
          <div className="flex pl-6 mb-1 text-[10px] text-zinc-500 tabular-nums">
            {ROUNDS.map((r) => (
              <div key={r} style={{ width: cellPx }} className="text-center">
                R{r}
              </div>
            ))}
          </div>

          <div className="flex items-center">
            {/* Left Axis Labels */}
            <div className="flex flex-col pr-2 text-[10px] text-zinc-500 tabular-nums">
              {ROUNDS.map((r) => (
                <div key={r} style={{ height: cellPx, lineHeight: `${cellPx}px` }} className="text-right">
                  R{r}
                </div>
              ))}
            </div>

            {/* Dither Canvas Matrix */}
            <canvas
              ref={canvasRef}
              style={{ width: size, height: size, imageRendering: "pixelated" }}
              onMouseMove={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const x = e.clientX - rect.left;
                const y = e.clientY - rect.top;
                const col = Math.min(n, Math.max(1, Math.floor(x / cellPx) + 1));
                const row = Math.min(n, Math.max(1, Math.floor(y / cellPx) + 1));
                setHovered({ r1: row, r2: col });
              }}
              className="cursor-crosshair border border-zinc-800"
            />
          </div>
        </div>

        {/* Matrix Inspector Legend */}
        <div className="flex-1 space-y-2 text-xs">
          <div className="text-zinc-300 font-medium">
            {hovered ? `Pair (Round ${hovered.r1}, Round ${hovered.r2})` : "Hover cell to inspect"}
          </div>

          {activeInfo && (
            <div className="space-y-1 text-zinc-400 text-[11px] tabular-nums">
              <div>
                Marginal Kendall τ: <span className="text-zinc-200">{activeInfo.tau.toFixed(3)}</span>
              </div>
              <div>
                Partial Kendall τ:{" "}
                <span className={activeInfo.pTau < 0 ? "text-zinc-100 font-semibold" : "text-zinc-300"}>
                  {activeInfo.pTau.toFixed(3)}
                </span>
                {activeInfo.pTau < 0 && <span className="text-zinc-500 ml-1.5">(negative elasticity)</span>}
              </div>
              <div className="text-zinc-500 pt-1 leading-normal">{activeInfo.desc}</div>
            </div>
          )}

          <div className="pt-2 border-t border-zinc-900 text-[10px] text-zinc-500 leading-relaxed">
            Hatched cells denote negative partial correlations where an early cutoff surge exhausts applicant queues.
            Likelihood Ratio Test: <span className="text-zinc-300 font-semibold">LRT = 145,510.1 (p &lt; 10⁻³⁰⁰)</span>.
          </div>
        </div>
      </div>

      <figcaption className="mt-2 text-[11px] text-zinc-500">
        Empirically fitted pair-copulas across 93,334 sequences reject Markovian independence (c(u, v | w) ≡ 1).
      </figcaption>
    </figure>
  );
}
