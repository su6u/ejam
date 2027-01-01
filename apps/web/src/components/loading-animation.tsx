"use client";

import { useReducedMotion } from "motion/react";
import { lazy, Suspense } from "react";
import { cn } from "@/lib/utils";

/**
 * the lottie player only renders while a query is in flight, so it is its own chunk; the
 * fallback is the same box the player occupies, so nothing shifts while it loads
 */
const LazyLottiePlayer = lazy(
  () => import("@/components/loading-animation-lottie"),
);

interface LoadingAnimationProps {
  className?: string;
  /** pause loop when user prefers reduced motion */
  respectReducedMotion?: boolean;
  /** the loader is decorative either way; accepted so callers can be explicit */
  "aria-hidden"?: boolean;
}

export function LoadingAnimation({
  className,
  respectReducedMotion = true,
}: LoadingAnimationProps) {
  const shouldReduceMotion = useReducedMotion();
  const paused = respectReducedMotion && shouldReduceMotion;

  if (paused) {
    return <LoadingAnimationPlaceholder className={className} />;
  }

  return (
    <Suspense fallback={<LoadingAnimationPlaceholder className={className} />}>
      <LazyLottiePlayer
        className={cn("size-6 shrink-0 invert dark:invert-0", className)}
      />
    </Suspense>
  );
}

function LoadingAnimationPlaceholder({ className }: { className?: string }) {
  return (
    <div
      className={cn("size-6 rounded-none bg-muted-foreground/25", className)}
      aria-hidden
    />
  );
}
