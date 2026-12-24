import { cn } from "@/lib/utils";
import { CornerCrosshair } from "./crosshair";
import type { ReactNode } from "react";

interface MdxcnFrameProps {
  children: ReactNode;
  className?: string;
  header?: ReactNode;
  title?: string;
  tag?: string;
  showCrosshairs?: boolean;
}

export function MdxcnFrame({
  children,
  className,
  header,
  title,
  tag,
  showCrosshairs = true,
}: MdxcnFrameProps) {
  return (
    <div
      className={cn(
        "relative rounded-none border border-zinc-800/80 bg-zinc-950/40 backdrop-blur-xs transition-colors hover:border-zinc-700/80",
        className
      )}
    >
      {showCrosshairs && (
        <>
          <CornerCrosshair position="top-left" />
          <CornerCrosshair position="top-right" />
          <CornerCrosshair position="bottom-left" />
          <CornerCrosshair position="bottom-right" />
        </>
      )}

      {(header || title || tag) && (
        <div className="flex items-center justify-between border-b border-zinc-800/80 px-4 py-2 text-xs">
          <div className="flex items-center gap-2">
            {tag && (
              <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-emerald-400/90">
                {tag}
              </span>
            )}
            {title && (
              <span className="font-mono text-zinc-300 font-medium">
                {title}
              </span>
            )}
          </div>
          {header && <div>{header}</div>}
        </div>
      )}

      <div className="p-4 md:p-6">{children}</div>
    </div>
  );
}
