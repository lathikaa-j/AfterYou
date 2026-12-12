import { beforeEach, describe, expect, it, vi } from "vitest";
import { executePolicyJob, PolicyConsentError } from "@/lib/server/policy/execute";
import { createSupabaseServerClient } from "@/lib/server/supabase/server";
import type { Evidence, Service } from "@/lib/contracts";

const mocks = vi.hoisted(() => ({ load: vi.fn(), transact: vi.fn(), fetch: vi.fn(), extract: vi.fn(),
  provider: vi.fn(), agent: vi.fn(), client: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/supabase/server", () => ({ createSupabaseServerClient: mocks.client }));
vi.mock("@/lib/server/preferences/repository", () => ({ createSupabasePreferencesRepository: () => ({}) }));
vi.mock("@/lib/server/preferences/service", () => ({ createPreferencesService: () => ({ load: mocks.load }) }));
vi.mock("@/lib/server/policy/transactions", () => ({ createPolicyTransactions: () => mocks.transact,
  PolicyTransactionError: class PolicyTransactionError extends Error {} }));
vi.mock("@/lib/server/policy/fetch", async importOriginal => {
  const original = await importOriginal<typeof import("@/lib/server/policy/fetch")>();
  return { ...original, fetchPolicyDocument: mocks.fetch };
});
vi.mock("@/lib/server/policy/extract", () => ({ extractPolicy: mocks.extract }));
vi.mock("@/lib/server/ai/groq", () => ({ getGroqAiProvider: mocks.provider }));
vi.mock("@/lib/agents/policy", () => ({ runPolicyAgent: mocks.agent, POLICY_PROMPT_VERSION: "policy-v1" }));

const owner = crypto.randomUUID();
const id = crypto.randomUUID();
const service: Service = { id, name: "Display name", relationship: "GUEST", lastObservedAt: null,
  evidenceIds: [id], isEssential: false, summary: "" };
const evidence: Evidence = { id, sourceType: "BROWSER", sourceLabel: "example.com", observedAt: "2026-12-12T00:00:00Z",
  capturedAt: "2026-12-12T00:00:00Z", excerpt: "Browser visit to example.com. Account status unknown.", synthetic: false };
const url = "https://example.com/privacy";
const job = { id: crypto.randomUUID(), type: "POLICY", status: "SUCCEEDED" };
const document = { url, retrievedAt: "2026-12-12T00:00:00Z", title: "Policy", effectiveDate: null,
  fingerprint: "a".repeat(64), passages: [{ id: "p1-aaaaaaaa", heading: "Retention", text: "We retain data.", url }], incompleteCoverage: false };

beforeEach(() => {
  vi.resetAllMocks();
  mocks.client.mockResolvedValue({});
  mocks.load.mockResolvedValue({ allowExternalAi: true });
  mocks.fetch.mockResolvedValue({ url, html: "<p>We retain data.</p>", retrievedAt: document.retrievedAt });
  mocks.extract.mockReturnValue(document);
  mocks.provider.mockReturnValue({});
  mocks.agent.mockResolvedValue([{ claim: "We retain data.", classification: "DECLARED", source: `${url}#p1-aaaaaaaa`,
    explanation: "Declared passage.", limitations: "Unverified.", observedAt: null, evidenceIds: [] }]);
});
const run = async () => executePolicyJob(await createSupabaseServerClient(), owner, service, [evidence], url, new AbortController().signal);

describe("policy production orchestration", () => {
  it("checks consent before claim, fetch and Groq", async () => {
    mocks.load.mockResolvedValue({ allowExternalAi: false });
    await expect(run()).rejects.toBeInstanceOf(PolicyConsentError);
    expect(mocks.transact).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(mocks.provider).not.toHaveBeenCalled();
  });
  it("reuses a claimed job without fetching", async () => {
    mocks.transact.mockResolvedValue({ claimed: false, job });
    await expect(run()).resolves.toBe(job);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
  it("claims before fetching, rechecks consent, and binds completion to the document fingerprint", async () => {
    mocks.transact.mockResolvedValueOnce({ claimed: true, job: { ...job, status: "RUNNING" } }).mockResolvedValueOnce({ claimed: false, job });
    await run();
    expect(mocks.transact.mock.calls[0][0]).toMatchObject({ operation: "claim", serviceId: id, host: "example.com", evidenceId: id });
    expect(mocks.fetch).toHaveBeenCalledOnce();
    expect(mocks.load).toHaveBeenCalledTimes(2);
    expect(mocks.provider).toHaveBeenCalledOnce();
    expect(mocks.transact.mock.calls[1][0]).toMatchObject({ operation: "complete", document: { fingerprint: "a".repeat(64) } });
  });
  it("fails the claimed job if consent is revoked before AI", async () => {
    mocks.transact.mockResolvedValueOnce({ claimed: true, job: { ...job, status: "RUNNING" } }).mockResolvedValueOnce({ claimed: false, job: { ...job, status: "FAILED" } });
    mocks.load.mockResolvedValueOnce({ allowExternalAi: true }).mockResolvedValueOnce({ allowExternalAi: false });
    await run();
    expect(mocks.provider).not.toHaveBeenCalled();
    expect(mocks.transact.mock.calls[1][0]).toMatchObject({ operation: "fail", errorCode: "INTERNAL" });
  });
});
