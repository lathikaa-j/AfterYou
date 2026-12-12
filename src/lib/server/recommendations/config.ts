import "server-only";

export function isRecommendationGenerationEnabled() {
  return process.env.AFTERYOU_ENABLE_RECOMMENDATION_GENERATION === "true";
}

export function areRecommendationDecisionsEnabled() {
  return process.env.AFTERYOU_ENABLE_RECOMMENDATION_DECISIONS === "true";
}
