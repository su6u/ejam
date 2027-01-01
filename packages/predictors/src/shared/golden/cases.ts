/**
 * deterministic input matrix for the JoSAA/CSAB golden and differential tests
 * every axis the predictors branch on is covered; ranks and toggles rotate across
 * the seat-pool grid so the matrix stays a few hundred cases per exam
 */

export type GoldenExamId = "jee-main" | "jee-advanced" | "csab";

export type GoldenCase = {
  id: string;
  examId: GoldenExamId;
  input: Record<string, unknown>;
};

const SEAT_TYPES = [
  "OPEN",
  "OBC-NCL",
  "SC",
  "ST",
  "EWS",
  "OPEN (PwD)",
  "OBC-NCL (PwD)",
  "SC (PwD)",
  "ST (PwD)",
  "EWS (PwD)",
  // alias the engine normalises to EWS
  "Gen-EWS",
  // matches no index row
  "NOPE",
] as const;

const GENDERS = [
  "Gender-Neutral",
  "Female-only (including Supernumerary)",
  "NA",
] as const;

/** quota + home state pairs, incl. special-quota states and an HS state with few institutes */
const QUOTA_STATES = [
  ["OS", "Delhi"],
  ["OS", "Goa"],
  ["OS", "Andhra Pradesh"],
  ["HS", "Maharashtra"],
  ["HS", "Goa"],
  ["HS", "Jammu and Kashmir"],
  ["HS", "Andhra Pradesh"],
  ["HS", "Sikkim"],
  ["AI", ""],
  ["AI", "Karnataka"],
] as const;

const MAIN_RANKS = [
  1, 2, 500, 3000, 9000, 15000, 30000, 60000, 120000, 250000, 499999, 500000,
];
const ADVANCED_RANKS = [1, 2, 100, 750, 2500, 6000, 12000, 25000, 49999, 50000];

const EWS_TOGGLES = [undefined, false, true] as const;
const INCLUDE_ALL_TOGGLES = [true, undefined, false] as const;

const FILTERS: Array<Record<string, unknown> | undefined> = [
  { branch_name: "cse" },
  { branch_name: ["ece", "Mechanical"] },
  { branch_name: "  " },
  { branch_name: [] },
  { branch_name: "computer science and engineering" },
  { state: ["Karnataka"] },
  { state: ["Karnataka", "Delhi", "Goa"] },
  { state: [] },
  { institute_type: ["NIT"] },
  { institute_type: ["IIIT", "GFTI", "CFI"] },
  { institute_type: ["IIT"] },
  { band: ["safe"] },
  { band: ["iffy", "delulu"] },
  { band: ["doesnt-matter"] },
  { band: [] },
  {
    institute_type: ["NIT"],
    state: ["Tamil Nadu", "Karnataka"],
    branch_name: "cse",
    band: ["safe", "iffy"],
  },
  { branch_name: "civil", band: ["delulu", "doesnt-matter"] },
  {},
];

function withOptional(
  input: Record<string, unknown>,
  key: string,
  value: unknown,
): Record<string, unknown> {
  return value === undefined ? input : { ...input, [key]: value };
}

function caseId(examId: string, input: Record<string, unknown>): string {
  return `${examId}|${JSON.stringify(input)}`;
}

