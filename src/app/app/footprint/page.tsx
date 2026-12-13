import { redirect } from "next/navigation";
import { isMockApiEnabled } from "@/lib/client/config";
import { getVerifiedUser } from "@/lib/server/auth";
import { listEvidenceForCurrentUser, listServicesForCurrentUser } from "@/lib/server/discovery/persistence";
import { FootprintExplorer } from "@/components/footprint/explorer";
import type { Evidence, Service } from "@/lib/contracts";

export default async function FootprintPage() {
  const mock = isMockApiEnabled();
  if (!mock && !await getVerifiedUser()) redirect("/login?next=%2Fapp%2Ffootprint");
  let services: Service[] = [];
  let evidence: Evidence[] = [];
  let error = "";
  if (!mock) {
    try {
      [services, evidence] = await Promise.all([listServicesForCurrentUser(), listEvidenceForCurrentUser()]);
      const linked = new Set(services.flatMap(service => service.evidenceIds));
      evidence = evidence.filter(item => linked.has(item.id));
    } catch { error = "Your footprint could not be loaded. Reload to try again."; }
  }
  return <main className="mx-auto max-w-6xl space-y-4 p-4 sm:p-6">
    <header className="ay-masthead"><p className="ay-eyebrow">Explore your connections</p><h1>Digital footprint</h1><p>Services appear from available evidence. Relationships and current data retention may be uncertain.</p></header>
    <FootprintExplorer initialServices={services} initialEvidence={evidence} initialError={error} mock={mock} />
  </main>;
}
