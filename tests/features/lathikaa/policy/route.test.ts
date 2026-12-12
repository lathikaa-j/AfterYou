import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/policies/analyse/route";
import { isProductionPolicyReady } from "@/lib/server/policy/readiness";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), services: vi.fn(), evidence: vi.fn(), load: vi.fn(), client: vi.fn(), execute: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/auth", () => ({ getVerifiedUser: mocks.auth,
  unauthorisedResponse: () => Response.json({ error: { code: "UNAUTHORISED" } }, { status: 401 }) }));
vi.mock("@/lib/server/discovery/persistence", () => ({ listServicesForCurrentUser: mocks.services, listEvidenceForCurrentUser: mocks.evidence }));
vi.mock("@/lib/server/preferences/repository", () => ({ createSupabasePreferencesRepository: () => ({}) }));
vi.mock("@/lib/server/preferences/service", () => ({ createPreferencesService: () => ({ load: mocks.load }) }));
vi.mock("@/lib/server/supabase/server", () => ({ createSupabaseServerClient: mocks.client }));
vi.mock("@/lib/server/policy/execute", () => ({ executePolicyJob: mocks.execute,
  PolicyConsentError: class PolicyConsentError extends Error {} }));

const owner = crypto.randomUUID();
const id = crypto.randomUUID();
const service = { id, name: "Display", relationship: "GUEST", lastObservedAt: null,
  evidenceIds: [id], isEssential: false, summary: "" };
const evidence = { id, sourceType: "BROWSER", sourceLabel: "example.com", observedAt: "2026-12-12T00:00:00Z",
  capturedAt: "2026-12-12T00:00:00Z", excerpt: "Browser visit to example.com. Account status unknown.", synthetic: false };
const post = (serviceId = id, policyUrl = "https://example.com/privacy") => POST(new Request("http://localhost/api/policies/analyse", {
  method: "POST", body: JSON.stringify({ serviceId, policyUrl }),
}));
beforeEach(() => {
  vi.resetAllMocks(); mocks.auth.mockResolvedValue({ id: owner }); mocks.services.mockResolvedValue([service]);
  mocks.evidence.mockResolvedValue([evidence]); mocks.client.mockResolvedValue({}); mocks.load.mockResolvedValue({ allowExternalAi: true });
});
describe("guarded policy API", () => {
  it("rejects unauthenticated and cross-owner service requests", async () => {
    mocks.auth.mockResolvedValueOnce(null);
    expect((await post()).status).toBe(401);
    expect((await post(crypto.randomUUID())).status).toBe(404);
    expect(mocks.execute).not.toHaveBeenCalled();
  });
  it("rejects an unrelated policy URL and missing consent", async () => {
    expect((await post(id, "https://other.com/privacy")).status).toBe(422);
    mocks.load.mockResolvedValue({ allowExternalAi: false });
    expect((await post()).status).toBe(403);
    expect(mocks.execute).not.toHaveBeenCalled();
  });
  it("keeps production disabled with an authorized service and consent", async () => {
    expect(isProductionPolicyReady()).toBe(false);
    expect((await post()).status).toBe(503);
    expect(mocks.execute).not.toHaveBeenCalled();
  });
});