function quotaCases(examId: "jee-main" | "csab"): GoldenCase[] {
  const cases: GoldenCase[] = [];
  let cursor = 0;
  for (const seatType of SEAT_TYPES) {
    for (const gender of GENDERS) {
      for (const [quota, state] of QUOTA_STATES) {
        // two ranks per seat pool, rotated so every rank meets every pool family
        for (let k = 0; k < 2; k++) {
          const rank = MAIN_RANKS[(cursor * 5 + k * 7) % MAIN_RANKS.length];
          let input: Record<string, unknown> = {
            rank,
            seat_type: seatType,
            gender,
            quota,
            state,
          };
          input = withOptional(
            input,
            "has_ews_certificate",
            EWS_TOGGLES[(cursor + k) % EWS_TOGGLES.length],
          );
          input = withOptional(
            input,
            "include_all",
            INCLUDE_ALL_TOGGLES[(cursor + 2 * k) % INCLUDE_ALL_TOGGLES.length],
          );
          cases.push({ id: caseId(examId, input), examId, input });
          cursor += 1;
        }
      }
    }
  }
  // the UI request shape for every rank: OPEN/GN with the EWS comparison on and off
  for (const rank of MAIN_RANKS) {
    for (const [quota, state] of [
      ["OS", "Delhi"],
      ["HS", "Uttar Pradesh"],
      ["AI", ""],
    ] as const) {
      for (const ews of [false, true]) {
        const input = {
          rank,
          seat_type: "OPEN",
          gender: "Gender-Neutral",
          has_ews_certificate: ews,
          include_all: true,
          quota,
          state,
        };
        cases.push({ id: caseId(examId, input), examId, input });
      }
    }
  }
  for (const [index, filters] of FILTERS.entries()) {
    const [quota, state] = QUOTA_STATES[index % QUOTA_STATES.length];
    for (const includeAll of [true, false]) {
      const input = {
        rank: MAIN_RANKS[(index * 3) % MAIN_RANKS.length],
        seat_type: index % 2 === 0 ? "OPEN" : "OBC-NCL",
        gender: "Gender-Neutral",
        quota,
        state,
        filters,
        has_ews_certificate: index % 3 === 0,
        include_all: includeAll,
      };
      cases.push({ id: caseId(examId, input), examId, input });
    }
  }
  // quota omitted entirely falls back to the schema default (OS)
  for (const rank of [4000, 80000]) {
    const input = {
      rank,
      seat_type: "OPEN",
      gender: "Gender-Neutral",
      state: "Delhi",
    };
    cases.push({ id: caseId(examId, input), examId, input });
  }
  return cases;
}

function advancedCases(): GoldenCase[] {
  const examId = "jee-advanced" as const;
  const cases: GoldenCase[] = [];
  let cursor = 0;
  for (const seatType of SEAT_TYPES) {
    for (const gender of GENDERS) {
      for (let k = 0; k < 4; k++) {
        const rank =
          ADVANCED_RANKS[(cursor * 3 + k * 5) % ADVANCED_RANKS.length];
        let input: Record<string, unknown> = {
          rank,
          seat_type: seatType,
          gender,
        };
        input = withOptional(
          input,
          "has_ews_certificate",
          EWS_TOGGLES[(cursor + k) % EWS_TOGGLES.length],
        );
        input = withOptional(
          input,
          "include_all",
          INCLUDE_ALL_TOGGLES[(cursor + 2 * k) % INCLUDE_ALL_TOGGLES.length],
        );
        cases.push({ id: caseId(examId, input), examId, input });
        cursor += 1;
      }
    }
  }
  for (const rank of ADVANCED_RANKS) {
    for (const ews of [false, true]) {
      const input = {
        rank,
        seat_type: "OPEN",
        gender: "Gender-Neutral",
        has_ews_certificate: ews,
        include_all: true,
      };
      cases.push({ id: caseId(examId, input), examId, input });
    }
  }
  for (const [index, filters] of FILTERS.entries()) {
    const input = {
      rank: ADVANCED_RANKS[(index * 3) % ADVANCED_RANKS.length],
      seat_type: index % 2 === 0 ? "OPEN" : "SC",
      gender:
        index % 4 === 0
          ? "Female-only (including Supernumerary)"
          : "Gender-Neutral",
      filters,
      has_ews_certificate: index % 3 === 1,
      include_all: index % 2 === 0,
    };
    cases.push({ id: caseId(examId, input), examId, input });
  }
  // quota and state are not part of the JEE Advanced schema and must be ignored
  const ignored = {
    rank: 3000,
    seat_type: "OPEN",
    gender: "Gender-Neutral",
    quota: "HS",
    state: "Delhi",
    include_all: true,
  };
  cases.push({ id: caseId(examId, ignored), examId, input: ignored });
  return cases;
}

/** full matrix, stable order — the golden fixture is keyed by case id */
export function goldenCases(): GoldenCase[] {
  return [...quotaCases("jee-main"), ...advancedCases(), ...quotaCases("csab")];
}
