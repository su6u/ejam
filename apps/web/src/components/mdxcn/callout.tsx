import { cn } from "@/lib/utils";
import type { ReactNode } from "react";
import { CornerCrosshair } from "./crosshair";

interface MdxcnCalloutProps {
  label?: string;
  type?: "note" | "warning" | "discovery" | "math";
  children: ReactNode;
  className?: string;
}

export function MdxcnCallout({
  label,
  type = "note",
  children,
  className,
}: MdxcnCalloutProps) {
  const typeStyles = {
    note: {
      border: "border-zinc-800",
      accent: "text-zinc-400",
      bg: "bg-zinc-900/30",
      defaultLabel: "NOTE",
      bar: "border-l-zinc-500",
    },
    warning: {
      border: "border-amber-900/40",
      accent: "text-amber-400",
      bg: "bg-amber-950/20",
      defaultLabel: "CRITICAL FAILURE MODE",
      bar: "border-l-amber-500",
    },
    discovery: {
      border: "border-emerald-900/40",
      accent: "text-emerald-400",
      bg: "bg-emerald-950/20",
      defaultLabel: "EMPIRICAL FINDING",
      bar: "border-l-emerald-500",
    },
    math: {
      border: "border-indigo-900/40",
      accent: "text-indigo-400",
      bg: "bg-indigo-950/20",
      defaultLabel: "FORMAL THEOREM",
      bar: "border-l-indigo-500",
    },
  }[type];

  return (
    <div
      className={cn(
        "relative my-6 border border-l-2 p-4 md:p-5 text-sm leading-relaxed",
        typeStyles.border,
        typeStyles.bar,
        typeStyles.bg,
        className
      )}
    >
      <CornerCrosshair position="top-right" />
      <CornerCrosshair position="bottom-right" />
      <div className="mb-2 flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider">
        <span className={typeStyles.accent}>
          {label ?? typeStyles.defaultLabel}
        </span>
      </div>
      <div className="text-zinc-300 font-sans text-[13.5px] leading-relaxed [&>p:not(:last-child)]:mb-2.5">
        {children}
      </div>
    </div>
  );
}
