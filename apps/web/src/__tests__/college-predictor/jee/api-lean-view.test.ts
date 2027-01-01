import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { POST } from "@/app/api/predict/[exam_id]/route";
import { decodePredictionSuccess } from "@/lib/predictor-adapters/decode";

async function predict(view: string, body: Record<string, unknown>) {
  const request = new NextRequest(
    `http://localhost/api/predict/jee-main${view}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
  );
  const response = await POST(request, {
    params: Promise.resolve({ exam_id: "jee-main" }),
  });
  expect(response.status).toBe(200);
  return { json: await response.json(), etag: response.headers.get("etag") };
}

const BODY = {
  rank: 25_000,
  seat_type: "OBC-NCL",
  gender: "Gender-Neutral",
  quota: "OS",
  state: "Delhi",
  include_all: true,
  has_ews_certificate: true,
};

describe("JEE predict API ?view=lean", () => {
  it("drops only the by-band and EWS duplicates; the default response keeps them", async () => {
    const full = await predict("", BODY);
    const lean = await predict("?view=lean", BODY);

    expect(full.json.result.grouped_by_band).toBeDefined();
    expect(full.json.result.ews_comparison).toBeDefined();
    expect(lean.json.result.grouped_by_band).toBeUndefined();
    expect(lean.json.result.ews_comparison).toBeUndefined();

    const {
      grouped_by_band: _g,
      ews_comparison: _e,
      ...fullRest
    } = full.json.result;
    expect(lean.json.result).toEqual(fullRest);
    expect(Object.keys(lean.json.result)).toEqual(Object.keys(fullRest));
    expect(lean.etag).not.toBe(full.etag);

    // provenance: the loaded index only; the full view keeps the linked build inputs
    expect(lean.json.provenance.manifest_version).toBe(
      full.json.provenance.manifest_version,
    );
    expect(lean.json.provenance.index_lineage).toBeUndefined();
    expect(lean.json.provenance.datasets_used).toEqual(
      full.json.provenance.datasets_used.filter(
        (d: { role: string }) => d.role === "loaded",
      ),
    );
    expect(full.json.provenance.datasets_used.length).toBeGreaterThan(
      lean.json.provenance.datasets_used.length,
    );
    expect(JSON.stringify(lean.json).length).toBeLessThan(
      JSON.stringify(full.json).length / 2,
    );
  });

  it("POST ?warm=1 loads the predictor and answers 204 without a body", async () => {
    for (const examId of ["jee-main", "jee-advanced", "csab"]) {
      const request = new NextRequest(
        `http://localhost/api/predict/${examId}?warm=1`,
        { method: "POST" },
      );
      const response = await POST(request, {
        params: Promise.resolve({ exam_id: examId }),
      });
      expect(response.status).toBe(204);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(await response.text()).toBe("");
    }
  });

  it("decodes to the same display rows as the full response", async () => {
    const full = await predict("", BODY);
    const lean = await predict("?view=lean", BODY);
    const a = decodePredictionSuccess("jee-main", full.json);
    const b = decodePredictionSuccess("jee-main", lean.json);
    expect(a).not.toBeNull();
    expect(b).not.toBeNull();
    expect(b?.result.programs).toEqual(a?.result.programs);
    expect(b?.result.metadata).toEqual(a?.result.metadata);
    expect(b?.result.jeeResult?.metadata).toEqual(
      a?.result.jeeResult?.metadata,
    );
  });
});
