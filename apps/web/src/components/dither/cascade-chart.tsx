"use client";

import { useState, useRef, useEffect } from "react";
import { BAYER_4X4 } from "./dither-canvas";
import { cn } from "@/lib/utils";

interface CascadeTier {
  id: string;
  name: string;
  example: string;
  multiplier: number;
  cumulativeSeats: number;
  description: string;
}

const TIERS: CascadeTier[] = [
  {
    id: "iit",
    name: "Apex IITs",
    example: "IIT Bombay, Delhi, Madras CSE",
    multiplier: 1.0,
    cumulativeSeats: 1.0,
    description: "Initial vacancy injection. Upstream seat added.",
  },
  {
    id: "nit_top",
    name: "Tier-1 NITs",
    example: "NIT Trichy, Surathkal, Warangal CSE",
    multiplier: 1.84,
    cumulativeSeats: 2.84,
    description: "Students upgrade into IITs, freeing top NIT slots.",
  },
  {
    id: "nit_mid",
    name: "Mid NITs & Core",
    example: "NIT Rourkela, Calicut, Jaipur ECE/EE",
    multiplier: 2.31,
    cumulativeSeats: 5.15,
    description: "Peak branch ripple across secondary choices.",
  },
  {
    id: "iiit",
    name: "IIITs & State Top",
    example: "IIIT Jabalpur, Gwalior, Pune CSE",
    multiplier: 1.51,
    cumulativeSeats: 6.66,
    description: "Terminal absorption across state and IIIT pools.",
  },
];

const PHASE_CYCLE = [
  [0, 0],
  [2, 2],
  [1, 3],
  [3, 1],
];

export function CascadeChart() {
  const [activeTier, setActiveTier] = useState<CascadeTier>(TIERS[3]);
  const canvasRefs = useRef<(HTMLCanvasElement | null)[]>([]);

  useEffect(() => {
    let animFrame: number;
    const startTime = performance.now();
    const dissolveDuration = 600;

    const render = (now: number) => {
      const elapsed = now - startTime;
      const dissolveProgress = Math.min(1, elapsed / dissolveDuration);
      const thresholdOffset = (1 - (1 - Math.pow(1 - dissolveProgress, 2))) * 0.4;

      const tick = Math.floor(now / 110);
      const [phaseX, phaseY] = PHASE_CYCLE[tick % 4];

      TIERS.forEach((tier, idx) => {
        const canvas = canvasRefs.current[idx];
        if (!canvas) return;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        const cell = 2;
        const width = 640;
        const height = 12;
        const cols = Math.floor(width / cell);
        const rows = Math.floor(height / cell);

        if (canvas.width !== cols || canvas.height !== rows) {
          canvas.width = cols;
          canvas.height = rows;
        }

        const imgData = ctx.createImageData(cols, rows);
        const data = imgData.data;

        const fillCol = Math.floor((tier.cumulativeSeats / 6.66) * cols);
        const isSelected = activeTier.id === tier.id;

        for (let r = 0; r < rows; r++) {
          const bayerRow = (r + phaseY) % 4;

          for (let c = 0; c < cols; c++) {
            const pIdx = (r * cols + c) * 4;

            if (c <= fillCol) {
              const bayerCol = (c + phaseX) % 4;
              const bayerThreshold = BAYER_4X4[bayerRow][bayerCol] + thresholdOffset;
              const frontierDist = (fillCol - c) / (fillCol || 1);
              const density = 0.3 + 0.7 * frontierDist;
              const lit = density > bayerThreshold;

              let alpha = lit ? (isSelected ? 245 : 180) : 35;

              // Threshold edge sparkle
              if (Math.abs(density - bayerThreshold) < 0.08 && (c + r + tick) % 3 === 0) {
                alpha = lit ? 255 : 75;
              }

              data[pIdx] = 244;
              data[pIdx + 1] = 244;
              data[pIdx + 2] = 245;
              data[pIdx + 3] = alpha;

              if (c === fillCol) {
                data[pIdx + 3] = 255;
              }
            } else {
              const isDot = r % 2 === 0 && c % 4 === 0;
              data[pIdx] = 113;
              data[pIdx + 1] = 113;
              data[pIdx + 2] = 122;
              data[pIdx + 3] = isDot ? 40 : 0;
            }
          }
        }

        ctx.putImageData(imgData, 0, 0);
      });

      animFrame = requestAnimationFrame(render);
    };

    animFrame = requestAnimationFrame(render);

    return () => {
      if (animFrame) cancelAnimationFrame(animFrame);
    };
  }, [activeTier]);

  return (
    <figure className="my-8 select-none font-mono">
      <div className="mb-2 flex items-center justify-between text-xs text-zinc-400">
        <span className="text-zinc-300 font-medium">
          The Vacancy Cascade: 1 Apex Seat = ~6.66 Downstream Upgrades
        </span>
        <span className="text-zinc-500 text-[11px] tabular-nums">
          Coupling multiplier &gt; 1.0
        </span>
      </div>

      <div className="border-b border-t border-zinc-800/80 py-4 space-y-3">
        {TIERS.map((tier, idx) => {
          const isSelected = activeTier.id === tier.id;

          return (
            <div
              key={tier.id}
              onClick={() => setActiveTier(tier)}
              className={cn(
                "group cursor-pointer rounded-xs px-2 py-1.5 transition-colors",
                isSelected ? "bg-zinc-900/80" : "hover:bg-zinc-900/40"
              )}
            >
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className={cn("font-medium", isSelected ? "text-zinc-100" : "text-zinc-400")}>
                  {tier.name}
                  <span className="ml-2 font-normal text-zinc-500 text-[11px]">
                    ({tier.example})
                  </span>
                </span>
                <span className="tabular-nums text-zinc-400 text-[11px]">
                  +{tier.multiplier.toFixed(2)} seats · Σ = {tier.cumulativeSeats.toFixed(2)}
                </span>
              </div>

              <div className="relative h-2.5 w-full overflow-hidden">
                <canvas
                  ref={(el) => {
                    canvasRefs.current[idx] = el;
                  }}
                  style={{ width: "100%", height: "100%", imageRendering: "pixelated" }}
                  className="block"
                />
              </div>
            </div>
          );
        })}
      </div>

      <figcaption className="mt-2.5 flex items-center justify-between text-[11px] text-zinc-500">
        <span className="text-zinc-400">
          Selected: <strong className="text-zinc-200">{activeTier.name}</strong> — {activeTier.description}
        </span>
        <span className="text-zinc-600">Click any tier to inspect cascade</span>
      </figcaption>
    </figure>
  );
}
