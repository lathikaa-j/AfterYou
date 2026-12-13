import { beforeEach, expect, it, vi } from "vitest";
import { GET } from "@/app/api/dashboard/route";
import { routes } from "@/lib/contracts";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), client: vi.fn(), rpc: vi.fn(), from: vi.fn(), filters: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/auth", () => ({
  getVerifiedUser: mocks.auth,
  unauthorisedResponse: () => Response.json({ error: { code: "UNAUTHORISED" } }, { status: 401 }),
}));
vi.mock("@/lib/server/supabase/server", () => ({ createSupabaseServerClient: mocks.client }));

const owner = crypto.randomUUID();
const serviceId = crypto.randomUUID();
const tables: Record<string, { data: unknown; count: number }> = {
  services: { data: [{ id: serviceId, relationship: "ACCOUNT" }], count: 1 },
  evidence_items: { data: null, count: 1 },
  recommendations: { data: null, count: 1 },
  policy_analyses: { data: [{ service_id: serviceId }], count: 1 },
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.mockResolvedValue({ id: owner });
  mocks.client.mockResolvedValue({ from: mocks.from, rpc: mocks.rpc });
  mocks.from.mockImplementation((table: string) => {
    if (!tables[table]) throw new Error("Unexpected dashboard table");
    const result = Promise.resolve({ ...tables[table], error: null });
    const chain = {
      select: () => chain,
      eq: (column: string, value: string) => { mocks.filters(table, column, value); return chain; },
      then: result.then.bind(result),
    };
    return chain;
  });
});

it("uses one owner-scoped lifecycle aggregate and preserves the frozen dashboard", async () => {
  mocks.rpc.mockResolvedValue({ data: { owner, requestsOpen: 1005, requestsCompanyConfirmed: 1 } });
  const response = await GET();
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  expect(routes.dashboard.response.parse(await response.json()).data).toEqual({
    services: 1, recommendationsPending: 1, requestsOpen: 1005, requestsCompanyConfirmed: 1,
  });
  expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("read_my_request_counts");
  expect(mocks.from.mock.calls.map(([table]) => table).sort()).toEqual(Object.keys(tables).sort());
  for (const table of Object.keys(tables)) expect(mocks.filters).toHaveBeenCalledWith(table, "user_id", owner);
});

it("uses no synthetic or zero count fallback for missing storage or a foreign RPC owner", async () => {
  for (const result of [{ error: { code: "PGRST202" } },
    { data: { owner: crypto.randomUUID(), requestsOpen: 0, requestsCompanyConfirmed: 0 } }]) {
    mocks.rpc.mockResolvedValueOnce(result);
    const response = await GET();
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ data: null, meta: { simulated: false } });
  }
  mocks.auth.mockResolvedValueOnce(null);
  expect((await GET()).status).toBe(401);
  expect(mocks.rpc).toHaveBeenCalledTimes(2);
});
