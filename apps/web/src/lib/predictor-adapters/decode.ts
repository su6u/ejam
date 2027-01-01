/**
 * runtime validation of prediction responses; loaded lazily so zod stays out of the page's
 * first load, which is why no other predictor-adapters module may import it statically
 */

import {
  PredictionErrorResponse,
  type PredictionProvenance,
  PredictionSuccessResponse,
} from "@ejam/data";
import { decodeMhtCetPredictionResult } from "@ejam/data/mht-cet/browser";
import { z } from "zod";
import { jeeDisplayProgram } from "./jee";
import type {
  JeeResultView,
  PredictorDisplayResult,
  PredictorExamId,
} from "./types";

const JeeProgramResult = z.looseObject({
  institute_id: z.string(),
  program_id: z.string(),
  program_name: z.string().optional(),
  seat_type: z.string(),
  quota: z.string(),
  gender: z.string(),
  state: z.string().optional(),
  instype: z.string(),
  degree: z.string(),
  duration_years: z.number(),
  weighted_mean: z.number(),
  predicted_closing_rank: z.number(),
  sigma_effective: z.number(),
  cumulative_probability: z.number().min(0).max(1),
  band: z.enum(["safe", "iffy", "delulu", "doesnt-matter"]),
  data_quality: z.enum(["sufficient", "inferred", "pooled"]),
  years_of_data: z.number().int(),
  last_data_year: z.number().int(),
  fill_round: z.number().int(),
  round_probs: z.array(z.number().min(0).max(1)),
});

const JeePredictionResult = z.looseObject({
  programs: z.array(JeeProgramResult),
  metadata: z.looseObject({
    total_matching: z.number().int(),
    total_above_threshold: z.number().int(),
    threshold_used: z.number(),
    hidden_count: z.number().int(),
    total_matching_programs: z.number().int(),
    displayed_programs: z.number().int(),
    hidden_programs: z.number().int(),
    active_filters: z.looseObject({
      institute_type: z.array(z.string()).optional(),
      state: z.array(z.string()).optional(),
      branch_name: z.union([z.string(), z.array(z.string())]).optional(),
      band: z
        .array(z.enum(["safe", "iffy", "delulu", "doesnt-matter"]))
        .optional(),
    }),
  }),
  // absent in the lean view the site requests; validated when present
  grouped_by_band: z
    .object({
      safe: z.array(JeeProgramResult),
      iffy: z.array(JeeProgramResult),
      delulu: z.array(JeeProgramResult),
      "doesnt-matter": z.array(JeeProgramResult),
    })
    .optional(),
});

export function decodeJeeResult(
  result: unknown,
): PredictorDisplayResult | null {
  const parsed = JeePredictionResult.safeParse(result);
  if (!parsed.success) return null;
  const jeeResult: JeeResultView = parsed.data;
  return {
    exam: "jee",
    resultMode: "client",
    programs: jeeResult.programs.map(jeeDisplayProgram),
    metadata: {
      totalMatching: jeeResult.metadata.total_matching,
      displayedPrograms: jeeResult.metadata.displayed_programs,
      hiddenPrograms: jeeResult.metadata.hidden_programs,
      warnings: [],
    },
    jeeResult,
  };
}

export function decodeMhtResult(
  result: unknown,
): PredictorDisplayResult | null {
  const parsed = decodeMhtCetPredictionResult(result);
  if (!parsed) return null;
  return {
    exam: "mht-cet",
    resultMode:
      parsed.metadata.pagination.limit === null ? "client" : "server-paged",
    programs: parsed.programs.map((program) => ({
      key: `${program.institute_code}::${program.choice_code}`,
      exam: "mht-cet",
      instituteId: program.institute_id,
      instituteCode: program.institute_code,
      instituteName: program.institute_name,
      instituteType: program.institute_type,
      programId: program.program_id,
      programName: program.program_name,
      choiceCode: program.choice_code,
      band: program.band,
      overallProbability: program.overall_probability,
      predictedClosingRank: program.predicted_closing_rank,
      roundProbabilities: [
        program.round_probabilities["1"],
        program.round_probabilities["2"],
        program.round_probabilities["3"],
        program.round_probabilities["4"],
      ],
      roundCount: 4,
      seatPoolLabel: program.best_eligible_seat_pool.source_code,
      dataQuality: program.data_quality,
      yearsOfData: program.data_quality === "inferred" ? 2 : 1,
      latestYear: parsed.metadata.source_years.at(-1) ?? 2025,
      latestHistoricalPercentile: program.latest_historical_percentile,
      bestRound: program.best_round,
      roundDetails: [
        program.round_matches["1"],
        program.round_matches["2"],
        program.round_matches["3"],
        program.round_matches["4"],
      ].map((match) =>
        match
          ? {
              probability: match.probability,
              predictedClosingRank: match.predicted_closing_rank,
              latestHistoricalPercentile: match.latest_historical_percentile,
              seatPoolId: match.seat_pool_id,
              sourceCode: match.source_code,
              sourceSeatScopeId: match.source_seat_scope_id,
              effectiveAllocationScopeId: match.effective_allocation_scope_id,
              allocationScopeId: match.allocation_scope_id,
              stageSourceLabel: match.stage.source_label,
              stageSourceYear: match.stage.source_year,
              stageSemanticsId: match.stage.semantics_id,
              activeRuleYear: match.stage.active_rule.rules_year,
              activeRuleId: match.stage.active_rule.stage_id,
              activeRuleLabel: match.stage.active_rule.stage_label,
              conversionApplied: match.stage.conversion_applied,
              conversionDescription: match.stage.description,
              effectiveEligibilityDescription:
                match.effective_eligibility_description,
              dataQuality: match.data_quality,
            }
          : null,
      ),
      roundAvailability: [
        program.round_availability["1"],
        program.round_availability["2"],
        program.round_availability["3"],
        program.round_availability["4"],
      ],
      seatPoolsConsidered: program.seat_pools_considered,
    })),
    metadata: {
      totalMatching: parsed.metadata.total_matching_offerings,
      displayedPrograms: parsed.metadata.displayed_offerings,
      hiddenPrograms: parsed.metadata.hidden_offerings,
      warnings: parsed.metadata.warnings,
      pagination: {
        returned: parsed.metadata.pagination.returned,
        limit: parsed.metadata.pagination.limit,
        nextCursor: parsed.metadata.pagination.next_cursor,
        hasMore: parsed.metadata.pagination.has_more,
      },
      facets: {
        instituteTypes: parsed.metadata.facets.institute_types,
        bands: parsed.metadata.facets.bands,
      },
    },
  };
}

export function decodePredictionSuccess(
  examId: PredictorExamId,
  body: unknown,
): {
  result: PredictorDisplayResult;
  provenance: PredictionProvenance;
} | null {
  const envelope = PredictionSuccessResponse.safeParse(body);
  if (!envelope.success || envelope.data.exam_id !== examId) return null;
  const result =
    examId === "mht-cet"
      ? decodeMhtResult(envelope.data.result)
      : decodeJeeResult(envelope.data.result);
  return result ? { result, provenance: envelope.data.provenance } : null;
}

/** message and field errors of an API error body; null when it is not one */
export function decodePredictionError(
  body: unknown,
): { message: string; fieldErrors: Record<string, string> } | null {
  const parsed = PredictionErrorResponse.safeParse(body);
  return parsed.success
    ? {
        message: parsed.data.error.message,
        fieldErrors: parsed.data.error.field_errors ?? {},
      }
    : null;
}
