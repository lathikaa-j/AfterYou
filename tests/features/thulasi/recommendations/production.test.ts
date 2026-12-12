import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/recommendations/route";
import { POST } from "@/app/api/recommendations/generate/route";
import { routes } from "@/lib/contracts";
import { generateOwnedRecommendationDrafts } from "@/lib/server/recommendations/generate";
import { requireRecommendationsPageAccess } from "@/lib/server/recommendations/page-access";
import { createSupabaseServerClient } from "@/lib/server/supabase/server";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), redirect: vi.fn(), createClient: vi.fn(), rpc: vi.fn(), getJob: vi.fn(), getProvider: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/server/auth", () => ({
  getVerifiedUser: mocks.auth,
  unauthorisedResponse: () => Response.json({ error: { code: "UNAUTHORISED" } }, { status: 401 }),
}));
vi.mock("@/lib/server/supabase/server", () => ({ createSupabaseServerClient: mocks.createClient }));
vi.mock("@/lib/server/jobs/repository", () => ({ createJobRepository: () => ({ getJob: mocks.getJob }) }));
vi.mock("@/lib/server/ai/groq", () => ({ getGroqAiProvider: mocks.getProvider }));

const [owner, other, serviceId, jobId, evidenceId] = Array.from({ length: 5 }, () => crypto.randomUUID());
const row = { owner, serviceId, action: "ACCESS", rationale: "Owner-scoped rationale.", evidenceIds: [evidenceId],
  status: "PROPOSED", createdAt: "2026-12-12T00:00:00Z", decidedAt: null };
const get = (query = "") => GET(new Request(`http://localhost/api/recommendations${query}`));
const post = (body: unknown) => POST(new Request("http://localhost/api/recommendations/generate", { method: "POST", body: JSON.stringify(body) }));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.redirect.mockImplementation(() => { throw new Error("Redirected"); });
  mocks.auth.mockResolvedValue({ id: owner });
  mocks.createClient.mockResolvedValue({ rpc: mocks.rpc });
});
afterEach(() => vi.unstubAllEnvs());

describe("recommendation HTTP and owner boundaries", () => {
  it("checks the session on the production page itself even when the mock flag is set", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_USE_MOCK_API", "true");
    mocks.auth.mockResolvedValueOnce(null);
    await expect(requireRecommendationsPageAccess()).rejects.toThrow("Redirected");
    expect(mocks.auth).toHaveBeenCalledOnce();
    expect(mocks.redirect).toHaveBeenCalledExactlyOnceWith("/login?next=%2Frecommendations");
    await expect(requireRecommendationsPageAccess()).resolves.toBeUndefined();
  });

  it("requires Auth, validates input and keeps live generation closed without calling persistence or Groq", async () => {
    mocks.auth.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    expect((await get()).status).toBe(401);
    expect((await post({ serviceIds: [serviceId] })).status).toBe(401);
    expect((await get("?cursor=invalid")).status).toBe(400);
    expect((await post({ serviceIds: [serviceId, serviceId.toUpperCase()] })).status).toBe(400);
    expect((await post({ serviceIds: [serviceId], owner: other })).status).toBe(400);
    expect((await post({ serviceIds: [serviceId], padding: "x".repeat(4200) })).status).toBe(400);
    const unavailable = await post({ serviceIds: [serviceId] });
    expect(unavailable.status).toBe(503);
    expect(await unavailable.json()).toMatchObject({ data: null, meta: { simulated: false } });
    expect(mocks.createClient).not.toHaveBeenCalled();
    expect(mocks.getProvider).not.toHaveBeenCalled();
  });

  it("returns validated cursor pages without leaking the owner field", async () => {
    const ids = [crypto.randomUUID(), crypto.randomUUID()].sort();
    mocks.rpc.mockResolvedValueOnce({ data: ids.map(id => ({ ...row, id })) }).mockResolvedValueOnce({ data: [{ ...row, id: ids[1] }] });
    const result = await get("?limit=1");
    expect(result.headers.get("Cache-Control")).toBe("private, no-store");
    const body = await result.json();
    const first = routes.recommendations.response.parse(body).data;
    expect(body.data.items[0]).not.toHaveProperty("owner");
    expect(first.items[0].id).toBe(ids[0]);
    expect(first.page.hasMore).toBe(true);
    expect((await get(`?limit=1&cursor=${first.page.cursor}`)).status).toBe(200);
    expect(mocks.rpc).toHaveBeenLastCalledWith("read_my_recommendations", { p_limit: 1, p_after: ids[0] });
  });

  it("fails closed on foreign rows and does not expose raw database errors", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: [{ ...row, owner: other, id: jobId }] })
      .mockRejectedValueOnce(new Error("sensitive database response"));
    for (let i = 0; i < 2; i++) {
      const response = await get();
      expect(response.status).toBe(503);
      expect(await response.json()).toMatchObject({ data: null, error: { message: "Recommendations are temporarily unavailable." } });
    }
  });

  it("requires a claimed job and complete owned context, and uses the T2 default before any AI call", async () => {
    const client = await createSupabaseServerClient();
    const call = () => generateOwnedRecommendationDrafts(client, owner, jobId, { serviceIds: [serviceId] });
    const evidence = [{ id: evidenceId, source: "EMAIL", synthetic: false }];
    const service = { owner, id: serviceId, relationship: "ACCOUNT", essential: false, evidence, findings: [] };
    mocks.getJob.mockResolvedValueOnce(null).mockResolvedValue({ type: "RECOMMENDATIONS", status: "RUNNING" });
    await expect(call()).rejects.toMatchObject({ code: "UNAVAILABLE" });
    mocks.rpc.mockResolvedValueOnce({ data: [] }).mockResolvedValueOnce({ data: [{ ...service, owner: other }] })
      .mockResolvedValueOnce({ data: [service] }).mockResolvedValueOnce({ data: null });
    await expect(call()).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(call()).rejects.toMatchObject({ code: "UNAVAILABLE" });
    await expect(call()).resolves.toMatchObject([{ action: "ACCESS", evidenceIds: [evidenceId] }]);
    expect(mocks.getProvider).not.toHaveBeenCalled();
    expect(mocks.rpc).toHaveBeenLastCalledWith("read_my_privacy_preferences");
  });
});
