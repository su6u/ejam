"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { cn } from "@/lib/utils";

// 4x4 ordered Bayer matrix normalized to [0, 1] thresholds
export const BAYER_4X4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
].map((row) => row.map((v) => (v + 0.5) / 16));

export type DitherVariant = "gradient" | "dotted" | "hatched" | "solid";

export interface SeriesPoint {
  x: number;
  y: number; // normalized 0 to 1 (1 = top, 0 = baseline)
}

export interface DitherCanvasProps {
  points: SeriesPoint[];
  width: number;
  height: number;
  color?: "zinc" | "white" | "muted" | "emerald" | "amber";
  variant?: DitherVariant;
  cell?: number;
  className?: string;
  style?: CSSProperties;
  shimmer?: boolean;
}

const COLOR_RGB: Record<string, [number, number, number]> = {
  zinc: [212, 212, 216],
  white: [244, 244, 245],
  muted: [140, 140, 148],
  emerald: [52, 211, 153],
  amber: [251, 191, 36],
};

const PHASE_CYCLE = [
  [0, 0],
  [2, 2],
  [1, 3],
  [3, 1],
];

export function DitherCanvas({
  points,
  width,
  height,
  color = "zinc",
  variant = "gradient",
  cell = 2,
  className,
  style,
  shimmer = true,
}: DitherCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || width <= 0 || height <= 0 || points.length === 0) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const cols = Math.floor(width / cell);
    const rows = Math.floor(height / cell);

    if (canvas.width !== cols || canvas.height !== rows) {
      canvas.width = cols;
      canvas.height = rows;
    }

    const rgb = COLOR_RGB[color] ?? COLOR_RGB.zinc;
    const [r, g, b] = rgb;

    const sortedPoints = [...points].sort((a, b) => a.x - b.x);
    const curveHeights = new Float32Array(cols);

    for (let c = 0; c < cols; c++) {
      const normX = c / (cols - 1 || 1);
      let h = 0;
      if (normX <= sortedPoints[0].x) {
        h = sortedPoints[0].y;
      } else if (normX >= sortedPoints[sortedPoints.length - 1].x) {
        h = sortedPoints[sortedPoints.length - 1].y;
      } else {
        for (let i = 0; i < sortedPoints.length - 1; i++) {
          const p1 = sortedPoints[i];
          const p2 = sortedPoints[i + 1];
          if (normX >= p1.x && normX <= p2.x) {
            const t = (normX - p1.x) / (p2.x - p1.x || 1);
            h = p1.y + t * (p2.y - p1.y);
            break;
          }
        }
      }
      curveHeights[c] = Math.max(0, Math.min(1, h));
    }

    let animationFrameId: number;
    const startTime = performance.now();
    const dissolveDuration = 600; // Entrance dissolve where pixels materialise by Bayer threshold

    const render = (now: number) => {
      const elapsed = now - startTime;
      const dissolveProgress = Math.min(1, elapsed / dissolveDuration);
      // Ease out threshold
      const thresholdOffset = (1 - (1 - Math.pow(1 - dissolveProgress, 2))) * 0.45;

      // Temporal phase shift tick (~10 fps retro blink cadence)
      const tick = Math.floor(now / 100);
      const [phaseX, phaseY] = shimmer ? PHASE_CYCLE[tick % 4] : [0, 0];

      const imgData = ctx.createImageData(cols, rows);
      const data = imgData.data;

      for (let row = 0; row < rows; row++) {
        const normYFromBottom = (rows - 1 - row) / (rows || 1);
        const bayerRow = (row + phaseY) % 4;

        for (let col = 0; col < cols; col++) {
          const curveHeight = curveHeights[col];
          const idx = (row * cols + col) * 4;

          if (normYFromBottom <= curveHeight) {
            const bayerCol = (col + phaseX) % 4;
            const bayerThreshold = BAYER_4X4[bayerRow][bayerCol] + thresholdOffset;
            let alpha = 0;

            if (variant === "solid") {
              alpha = 200;
            } else if (variant === "dotted") {
              alpha = col % 2 === 0 && row % 2 === 0 ? 180 : 0;
            } else if (variant === "hatched") {
              alpha = (col + row) % 3 === 0 ? 190 : 25;
            } else {
              // "gradient" dither
              const distFromTop = (curveHeight - normYFromBottom) / (curveHeight || 0.001);
              const targetDensity = 0.15 + 0.85 * distFromTop;
              const isOn = targetDensity >= bayerThreshold;

              alpha = isOn ? 180 : 15;

              // Crisp contour line on top edge
              if (Math.abs(normYFromBottom - curveHeight) < 1.5 / rows) {
                alpha = 240;
              }

              // Subtle edge sparkle on borderline pixels
              if (shimmer && Math.abs(targetDensity - bayerThreshold) < 0.06) {
                if ((col + row + tick) % 3 === 0) {
                  alpha = isOn ? 230 : 60;
                }
              }
            }

            data[idx] = r;
            data[idx + 1] = g;
            data[idx + 2] = b;
            data[idx + 3] = alpha;
          } else {
            data[idx + 3] = 0;
          }
        }
      }

      ctx.putImageData(imgData, 0, 0);

      // Keep running if shimmering or during dissolve
      if (shimmer || dissolveProgress < 1) {
        animationFrameId = requestAnimationFrame(render);
      }
    };

    animationFrameId = requestAnimationFrame(render);

    return () => {
      if (animationFrameId) {
        cancelAnimationFrame(animationFrameId);
      }
    };
  }, [points, width, height, color, variant, cell, shimmer]);

  return (
    <div
      className={cn("relative overflow-hidden select-none", className)}
      style={{ width, height, ...style }}
    >
      <canvas
        ref={canvasRef}
        style={{
          width: "100%",
          height: "100%",
          imageRendering: "pixelated",
        }}
        className="absolute inset-0 block"
      />
    </div>
  );
}
