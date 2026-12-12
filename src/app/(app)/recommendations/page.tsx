import { RecommendationsPanel } from "@/components/recommendations/panel";
import { areRecommendationDecisionsEnabled, isRecommendationGenerationEnabled } from "@/lib/server/recommendations/config";
import { requireRecommendationsPageAccess } from "@/lib/server/recommendations/page-access";

export default async function RecommendationsPage() {
  await requireRecommendationsPageAccess();
  return <RecommendationsPanel generationEnabled={isRecommendationGenerationEnabled()}
    decisionsEnabled={areRecommendationDecisionsEnabled()} />;
}
