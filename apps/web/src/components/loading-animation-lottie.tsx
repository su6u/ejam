"use client";

import Lottie from "lottie-react";
import { cn } from "@/lib/utils";
import loadAnimation from "@/public/lottie/loading.json";

/**
 * lottie-web is the heaviest client dependency of the predictor route and only shows while a
 * query is in flight, so it is loaded lazily by loading-animation.tsx
 */
export default function LoadingAnimationLottie({
  className,
}: {
  className?: string;
}) {
  return (
    <Lottie
      animationData={loadAnimation}
      loop
      aria-hidden
      className={cn("size-6 shrink-0 invert dark:invert-0", className)}
    />
  );
}
