"use client";

import type { PredictionProvenance } from "@ejam/data";
import { useCallback, useEffect, useRef, useState } from "react";
import { predictorUsesQuotaHomeState } from "@/hooks/use-predictor-state";
import {
  buildJeePredictionRequest,
  loadPredictionDecoder,
  type PredictorDisplayResult,
  preloadPredictionDecoderWhenIdle,
} from "@/lib/predictor-adapters";
import type { PredictorQueryOptions, PredictorQueryResult } from "../types";

type Decoder = Awaited<ReturnType<typeof loadPredictionDecoder>>;

function readErrorMessage(decoder: Decoder, body: unknown): string {
  return decoder.decodePredictionError(body)?.message ?? "Prediction failed";
}

/**
 * this tab's recent decoded results: a prediction is a pure function of the input and the
 * index build, so a repeated input (OPEN -> OBC -> OPEN) skips the network. bounded in size
 * and age so a new deploy's index is picked up within minutes
 */
const RESULT_CACHE_LIMIT = 12;
const RESULT_CACHE_TTL_MS = 10 * 60_000;
type CachedResult = {
  result: PredictorDisplayResult;
  provenance: PredictionProvenance;
  at: number;
};
const resultCache = new Map<string, CachedResult>();

function cachedResult(key: string): CachedResult | null {
  const hit = resultCache.get(key);
  if (!hit) return null;
  resultCache.delete(key);
  if (Date.now() - hit.at > RESULT_CACHE_TTL_MS) return null;
  resultCache.set(key, hit);
  return hit;
}

function rememberResult(
  key: string,
  result: PredictorDisplayResult,
  provenance: PredictionProvenance,
): void {
  resultCache.delete(key);
  resultCache.set(key, { result, provenance, at: Date.now() });
  while (resultCache.size > RESULT_CACHE_LIMIT) {
    const oldest = resultCache.keys().next().value;
    if (oldest === undefined) break;
    resultCache.delete(oldest);
  }
}

/** for tests only */
export function _resetJeeResultCache(): void {
  resultCache.clear();
  warmedExams.clear();
}

/**
 * exams already asked to warm up in this page load: a fresh server instance loads the index
 * on its first request, so the page triggers that while the student is still typing a rank
 */
const warmedExams = new Set<string>();

function warmPredictor(examId: string): void {
  if (warmedExams.has(examId) || typeof fetch !== "function") return;
  warmedExams.add(examId);
  void Promise.resolve()
    .then(() => fetch(`/api/predict/${examId}?warm=1`, { method: "POST" }))
    .catch(() => {});
}

function inputKey(options: PredictorQueryOptions): string {
  return JSON.stringify([
    options.predictorExamId,
    options.rank,
    options.apiSeatType,
    options.apiGender,
    options.quota,
    options.homeState,
    options.has_ews_certificate,
  ]);
}

export function useJeePredictorQuery(
  options: PredictorQueryOptions,
): PredictorQueryResult {
  const enabled = options.predictorExamId !== "mht-cet";
  const [data, setData] = useState<PredictorDisplayResult | null>(null);
  const [provenance, setProvenance] = useState<PredictionProvenance | null>(
    null,
  );
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const generationRef = useRef(0);
  const controllerRef = useRef<AbortController | null>(null);
  const inFlightKeyRef = useRef<string | null>(null);
  const settledKeyRef = useRef<string | null>(null);
  const currentKey = inputKey(options);

  useEffect(() => {
    if (enabled && inFlightKeyRef.current === currentKey) {
      return;
    }
    generationRef.current += 1;
    controllerRef.current?.abort();
    controllerRef.current = null;
    inFlightKeyRef.current = null;
    if (!enabled || settledKeyRef.current !== currentKey) {
      settledKeyRef.current = null;
      setData(null);
      setProvenance(null);
      setError(null);
      setIsLoading(false);
    }
  }, [currentKey, enabled]);

  useEffect(
    () => () => {
      controllerRef.current?.abort();
    },
    [],
  );

  useEffect(() => {
    if (enabled) warmPredictor(options.predictorExamId);
  }, [enabled, options.predictorExamId]);

  useEffect(() => {
    if (enabled) return preloadPredictionDecoderWhenIdle();
  }, [enabled]);

  const trigger = useCallback(
    async (rankOverride?: string): Promise<boolean> => {
      const rank = rankOverride ?? options.rank;
      if (!enabled || !rank || Number.isNaN(Number(rank))) return false;

      const requestKey = JSON.stringify([
        options.predictorExamId,
        rank,
        options.apiSeatType,
        options.apiGender,
        options.quota,
        options.homeState,
        options.has_ews_certificate,
      ]);
      const generation = ++generationRef.current;
      const isCurrent = () => generation === generationRef.current;
      controllerRef.current?.abort();
      const cached = cachedResult(requestKey);
      if (cached) {
        // settled like a network answer (callers still reset filters as for a new result)
        controllerRef.current = null;
        inFlightKeyRef.current = null;
        settledKeyRef.current = requestKey;
        setError(null);
        setData(cached.result);
        setProvenance(cached.provenance);
        setIsLoading(false);
        return false;
      }
      const controller = new AbortController();
      controllerRef.current = controller;
      inFlightKeyRef.current = requestKey;
      setIsLoading(true);
      setError(null);

      // the response validator loads in parallel with the request (usually already loaded)
      const decoderReady = loadPredictionDecoder();
      decoderReady.catch(() => {});
      try {
        // lean view: the response without the by-band and EWS duplicates this page never reads
        const response = await fetch(
          `/api/predict/${options.predictorExamId}?view=lean`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(
              buildJeePredictionRequest({
                rank,
                apiSeatType: options.apiSeatType,
                apiGender: options.apiGender,
                quota: options.quota,
                homeState: options.homeState,
                hasEwsCertificate: options.has_ews_certificate,
                usesQuotaHomeState: predictorUsesQuotaHomeState(
                  options.predictorExamId,
                ),
              }),
            ),
            signal: controller.signal,
          },
        );
        const body: unknown = await response.json();
        if (!isCurrent()) return false;
        const decoder = await decoderReady;
        if (!isCurrent()) return false;
        if (!response.ok) {
          settledKeyRef.current = requestKey;
          setError(readErrorMessage(decoder, body));
          return false;
        }
        const decoded = decoder.decodePredictionSuccess(
          options.predictorExamId,
          body,
        );
        if (!decoded) {
          settledKeyRef.current = requestKey;
          setError("Prediction failed");
          return false;
        }
        settledKeyRef.current = requestKey;
        rememberResult(requestKey, decoded.result, decoded.provenance);
        setData(decoded.result);
        setProvenance(decoded.provenance);
        return false;
      } catch (requestError) {
        if (
          requestError instanceof Error &&
          requestError.name === "AbortError"
        ) {
          return false;
        }
        if (isCurrent()) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : "Network error — please try again",
          );
        }
        return false;
      } finally {
        if (isCurrent() && controllerRef.current === controller) {
          setIsLoading(false);
          controllerRef.current = null;
          inFlightKeyRef.current = null;
        }
      }
    },
    [enabled, options],
  );

  return {
    data,
    provenance,
    isLoading,
    isUpdating: false,
    isFetchingNextPage: false,
    hasNextPage: false,
    error,
    nextPageError: null,
    resultKey: currentKey,
    trigger,
    loadMore: async () => {},
  };
}
