import { homeCardsRowClass } from "@/components/app-layout";
import { TOOL_REQUEST_ISSUE_URL } from "@/lib/github";
import { cn } from "@/lib/utils";

const LOOP_W = 200;
const LOOP_H = 64;

// One pen stroke around the label: a tilted ellipse swept a little past a full turn, with the
// radius growing along the stroke so the end overshoots the start like a real loop does.
function handLoopPath(): string {
  const cx = LOOP_W / 2;
  const cy = LOOP_H / 2 + 1;
  const rx = 88;
  const ry = 23;
  const tilt = (-3 * Math.PI) / 180;
  const start = (-165 * Math.PI) / 180;
  const sweep = (392 * Math.PI) / 180;
  const n = 56;
  const pts: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const a = start + sweep * u;
    const r =
      (0.95 + 0.12 * u) *
      (1 + 0.035 * Math.cos(a - 0.4)) *
      (1 + 0.015 * Math.sin(3 * a + 1.3));
    const x = rx * r * Math.cos(a);
    const y = ry * r * Math.sin(a) - 3 * u;
    pts.push([
      cx + x * Math.cos(tilt) - y * Math.sin(tilt),
      cy + x * Math.sin(tilt) + y * Math.cos(tilt),
    ]);
  }
  const f = (v: number) => v.toFixed(1);
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  // Catmull-Rom through the samples, as cubic beziers
  for (let i = 0; i < n; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(n, i + 2)];
    d += `C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return d;
}

const LOOP_PATH = handLoopPath();

export function HomeRequestTool() {
  return (
    <div className={cn(homeCardsRowClass, "text-center")}>
      <p className="font-instrument-sans text-pretty text-[0.9375rem] leading-[1.55] tracking-normal text-white/45 sm:text-[15px] sm:text-base">
        There is only one tool shipped so far. If you need something that
        isn&apos;t here yet, I&apos;d love to hear what would help{" "}
        <a
          href={TOOL_REQUEST_ISSUE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(
            "relative inline align-baseline text-[0.9375rem] font-medium leading-none text-white/80 transition-[color,transform] duration-150 ease-out sm:text-[15px]",
            "after:absolute after:-inset-x-[0.45em] after:-inset-y-[0.35em] after:content-['']",
            "active:scale-[0.96] motion-reduce:active:scale-100",
            "[@media(hover:hover)_and_(pointer:fine)]:hover:text-white",
          )}
        >
          <span className="relative inline-block whitespace-nowrap px-[0.45em] py-[0.15em]">
            <svg
              aria-hidden
              viewBox={`0 0 ${LOOP_W} ${LOOP_H}`}
              preserveAspectRatio="none"
              className="pointer-events-none absolute left-1/2 top-1/2 h-[2.3em] w-[112%] -translate-x-1/2 -translate-y-1/2 overflow-visible"
            >
              <title>Loop</title>
              <defs>
                {/* crayon: low-frequency noise roughens the edge, high-frequency noise punches waxy gaps */}
                <filter
                  id="request-tool-crayon"
                  x="-5%"
                  y="-15%"
                  width="110%"
                  height="130%"
                  colorInterpolationFilters="sRGB"
                >
                  <feTurbulence
                    type="fractalNoise"
                    baseFrequency="0.55"
                    numOctaves={2}
                    seed={4}
                    result="wobble"
                  />
                  <feDisplacementMap
                    in="SourceGraphic"
                    in2="wobble"
                    scale={2.2}
                    xChannelSelector="R"
                    yChannelSelector="G"
                    result="rough"
                  />
                  <feTurbulence
                    type="fractalNoise"
                    baseFrequency="1.6 2.4"
                    numOctaves={2}
                    seed={11}
                    result="grain"
                  />
                  <feColorMatrix
                    in="grain"
                    type="matrix"
                    values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -3 0 0 0 2.4"
                    result="tooth"
                  />
                  <feComposite in="rough" in2="tooth" operator="in" />
                </filter>
              </defs>
              <g
                filter="url(#request-tool-crayon)"
                fill="none"
                stroke="#F45611"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d={LOOP_PATH} strokeWidth={3} />
                <path
                  d={LOOP_PATH}
                  strokeWidth={1.6}
                  transform="translate(0.8 0.5)"
                  opacity={0.55}
                />
              </g>
            </svg>
            <span className="relative z-10">Request a tool</span>
          </span>
        </a>
      </p>
    </div>
  );
}
