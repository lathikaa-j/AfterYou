"use client";
import type { Evidence, Service } from "@/lib/contracts";
import { PolicySection } from "./policy-section";

export function evidenceProvenance(source: Evidence["sourceType"]): "OBSERVED" | "DECLARED" | "UNKNOWN" {
  if (source === "EMAIL" || source === "BROWSER" || source === "OAUTH") return "OBSERVED";
  if (source === "MANUAL" || source === "COMPANY_RESPONSE") return "DECLARED";
  return "UNKNOWN";
}
export function ServiceDetails({ service, evidence, loading, error, mock, onClose }: {
  service: Service | null; evidence: Evidence[]; loading: boolean; error: string; mock: boolean; onClose: () => void;
}) {
  const support = service ? evidence.filter(item => service.evidenceIds.includes(item.id)) : [];
  return <aside aria-label="Service details" className="rounded border p-4" aria-live="polite">
    <div className="flex items-start justify-between gap-3"><h2 className="text-lg font-semibold">Service details</h2><button type="button" className="rounded border px-2 py-1" onClick={onClose}>Close details</button></div>
    {loading && <p role="status">Loading service details...</p>}
    {error && <p role="alert">{error}</p>}
    {service && !loading && !error && <div className="space-y-3">
      <p className="font-semibold">{service.name} {mock && <span>(synthetic)</span>}</p>
      <p>Relationship: {service.relationship}. This classification does not verify a current account or data retention.</p>
      <p>Supporting evidence references: {service.evidenceIds.length}. {service.isEssential ? "Marked essential." : ""}</p>
      {service.lastObservedAt && <p>Last observed: {new Date(service.lastObservedAt).toLocaleString()}</p>}
      {service.summary && <p>{service.summary}</p>}
      {support.length === 0 ? <p>No supporting evidence details are available in this view.</p> : <ul className="space-y-2">{support.map(item => <li className="rounded border p-2" key={item.id}>
        <p>{item.sourceType} - {evidenceProvenance(item.sourceType)} {item.synthetic && "(synthetic)"}</p>
        <p>{item.sourceLabel}</p><p>Observed: {new Date(item.observedAt).toLocaleString()}</p><p>{item.excerpt}</p>
      </li>)}</ul>}
      <p>Historical registration or browsing evidence does not prove an active account. A receipt does not prove an active subscription.</p>
      <PolicySection key={service.id} serviceId={service.id} mock={mock} />
    </div>}
  </aside>;
}
