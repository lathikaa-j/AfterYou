import { describe, expect, it } from "vitest";
import { deduplicateItems, normalizeImportItem, normalizeTimestamp, safeHostname } from "@/lib/discovery/import-normalize";

describe("evidence normalization", () => {
  it("normalizes timestamps and whitespace", () => {
    expect(normalizeImportItem({ sourceLabel: " Example  service ", observedAt: "2026-12-12T05:30:00+05:30", excerpt: "  historical   visit " })).toEqual({ sourceLabel: "Example service", observedAt: "2026-12-12T00:00:00.000Z", excerpt: "historical visit" });
  });
  it("rejects invalid dates and URLs", () => {
    expect(() => normalizeTimestamp("nonsense")).toThrow();
    expect(() => safeHostname("javascript:alert(1)")).toThrow();
  });
  it("keeps only hostnames, excluding credentials and query data", () => {
    expect(safeHostname("https://user:secret@Example.COM/private?token=secret#part")).toBe("example.com");
  });
  it("deduplicates identical evidence, preserving distinct observations", () => {
    const first = { sourceLabel: "Example", observedAt: "2026-12-12T00:00:00Z", excerpt: "Visit" };
    const second = { ...first, observedAt: "2026-12-13T00:00:00Z" };
    expect(deduplicateItems("BROWSER", [first, first, second])).toMatchObject({ duplicates: 1, accepted: [expect.any(Object), expect.any(Object)] });
  });
});
