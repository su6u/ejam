import { cn } from "@/lib/utils";

type DashedLineProps = {
  className?: string;
  /** stroke color, defaults to #454545 */
  color?: string;
};

/** full-width horizontal rule with rounded dash caps */
export function DashedLine({ className, color = "#454545" }: DashedLineProps) {
  return (
    <div aria-hidden className={cn("w-full", className)}>
      <svg
        width="100%"
        height="2"
        className="block overflow-visible"
        focusable="false"
      >
        <title>Decorative dashed line</title>
        <line
          x1="1"
          y1="1"
          x2="100%"
          y2="1"
          stroke={color}
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray="8 14"
        />
      </svg>
    </div>
  );
}
