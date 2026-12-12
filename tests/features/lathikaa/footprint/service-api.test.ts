import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as getList } from "@/app/api/services/route";
import { GET as getDetail } from "@/app/api/services/[id]/route";
import { AuthenticationError } from "@/lib/server/auth";
import type { Service } from "@/lib/contracts";
const mocks = vi.hoisted(() => ({ list: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/discovery/persistence", () => ({ listServicesForCurrentUser: mocks.list }));
const owned: Service = { id: crypto.randomUUID(), name: "example.test", relationship: "GUEST",
  evidenceIds: [crypto.randomUUID()], lastObservedAt: null, isEssential: false, summary: "Observed visit" };
const detail = (id: string) => getDetail(new Request(`http://localhost/api/services/${id}`), { params: Promise.resolve({ id }) });

beforeEach(() => { vi.resetAllMocks(); mocks.list.mockResolvedValue([owned]); });
describe("owner-scoped service detail API", () => {
  it("validates IDs and returns the approved service response", async () => {
    expect((await detail("invalid")).status).toBe(400);
    const response = await detail(owned.id);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ data: owned, meta: { simulated: false } });
  });
  it("does not reveal missing or foreign service IDs", async () => {
    expect((await detail(crypto.randomUUID())).status).toBe(404);
    expect((await getList(new Request("http://localhost/api/services"))).status).toBe(200);
  });
  it("rejects unauthenticated requests", async () => {
    mocks.list.mockRejectedValue(new AuthenticationError());
    expect((await detail(owned.id)).status).toBe(401);
    expect((await getList(new Request("http://localhost/api/services"))).status).toBe(401);
  });
});
