import type { PredictorExamId } from "./types";

export * from "./jee";
export * from "./load-decoder";
export * from "./mht-cet";
export * from "./types";

export function supportedSortModes(
  examId: PredictorExamId,
): ReadonlyArray<"balanced" | "chance" | "closing-rank" | "institute"> {
  return examId === "mht-cet"
    ? ["chance", "closing-rank", "institute"]
    : ["balanced", "chance", "closing-rank", "institute"];
}
