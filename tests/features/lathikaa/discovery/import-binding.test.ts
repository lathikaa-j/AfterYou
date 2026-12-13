import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { prepareSignedImport } from "@/lib/server/discovery/import-transaction";

vi.mock("server-only", () => ({}));
afterEach(() => vi.unstubAllEnvs());

const owner = "00000000-0000-4000-8000-000000000001";
const first = { sourceLabel: "example.test", observedAt: "2026-12-12T00:00:00.000Z", excerpt: "Browser visit to example.test. Account status unknown." };
const second = { sourceLabel: "other.test", observedAt: "2026-12-12T00:00:01.000Z", excerpt: "Browser visit to other.test. Account status unknown." };
const payload = z.object({ scope: z.literal("afteryou.evidence_import.v1"), owner: z.string(), operation: z.literal("complete"),
  bindingVersion: z.literal("afteryou.import.binding.v1"), jobId: z.string(), sourceType: z.string(),
  items: z.array(z.object({ sourceLabel: z.string(), observedAt: z.string(), excerpt: z.string() })) });

describe("signed import operation binding", () => {
  it("covers owner, version, source and canonical item content", () => {
    vi.stubEnv("AFTERYOU_JOB_WRITER_KEY", "a".repeat(64));
    const original = prepareSignedImport(owner, { sourceType: "BROWSER", items: [first, second] });
    const reordered = prepareSignedImport(owner, { sourceType: "BROWSER", items: [second, first, first] });
    const changed = prepareSignedImport(owner, { sourceType: "BROWSER", items: [{ ...first, excerpt: "Changed" }, second] });
    expect(original.proof).not.toBeNull();
    expect(payload.parse(JSON.parse(original.proof!.p_payload))).toMatchObject({ owner, operation: "complete", bindingVersion: "afteryou.import.binding.v1", sourceType: "BROWSER", jobId: original.prepared.jobId });
    expect(reordered.prepared.jobId).toBe(original.prepared.jobId);
    expect(payload.parse(JSON.parse(reordered.proof!.p_payload)).items).toEqual(payload.parse(JSON.parse(original.proof!.p_payload)).items);
    expect(changed.proof!.p_signature).not.toBe(original.proof!.p_signature);
  });
});
