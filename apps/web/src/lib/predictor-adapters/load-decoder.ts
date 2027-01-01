/**
 * the response decoder carries zod, which the page does not need to draw itself, so it loads
 * on demand: when the query hooks mount (idle) and at the latest alongside the first request
 */

type Decoder = typeof import("./decode");

let decoder: Promise<Decoder> | null = null;

export function loadPredictionDecoder(): Promise<Decoder> {
  decoder ??= import("./decode").catch((error: unknown) => {
    decoder = null;
    throw error;
  });
  return decoder;
}

/** start loading the decoder once the browser is idle */
export function preloadPredictionDecoderWhenIdle(): () => void {
  if (typeof window === "undefined") return () => {};
  const run = () => {
    void loadPredictionDecoder().catch(() => {});
  };
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(run, { timeout: 1500 });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(run, 200);
  return () => window.clearTimeout(id);
}
