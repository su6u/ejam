import type {
  MhtCetHomeUniversityId,
  MhtCetMinorityCommunityId,
  MhtCetPredictionInput,
  MhtCetPwdCategoryId,
} from "@ejam/data/mht-cet/browser";

export function buildMhtCetPredictionRequest(options: {
  rank: string;
  candidatureTypeId: MhtCetPredictionInput["candidature_type_id"];
  categoryId: MhtCetPredictionInput["category_id"];
  ladiesSeatEligible: boolean;
  homeUniversityId: MhtCetHomeUniversityId | "";
  ewsCertificate: boolean;
  tfwsEligible: boolean;
  pwdCategoryId: MhtCetPwdCategoryId | "";
  orphanCertificate: boolean;
  minorityCommunityId: MhtCetMinorityCommunityId | "";
  includeAll: boolean;
}): MhtCetPredictionInput {
  return {
    rank: Number.parseInt(options.rank, 10),
    candidature_type_id: options.candidatureTypeId,
    category_id: options.categoryId,
    ladies_seat_eligible: options.ladiesSeatEligible,
    ...(options.homeUniversityId
      ? { home_university_id: options.homeUniversityId }
      : {}),
    eligibilities: {
      ews_certificate: options.ewsCertificate,
      tfws_eligible: options.tfwsEligible,
      ...(options.pwdCategoryId
        ? { pwd_category_id: options.pwdCategoryId }
        : {}),
      orphan_certificate: options.orphanCertificate,
      ...(options.minorityCommunityId
        ? { minority_community_id: options.minorityCommunityId }
        : {}),
    },
    include_all: options.includeAll,
  };
}
