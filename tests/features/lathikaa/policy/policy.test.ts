import { describe, expect, it, vi } from "vitest";
import { extractPolicy } from "@/lib/server/policy/extract";
import { isPublicIpv4, validatePolicyUrl } from "@/lib/server/policy/fetch";
import { runPolicyAgent } from "@/lib/agents/policy";
import type { AiProvider } from "@/lib/ai/provider";
vi.mock("server-only", () => ({}));

describe("policy retrieval boundaries", () => {
  it.each(["http://127.0.0.1/", "http://169.254.169.254/latest", "http://10.0.0.1/", "http://[::1]/", "http://[::ffff:127.0.0.1]/", "file:///etc/passwd", "https://user:pass@example.com/privacy", "https://localhost/privacy"])("rejects unsafe URL %s", input => {
    expect(() => validatePolicyUrl(input)).toThrow();
  });
  it("accepts a public HTTPS URL and removes fragments", () => expect(validatePolicyUrl("https://example.com/privacy#x").toString()).toBe("https://example.com/privacy"));
  it.each(["0.0.0.0", "10.1.2.3", "127.0.0.1", "169.254.169.254", "172.20.1.1", "192.168.0.1", "192.0.0.9", "198.18.0.1", "203.0.113.4", "224.0.0.1", "::1", "::ffff:127.0.0.1"])("rejects reserved IP %s", address => expect(isPublicIpv4(address)).toBe(false));
});

describe("grounded policy passages", () => {
  const document = { url: "https://example.com/privacy", retrievedAt: "2026-12-12T00:00:00.000Z", html: "<html><head><title>Fictional policy</title><script>alert('x')</script></head><body><nav>Ignore</nav><main><h2>Retention</h2><p>We retain account records for 30 days.</p><p>Last updated: 2026-12-01.</p></main></body></html>" };
  it("extracts readable text and stable passage IDs", () => {
    const result = extractPolicy(document);
    expect(result.passages[0].text).toBe("We retain account records for 30 days.");
    expect(result.passages[0].heading).toBe("Retention");
    expect(result.passages[0].id).toMatch(/^p1-[0-9a-f]{8}$/);
    expect(result.effectiveDate).toBe("2026-12-01");
    expect(JSON.stringify(result)).not.toContain("alert");
  });
  it("accepts only verbatim citations and treats them as declarations", async () => {
    const extracted = extractPolicy(document);
    const provider = { generate: vi.fn().mockResolvedValue({ citations: [{ passageId: extracted.passages[0].id, quote: "We retain account records for 30 days." }] }) } as unknown as AiProvider;
    const findings = await runPolicyAgent(extracted, provider);
    expect(findings[0]).toMatchObject({ classification: "DECLARED", evidenceIds: [], observedAt: null });
    expect(findings[0].source).toContain(extracted.passages[0].id);
    expect(provider.generate).toHaveBeenCalledOnce();
  });
  it("rejects fabricated citations", async () => {
    const extracted = extractPolicy(document);
    const provider = { generate: vi.fn().mockResolvedValue({ citations: [{ passageId: extracted.passages[0].id, quote: "We delete everything immediately." }] }) } as unknown as AiProvider;
    await expect(runPolicyAgent(extracted, provider)).rejects.toThrow("Ungrounded");
  });
});
