import { describe, expect, it } from "vitest";
import { MockAiProvider, AiProviderError, type AiProvider } from "@/lib/ai/provider";
import { runDiscoveryAgent } from "@/lib/agents/discovery";
import { prepareEvidence } from "@/lib/agents/discovery/prepare";
import { buildDiscoveryPrompt } from "@/lib/agents/discovery/prompt";

const first = { id: "11111111-1111-4111-8111-111111111111", sourceType: "EMAIL", sourceLabel: "example.test registration email", observedAt: "2026-12-12T00:00:00Z", capturedAt: "2026-12-12T00:01:00Z", excerpt: "Secret 123456", synthetic: true };
const visit = { ...first, id: "22222222-2222-4222-8222-222222222222", sourceType: "BROWSER", sourceLabel: "example.test", excerpt: "Browser visit" };
const output = (relationship: string, aliases = ["e1"]) => ({ candidates: [{ host: "example.test", relationship, evidenceAliases: aliases, explanation: "Historical evidence only", confidence: "MEDIUM" }] });

describe("Discovery Agent", () => {
  it("prepares bounded aliases and excludes sensitive excerpts from prompts", () => {
    const prepared = prepareEvidence([first, first]);
    expect(prepared).toHaveLength(1);
    expect(prepareEvidence([first, { ...first, id: visit.id }])[0].ids).toEqual([first.id, visit.id]);
    expect(buildDiscoveryPrompt(prepared)).not.toContain("Secret 123456");
    expect(() => prepareEvidence(Array.from({ length: 101 }, (_, i) => ({ ...first, id: String(i) })))).toThrow();
  });
  it("supports historical registration with limitations", async () => {
    const findings = await runDiscoveryAgent([first], new MockAiProvider(output("ACCOUNT")));
    expect(findings[0]).toMatchObject({ host: "example.test", relationship: "ACCOUNT", evidenceIds: [first.id], provenance: "INFERRED" });
    expect(findings[0].limitations).toContain("unverified");
  });
  it("downgrades a browser visit claiming an account", async () => {
    expect((await runDiscoveryAgent([visit], new MockAiProvider(output("ACCOUNT"))))[0].relationship).toBe("UNKNOWN");
  });
  it("rejects fabricated evidence aliases and unsupported hosts", async () => {
    await expect(runDiscoveryAgent([first], new MockAiProvider(output("ACCOUNT", ["e99"])))).rejects.toThrow("Ungrounded");
    await expect(runDiscoveryAgent([first], new MockAiProvider({ candidates: [{ ...output("ACCOUNT").candidates[0], host: "other.test" }] }))).rejects.toThrow("Ungrounded");
  });
  it("rejects unsupported enum values and propagates provider failures", async () => {
    await expect(runDiscoveryAgent([first], new MockAiProvider(output("ACTIVE_ACCOUNT")))).rejects.toBeInstanceOf(AiProviderError);
    const provider: AiProvider = { generate: async () => { throw new AiProviderError("RATE_LIMIT", "Rate limited", true); } };
    await expect(runDiscoveryAgent([first], provider)).rejects.toMatchObject({ code: "RATE_LIMIT" });
  });
  it("returns no findings for empty evidence without invoking a provider", async () => {
    expect(await runDiscoveryAgent([], { generate: async () => { throw new Error("should not be called"); } })).toEqual([]);
  });
});
