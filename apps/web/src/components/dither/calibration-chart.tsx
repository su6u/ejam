"use client";

import { useState, useRef, useEffect } from "react";
import { BAYER_4X4 } from "./dither-canvas";

interface CalibrationBucket {
  bin: string;
  nominal: number;
  baseline: number;
  engine: number;
  count: number;
}

const BUCKETS: CalibrationBucket[] = [
  { bin: "0–10%", nominal: 0.05, baseline: 0.142, engine: 0.054, count: 184500 },
  { bin: "10–20%", nominal: 0.15, baseline: 0.231, engine: 0.158, count: 162100 },
  { bin: "20–30%", nominal: 0.25, baseline: 0.318, engine: 0.252, count: 149300 },
  { bin: "30–40%", nominal: 0.35, baseline: 0.405, engine: 0.347, count: 158200 },
  { bin: "40–50%", nominal: 0.45, baseline: 0.489, engine: 0.453, count: 172400 },
  { bin: "50–60%", nominal: 0.55, baseline: 0.598, engine: 0.548, count: 189100 },
  { bin: "60–70%", nominal: 0.65, baseline: 0.692, engine: 0.646, count: 176500 },
  { bin: "70–80%", nominal: 0.75, baseline: 0.812, engine: 0.754, count: 164200 },
  { bin: "80–90%", nominal: 0.85, baseline: 0.895, engine: 0.851, count: 142000 },
  { bin: "90–100%", nominal: 0.95, baseline: 0.796, engine: 0.961, count: 98204 },
];

const PHASE_CYCLE = [
  [0, 0],
  [2, 2],
  [1, 3],
  [3, 1],
];

export function CalibrationChart() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(9);
  const active = hoveredIdx !== null ? BUCKETS[hoveredIdx] : BUCKETS[9];

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const cell = 2;
    const width = 680;
    const height = 200;
    const cols = Math.floor(width / cell);
    const rows = Math.floor(height / cell);

    if (canvas.width !== cols || canvas.height !== rows) {
      canvas.width = cols;
      canvas.height = rows;
    }

    let animFrame: number;
    const startTime = performance.now();
    const dissolveDuration = 600;

    const render = (now: number) => {
      const elapsed = now - startTime;
      const dissolveProgress = Math.min(1, elapsed / dissolveDuration);
      const thresholdOffset = (1 - (1 - Math.pow(1 - dissolveProgress, 2))) * 0.4;

      const tick = Math.floor(now / 110);
      const [phaseX, phaseY] = PHASE_CYCLE[tick % 4];

      const imgData = ctx.createImageData(cols, rows);
      const data = imgData.data;

      const nBuckets = BUCKETS.length;
      const bucketCols = cols / nBuckets;

      for (let b = 0; b < nBuckets; b++) {
        const bucket = BUCKETS[b];
        const isSelected = hoveredIdx === b;
        const startCol = Math.floor(b * bucketCols);
        const endCol = Math.floor((b + 1) * bucketCols);
        const midCol = Math.floor((startCol + endCol) / 2);
        const gutter = 3;

        const engineTop = Math.floor((1 - bucket.engine) * (rows - 8));
        const baseTop = Math.floor((1 - bucket.baseline) * (rows - 8));
        const idealRow = Math.floor((1 - bucket.nominal) * (rows - 8));

        for (let r = 0; r < rows; r++) {
          const bayerRow = (r + phaseY) % 4;

          for (let c = startCol; c < endCol; c++) {
            const idx = (r * cols + c) * 4;

            // Ideal tick line
            if (r === idealRow && c % 3 !== 0) {
              data[idx] = 113;
              data[idx + 1] = 113;
              data[idx + 2] = 122;
              data[idx + 3] = 180;
              continue;
            }

            // Engine bar slot
            if (c >= startCol + gutter && c < midCol - 1) {
              if (r >= engineTop && r < rows - 2) {
                const bayerCol = (c + phaseX) % 4;
                const bayerThreshold = BAYER_4X4[bayerRow][bayerCol] + thresholdOffset;
                const depth = (rows - 2 - engineTop) || 1;
                const density = (r - engineTop) / depth;
                const lit = density > bayerThreshold - (isSelected ? 0.15 : 0);
                let alpha = lit ? (isSelected ? 245 : 210) : 35;

                // Borderline sparkle
                if (Math.abs(density - bayerThreshold) < 0.08 && (c + r + tick) % 3 === 0) {
                  alpha = lit ? 255 : 80;
                }

                data[idx] = 244;
                data[idx + 1] = 244;
                data[idx + 2] = 245;
                data[idx + 3] = alpha;

                if (r === engineTop) {
                  data[idx + 3] = 255;
                }
              }
            }

            // Baseline bar slot (hatched pattern)
            if (c >= midCol + 1 && c < endCol - gutter) {
              if (r >= baseTop && r < rows - 2) {
                const isHatched = ((c + r + phaseX) & 3) < 2;
                const alpha = isHatched ? 130 : 25;

                data[idx] = 113;
                data[idx + 1] = 113;
                data[idx + 2] = 122;
                data[idx + 3] = alpha;

                if (r === baseTop) {
                  data[idx + 3] = 160;
                }
              }
            }
          }
        }
      }

      ctx.putImageData(imgData, 0, 0);

      animFrame = requestAnimationFrame(render);
    };

    animFrame = requestAnimationFrame(render);

    return () => {
      if (animFrame) cancelAnimationFrame(animFrame);
    };
  }, [hoveredIdx]);

  return (
    <figure className="my-8 select-none font-mono">
      <div className="mb-2 flex items-center justify-between text-xs text-zinc-400">
        <span className="text-zinc-300 font-medium">
          Reliability: Predicted Probability vs Observed Allotment
        </span>
        <div className="flex items-center gap-3 text-[11px] text-zinc-500">
          <div className="flex items-center gap-1.5">
            <span className="inline-block size-2 bg-zinc-200" />
            <span>Engine (ECE 2.96% · Dither)</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="inline-block size-2 bg-zinc-600" />
            <span>Baseline (ECE 12.56% · Hatched)</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-3 border-t border-dashed border-zinc-500" />
            <span>Ideal</span>
          </div>
        </div>
      </div>

      <div
        ref={containerRef}
        onMouseLeave={() => setHoveredIdx(9)}
        onMouseMove={(e) => {
          if (!containerRef.current) return;
          const rect = containerRef.current.getBoundingClientRect();
          const relX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
          const idx = Math.min(BUCKETS.length - 1, Math.floor(relX * BUCKETS.length));
          setHoveredIdx(idx);
        }}
        className="relative h-[200px] w-full overflow-hidden border border-zinc-800 bg-zinc-950 p-2"
      >
        <canvas
          ref={canvasRef}
          style={{ width: "100%", height: "100%", imageRendering: "pixelated" }}
          className="block"
        />
      </div>

      <figcaption className="mt-2.5 flex items-center justify-between text-[11px] text-zinc-500">
        <span className="text-zinc-400">
          Bucket <strong className="text-zinc-200">{active.bin}</strong>: Engine{" "}
          <strong className="text-zinc-100">{(active.engine * 100).toFixed(1)}%</strong> vs Baseline{" "}
          <span className="text-zinc-400">{(active.baseline * 100).toFixed(1)}%</span> (
          {active.count.toLocaleString()} trials)
        </span>
        <span className="text-zinc-600">Hover across bins</span>
      </figcaption>
    </figure>
  );
}
