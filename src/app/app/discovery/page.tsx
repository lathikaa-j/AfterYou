import { redirect } from "next/navigation";
import { isMockApiEnabled } from "@/lib/client/config";
import { getVerifiedUser } from "@/lib/server/auth";
import { listEvidenceForCurrentUser } from "@/lib/server/discovery/persistence";
import { DiscoveryPanel } from "@/components/discovery/discovery-panel";

export default async function DiscoveryPage() {
  const mock = isMockApiEnabled();
  if (!mock && !await getVerifiedUser()) redirect("/login");
  let evidenceIds: string[] = [];
  if (!mock) {
    try { evidenceIds = (await listEvidenceForCurrentUser()).map(item => item.id); }
    catch { /* Shared migration may not yet be applied; panel reports unavailable status. */ }
  }
  return <main className="mx-auto max-w-2xl p-6"><h1 className="text-2xl font-semibold">Discovery</h1><p>Analyze evidence to identify possible service relationships. Results do not verify current account status or retention.</p><DiscoveryPanel evidenceIds={evidenceIds} mock={mock} /></main>;
}
