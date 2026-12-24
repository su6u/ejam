"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { CornerCrosshair } from "./crosshair";
import { cn } from "@/lib/utils";

interface MdxcnTerminalProps {
  code: string;
  language?: string;
  filename?: string;
  className?: string;
  showLineNumbers?: boolean;
}

export function MdxcnTerminal({
  code,
  language = "bash",
  filename,
  className,
  showLineNumbers = false,
}: MdxcnTerminalProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // fallback
    }
  };

  const lines = code.trim().split("\n");

  return (
    <div
      className={cn(
        "group relative my-6 border border-zinc-800 bg-zinc-950 font-mono text-xs",
        className
      )}
    >
      <CornerCrosshair position="top-left" />
      <CornerCrosshair position="top-right" />
      <CornerCrosshair position="bottom-left" />
      <CornerCrosshair position="bottom-right" />

      <div className="flex items-center justify-between border-b border-zinc-800/80 bg-zinc-900/50 px-4 py-2">
        <div className="flex items-center gap-2">
          <span className="size-2 rounded-full bg-zinc-600/80" />
          <span className="size-2 rounded-full bg-zinc-700/80" />
          <span className="size-2 rounded-full bg-zinc-800/80" />
          {filename && (
            <span className="ml-2 font-mono text-[11px] text-zinc-400">
              {filename}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[10px] uppercase tracking-wider text-zinc-500">
            {language}
          </span>
          <button
            type="button"
            onClick={handleCopy}
            className="flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900/80 px-2 py-1 text-[11px] text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 active:scale-[0.96] transition-transform"
            aria-label="Copy code"
          >
            {copied ? (
              <>
                <Check className="size-3 text-emerald-400" />
                <span className="text-emerald-400">Copied</span>
              </>
            ) : (
              <>
                <Copy className="size-3" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
      </div>

      <div className="overflow-x-auto p-4 leading-relaxed text-zinc-300">
        <pre className="font-mono text-[12.5px] leading-5">
          {lines.map((line, idx) => (
            <div key={idx} className="table-row">
              {showLineNumbers && (
                <span className="table-cell pr-4 select-none text-right font-mono text-zinc-600">
                  {idx + 1}
                </span>
              )}
              <span className="table-cell">{line}</span>
            </div>
          ))}
        </pre>
      </div>
    </div>
  );
}
