import { describe, expect, it } from "vitest";
import type { Service } from "@/lib/contracts";
import { filterServices, toFootprintGraph } from "@/lib/discovery/footprint-graph";
const service = (id: string, name: string, relationship: Service["relationship"]): Service => ({
  id, name, relationship, evidenceIds: [], lastObservedAt: null, isEssential: false, summary: "",
});
const a = service("00000000-0000-4000-8000-000000000101", "Example", "ACCOUNT");
const b = service("00000000-0000-4000-8000-000000000102", "Other", "UNKNOWN");

describe("footprint graph transformation", () => {
  it("always has a central user and stable unique service IDs and relationship edges", () => {
    expect(toFootprintGraph([])).toMatchObject({ nodes: [{ id: "person" }], edges: [] });
    const graph = toFootprintGraph([a, b, a]);
    expect(graph.nodes.map(node => node.id)).toEqual(["person", `service:${a.id}`, `service:${b.id}`]);
    expect(graph.edges.map(edge => [edge.id, edge.source, edge.target, edge.label])).toEqual([
      [`relationship:${a.id}`, "person", `service:${a.id}`, "ACCOUNT"],
      [`relationship:${b.id}`, "person", `service:${b.id}`, "UNKNOWN"],
    ]);
    expect(toFootprintGraph([a, b, a])).toEqual(graph);
  });
  it("filters names and exact relationship types without orphaned edges", () => {
    expect(filterServices([a, b], " ex ", "ACCOUNT")).toEqual([a]);
    expect(filterServices([a, b], "ex", "UNKNOWN")).toEqual([]);
    expect(filterServices([a, b], "", "ALL")).toEqual([a, b]);
    const graph = toFootprintGraph(filterServices([a, b], "Other", "UNKNOWN"));
    expect(graph.nodes).toHaveLength(2);
    expect(graph.edges).toHaveLength(1);
    expect(graph.edges[0].target).toBe(`service:${b.id}`);
  });
});
