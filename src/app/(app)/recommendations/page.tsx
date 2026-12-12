import { RecommendationsPanel } from "@/components/recommendations/panel";
import { requireRecommendationsPageAccess } from "@/lib/server/recommendations/page-access";

export default async function RecommendationsPage() {
  await requireRecommendationsPageAccess();
  return <RecommendationsPanel />;
}
