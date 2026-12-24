"use client";

import Lottie from "lottie-react";
import { cn } from "@/lib/utils";
import loadAnimation from "@/public/lottie/load.json";

/**
 * lottie-web is the heaviest client dependency the predictor route pulls in and
 * is only visible while a query is in flight, so it lives behind the lazy
 * boundary in loading-animation.tsx. Markup is byte-identical to before: the
 * caller's className still decides the rendered size.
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
