import type { ProgramPrediction } from "@ejam/data/college-predictor";
import { uiQuotaToApi } from "@ejam/predictors/shared/quota-ui";
import type { PredictorDisplayProgram } from "./types";

function jeeSeatPoolLabel(program: ProgramPrediction): string {
  const gender = program.gender.startsWith("Gender")
    ? "GN"
    : program.gender.startsWith("Female")
      ? "F"
      : program.gender;
  return [program.seat_type, program.quota.toUpperCase(), gender]
    .filter(Boolean)
    .join(" · ");
}

export type JeeRequestOptions = {
  rank: string;
  apiSeatType: string;
  apiGender: string;
  quota: string;
  homeState: string;
  hasEwsCertificate: boolean;
  usesQuotaHomeState: boolean;
};

export function buildJeePredictionRequest(
  options: JeeRequestOptions,
): Record<string, unknown> {
  const body: Record<string, unknown> = {
    rank: Number.parseInt(options.rank, 10),
    seat_type: options.apiSeatType,
    gender: options.apiGender,
    has_ews_certificate: options.hasEwsCertificate,
    include_all: true,
  };
  if (options.usesQuotaHomeState) {
    body.quota = uiQuotaToApi(options.quota);
    body.state = options.homeState;
  }
  return body;
}

/**
 * row identity: degree and duration are part of it because one program id can run as
 * several degrees (B.Tech and a 5-year dual degree) with different cutoffs
 */
export function jeeProgramKey(
  program: Pick<
    ProgramPrediction,
    | "institute_id"
    | "program_id"
    | "degree"
    | "duration_years"
    | "seat_type"
    | "quota"
    | "gender"
  >,
): string {
  return [
    program.institute_id,
    program.program_id,
    program.degree,
    program.duration_years,
    program.seat_type,
    program.quota,
    program.gender,
  ].join("::");
}

export function jeeDisplayProgram(
  program: ProgramPrediction,
): PredictorDisplayProgram {
  return {
    key: jeeProgramKey(program),
    exam: "jee",
    instituteId: program.institute_id,
    instituteName: program.institute_id,
    instituteType: program.instype,
    programId: program.program_id,
    programName: program.program_name ?? program.program_id,
    band: program.band,
    overallProbability: program.cumulative_probability,
    predictedClosingRank: program.predicted_closing_rank,
    roundProbabilities: program.round_probs,
    roundCount: 6,
    seatPoolLabel: jeeSeatPoolLabel(program),
    dataQuality: program.data_quality,
    yearsOfData: program.years_of_data,
    latestYear: program.last_data_year,
    degree: program.degree,
    durationYears: program.duration_years,
    weightedMean: program.weighted_mean,
    sigmaEffective: program.sigma_effective,
    homeState: program.state,
    gender: program.gender,
    fillRound: program.fill_round,
    jeeProgram: program,
  };
}
