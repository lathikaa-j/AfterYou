import { redirect } from "next/navigation";
import { isMockApiEnabled } from "@/lib/client/config";
import { getVerifiedUser } from "@/lib/server/auth";
import { listEvidenceForCurrentUser } from "@/lib/server/discovery/persistence";
import { createSupabaseServerClient } from "@/lib/server/supabase/server";
import { createSupabasePreferencesRepository } from "@/lib/server/preferences/repository";
import { createPreferencesService } from "@/lib/server/preferences/service";
import { DiscoveryPanel } from "@/components/discovery/discovery-panel";

export default async function DiscoveryPage() {
  const mock = isMockApiEnabled();
  const user = mock ? null : await getVerifiedUser();
  if (!mock && !user) redirect("/login");
  let evidence: { id: string; sourceLabel: string; observedAt: string }[] = [];
  let aiConsent = false;
  if (user) {
    try {
      evidence = (await listEvidenceForCurrentUser()).map(item => ({ id: item.id, sourceLabel: item.sourceLabel, observedAt: item.observedAt }));
      const client = await createSupabaseServerClient();
      aiConsent = (await createPreferencesService(createSupabasePreferencesRepository(client), async () => user.id).load()).allowExternalAi;
    } catch { /* Unavailable database remains a safe disabled state. */ }
  }
  return <main className="mx-auto max-w-2xl p-6"><h1 className="text-2xl font-semibold">Discovery</h1><p>Analyze evidence to identify possible service relationships. Results do not verify current account status or retention.</p><DiscoveryPanel evidence={evidence} mock={mock} aiConsent={aiConsent} /></main>;
}
