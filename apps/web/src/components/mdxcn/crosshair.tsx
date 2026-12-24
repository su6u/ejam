import { cn } from "@/lib/utils";

interface CornerCrosshairProps {
  position: "top-left" | "top-right" | "bottom-left" | "bottom-right";
  className?: string;
}

export function CornerCrosshair({ position, className }: CornerCrosshairProps) {
  const positionClasses = {
    "top-left": "top-0 left-0 -translate-x-1/2 -translate-y-1/2",
    "top-right": "top-0 right-0 translate-x-1/2 -translate-y-1/2",
    "bottom-left": "bottom-0 left-0 -translate-x-1/2 translate-y-1/2",
    "bottom-right": "bottom-0 right-0 translate-x-1/2 translate-y-1/2",
  };

  return (
    <span
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute z-20 flex size-3.5 items-center justify-center select-none text-zinc-500/60 dark:text-zinc-400/60",
        positionClasses[position],
        className
      )}
    >
      <svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="size-3.5"
      >
        <path d="M12 4V20M20 12H4" />
      </svg>
    </span>
  );
}
