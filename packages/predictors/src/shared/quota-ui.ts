/**
 * quota UI→API mapping for JoSAA-style predictors, without the request schema: the site's
 * browser bundle imports these, and quota-input.ts's zod enum would pull the whole
 * validation library into the page's first load
 */

export type QuotaApiValue = "OS" | "HS" | "AI";

export function uiQuotaToApi(quota: string): QuotaApiValue {
  const mapped: Record<string, QuotaApiValue> = {
    os: "OS",
    hs: "HS",
    ai: "AI",
  };
  return mapped[quota.toLowerCase()] ?? "OS";
}

export function quotaRequiresHomeState(quota: string): boolean {
  const apiQuota = uiQuotaToApi(quota);
  return apiQuota === "OS" || apiQuota === "HS";
}

export function examUsesQuotaHomeState(exam: string): boolean {
  return exam === "jee-main" || exam === "csab";
}
