import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

interface MdxcnStepProps {
  number: string | number;
  title: string;
  tag?: string;
  children: ReactNode;
  className?: string;
}

export function MdxcnStep({
  number,
  title,
  tag,
  children,
  className,
}: MdxcnStepProps) {
  const formattedNumber =
    typeof number === "number" ? String(number).padStart(2, "0") : number;

  return (
    <div className={cn("relative my-8 border-l border-zinc-800/80 pl-6 ml-3", className)}>
      <div className="absolute -left-[13px] top-0 flex size-6 items-center justify-center rounded-none border border-zinc-700 bg-zinc-950 font-mono text-[11px] font-bold text-zinc-300">
        {formattedNumber}
      </div>
      <div className="mb-2 flex items-center gap-3">
        <h4 className="font-mono text-base font-semibold text-zinc-100 tracking-tight">
          {title}
        </h4>
        {tag && (
          <span className="font-mono text-[10px] uppercase tracking-wider text-emerald-400 bg-emerald-950/40 border border-emerald-800/50 px-2 py-0.5">
            {tag}
          </span>
        )}
      </div>
      <div className="text-zinc-400 text-sm leading-relaxed">{children}</div>
    </div>
  );
}
