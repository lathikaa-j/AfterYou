"use client";
import { useEffect, useMemo, useState } from "react";
import { ReactFlow, Background, Controls, ReactFlowProvider, useReactFlow, type NodeMouseHandler } from "@xyflow/react";
import { contractRequest } from "@/lib/client/api";
import type { Evidence, Service } from "@/lib/contracts";
import { filterServices, toFootprintGraph, type FootprintNode } from "@/lib/discovery/footprint-graph";
import { PersonNode, ServiceNode } from "./nodes";
import { ServiceDetails } from "./service-details";

const nodeTypes = { person: PersonNode, service: ServiceNode };
const relationships = ["ALL", "ACCOUNT", "GUEST", "OAUTH", "SUBSCRIPTION", "UNKNOWN"] as const;

function GraphCanvas({ nodes, edges, onSelect }: { nodes: ReturnType<typeof toFootprintGraph>["nodes"]; edges: ReturnType<typeof toFootprintGraph>["edges"]; onSelect: (id: string) => void }) {
  const flow = useReactFlow();
  const click: NodeMouseHandler<FootprintNode> = (_event, node) => { if (node.type === "service") onSelect(node.id.slice("service:".length)); };
  return <div className="relative h-[360px] w-full overflow-hidden rounded border sm:h-[480px]" aria-label="Digital footprint graph">
    <div className="absolute right-2 top-2 z-10 flex gap-2"><button type="button" className="rounded border bg-white p-2" onClick={() => flow.fitView({ padding: 0.2 })}>Reset view</button></div>
    <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} onNodeClick={click} nodesConnectable={false} nodesDraggable={false} fitView fitViewOptions={{ padding: 0.2 }}>
      <Background /><Controls showInteractive={false} />
    </ReactFlow>
  </div>;
}

export function FootprintExplorer({ initialServices, initialEvidence, initialError, mock }: { initialServices: Service[]; initialEvidence: Evidence[]; initialError: string; mock: boolean }) {
  const [services, setServices] = useState(initialServices);
  const [evidence, setEvidence] = useState(initialEvidence);
  const [loading, setLoading] = useState(mock);
  const [error, setError] = useState(initialError);
  const [search, setSearch] = useState("");
  const [relationship, setRelationship] = useState<(typeof relationships)[number]>("ALL");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Service | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  useEffect(() => {
    if (!mock) return;
    let active = true;
    async function load() {
      try {
        const items: Service[] = [];
        let cursor: string | null = null;
        do {
          const page: { items: Service[]; page: { cursor: string | null } } = await contractRequest("services", { path: `/api/services?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}` });
          items.push(...page.items); cursor = page.page.cursor;
        } while (cursor && items.length < 1000);
        if (active) {
          setServices(items);
          const raw = sessionStorage.getItem("afteryou-demo-evidence") || "[]";
          const parsed: unknown = JSON.parse(raw);
          const { Evidence } = await import("@/lib/contracts");
          const checked = Evidence.array().safeParse(parsed);
          setEvidence(checked.success ? checked.data : []);
        }
      } catch { if (active) setError("Synthetic services could not be loaded."); }
      finally { if (active) setLoading(false); }
    }
    void load(); return () => { active = false; };
  }, [mock]);
  useEffect(() => {
    if (!selectedId) { setSelected(null); setDetailError(""); setDetailLoading(false); return; }
    let active = true;
    setDetailLoading(true); setDetailError(""); setSelected(null);
    void contractRequest("service", { path: `/api/services/${selectedId}` })
      .then(service => { if (active) setSelected(service); })
      .catch(() => { if (active) setDetailError("Service details could not be loaded."); })
      .finally(() => { if (active) setDetailLoading(false); });
    return () => { active = false; };
  }, [selectedId]);
  const visible = useMemo(() => filterServices(services, search, relationship), [services, search, relationship]);
  const graph = useMemo(() => toFootprintGraph(visible, selectedId), [visible, selectedId]);
  return <div className="space-y-4">
    {mock && <p>Synthetic demo data. Relationships and jobs are simulated.</p>}
    <div className="flex flex-wrap items-end gap-3"><label className="block">Search services<input className="mt-1 block rounded border p-2" value={search} onChange={event => setSearch(event.target.value)} /></label>
      <label className="block">Relationship<select className="mt-1 block rounded border p-2" value={relationship} onChange={event => setRelationship(event.target.value as (typeof relationships)[number])}>{relationships.map(value => <option key={value} value={value}>{value === "ALL" ? "All relationships" : value}</option>)}</select></label>
      <button type="button" className="rounded border p-2" onClick={() => { setSearch(""); setRelationship("ALL"); }}>Reset filters</button></div>
    <p role="status">{loading ? "Loading services..." : `${visible.length} of ${services.length} services visible.`}</p>
    {error && <p role="alert">{error}</p>}
    {!loading && !error && services.length === 0 && <p>No services have been discovered yet.</p>}
    {!loading && !error && services.length > 0 && visible.length === 0 && <p>No services match these filters.</p>}
    <section aria-label="Service list" className="rounded-[20px] border border-ay-border bg-white p-4 shadow-ay-card"><h2 className="text-lg font-semibold">Service list</h2><ul className="mt-3 grid gap-2 sm:grid-cols-2">{visible.map(service => <li key={service.id}><button type="button" className="w-full rounded-xl border border-ay-border bg-ay-surface px-4 py-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2" aria-pressed={selectedId === service.id} onClick={() => setSelectedId(service.id)}>{service.name} - {service.relationship} ({service.evidenceIds.length} evidence)</button></li>)}</ul></section>
    {!loading && !error && visible.length > 0 && <ReactFlowProvider><GraphCanvas nodes={graph.nodes} edges={graph.edges} onSelect={setSelectedId} /></ReactFlowProvider>}
    {selectedId && <ServiceDetails service={selected} evidence={evidence} loading={detailLoading} error={detailError} mock={mock} onClose={() => setSelectedId(null)} />}
  </div>;
}
