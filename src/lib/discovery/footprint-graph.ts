import type { Edge, Node } from "@xyflow/react";
import type { Service } from "@/lib/contracts";

export type GraphNodeData = { label: string; relationship?: Service["relationship"]; evidenceIds?: string[]; selected?: boolean };
export type FootprintNode = Node<GraphNodeData, "person" | "service">;
export type FootprintEdge = Edge<{ relationship: Service["relationship"]; evidenceIds: string[] }>;
export const PERSON_NODE_ID = "person";

export function uniqueServices(services: Service[]): Service[] {
  const ids = new Set<string>();
  return services.filter(service => {
    const key = service.id.toLowerCase();
    if (ids.has(key)) return false;
    ids.add(key); return true;
  });
}

export function filterServices(services: Service[], search: string, relationship: Service["relationship"] | "ALL"): Service[] {
  const term = search.trim().toLocaleLowerCase();
  return uniqueServices(services).filter(service =>
    (relationship === "ALL" || service.relationship === relationship) && service.name.toLocaleLowerCase().includes(term));
}

export function toFootprintGraph(services: Service[], selectedId: string | null = null): { nodes: FootprintNode[]; edges: FootprintEdge[] } {
  const unique = uniqueServices(services);
  const nodes: FootprintNode[] = [{ id: PERSON_NODE_ID, type: "person", position: { x: 0, y: 0 },
    data: { label: "You" }, draggable: false, selectable: false }];
  const edges: FootprintEdge[] = [];
  unique.forEach((service, index) => {
    const angle = 2 * Math.PI * index / Math.max(unique.length, 1) - Math.PI / 2;
    const radius = Math.max(240, Math.ceil(unique.length / 8) * 125);
    nodes.push({ id: `service:${service.id}`, type: "service", position: {
      x: Math.round(Math.cos(angle) * radius), y: Math.round(Math.sin(angle) * radius),
    }, data: { label: service.name, relationship: service.relationship,
      evidenceIds: service.evidenceIds, selected: service.id === selectedId } });
    edges.push({ id: `relationship:${service.id}`, source: PERSON_NODE_ID, target: `service:${service.id}`,
      label: service.relationship, data: { relationship: service.relationship, evidenceIds: service.evidenceIds } });
  });
  return { nodes, edges };
}
