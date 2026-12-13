import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as list } from "@/app/api/requests/route";
import { GET as detail } from "@/app/api/requests/[id]/route";
import { routes, type PrivacyRequest } from "@/lib/contracts";
import { parseRequestPage, toRequestPage } from "@/lib/requests/tracker";
import { readOwnedRequestCounts } from "@/lib/server/requests/tracker";
import { createSupabaseServerClient } from "@/lib/server/supabase/server";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), client: vi.fn(), rpc: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/auth", () => ({
  getVerifiedUser: mocks.auth,
  unauthorisedResponse: () => Response.json({ error: { code: "UNAUTHORISED" } }, { status: 401 }),
}));
vi.mock("@/lib/server/supabase/server", () => ({ createSupabaseServerClient: mocks.client }));

const [owner, foreign, recommendationId, serviceId, itemId, olderId, eventId] = Array.from({ length: 7 }, () => crypto.randomUUID());
const preparedAt = "2026-12-13T00:00:00.123456Z";
const item: PrivacyRequest = { id: itemId, serviceId, recommendationId, action: "ACCESS", status: "PREPARED", preparedAt,
  submittedAt: null, confirmedAt: null, idempotencyKey: null,
  timeline: [{ id: eventId, at: preparedAt, status: "PREPARED", detail: "Prepared request created after approval.", simulated: false }],
};
const older = { ...item, id: olderId, preparedAt: "2026-12-12T00:00:00Z" };
const base = "http://localhost/api/requests";
const page = (query = "") => list(new Request(base + query));
const get = (id = itemId) => detail(new Request(base + "/" + id), { params: Promise.resolve({ id }) });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.mockResolvedValue({ id: owner });
  mocks.client.mockResolvedValue({ rpc: mocks.rpc });
});

describe("request tracker reads", () => {
  it("requires verified Auth and rejects malformed filters and cursors", async () => {
    mocks.auth.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    expect((await page()).status).toBe(401);
    expect((await get()).status).toBe(401);
    for (const query of ["?limit=0", "?limit=101", "?limit=2&limit=3", "?status=UNKNOWN", "?status=PREPARED&status=FAILED", "?cursor=bad*"]) {
      expect((await page(query)).status).toBe(400);
    }
    expect((await get("invalid")).status).toBe(404);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("returns the frozen page with an opaque cursor preserving sub-millisecond precision", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: { owner, items: [item, older] } })
      .mockResolvedValueOnce({ data: { owner, items: [older] } });
    const first = await page("?limit=1&status=PREPARED");
    expect(first.headers.get("Cache-Control")).toBe("private, no-store");
    const payload = routes.requests.response.parse(await first.json()).data;
    expect(payload.items).toEqual([item]);
    expect(payload.page.hasMore).toBe(true);
    const cursor = payload.page.cursor ?? "";
    expect((await page("?cursor=" + cursor + "&status=FAILED")).status).toBe(400);
    const second = routes.requests.response.parse(await (await page("?limit=1&status=PREPARED&cursor=" + cursor)).json()).data;
    expect(second.items).toEqual([older]);
    expect(second.page).toEqual({ limit: 1, hasMore: false, cursor: null });
    expect(mocks.rpc).toHaveBeenLastCalledWith("read_my_requests", {
      p_limit: 1, p_status: "PREPARED", p_after_id: itemId, p_after_prepared_at: preparedAt,
    });
  });

  it("returns a genuine empty page and rejects database failure, foreign-owner data or duplicate rows", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: { owner, items: [] } });
    expect(routes.requests.response.parse(await (await page()).json()).data.items).toEqual([]);
    for (const result of [{ data: null, error: { code: "PGRST202", message: "private error" } },
      { data: { owner: foreign, items: [] } }, { data: { owner, items: [item, item] } }]) {
      mocks.rpc.mockResolvedValueOnce(result);
      const response = await page();
      expect(response.status).toBe(503);
      expect(await response.text()).not.toContain("private error");
    }
  });

  it("uses one owner-scoped detail read and exposes only the frozen request including complete events", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: { owner, request: { ...item, response_body: "private", draft_body: "private" },
      latestResponse: { excerpt: "private" } } }).mockResolvedValueOnce({ data: null }).mockResolvedValueOnce({ data: null })
      .mockResolvedValueOnce({ data: { owner: foreign, request: item } });
    const found = await get(itemId.toUpperCase());
    const body = await found.text();
    expect(body).not.toContain("private");
    expect(routes.request.response.parse(JSON.parse(body)).data).toEqual(item);
    expect(mocks.rpc).toHaveBeenNthCalledWith(1, "read_my_request_monitoring", { p_id: itemId });
    const missing = await get();
    const hidden = await get(foreign);
    expect(missing.status).toBe(404);
    expect(hidden.status).toBe(404);
    expect((await hidden.json()).error).toEqual((await missing.json()).error);
    expect((await get()).status).toBe(503);
  });

  it("passes exact counts through the typed dashboard adapter and fails closed", async () => {
    const client = await createSupabaseServerClient();
    for (const [open, confirmed] of [[0, 0], [1, 0], [2001, 1001]]) {
      mocks.rpc.mockResolvedValueOnce({ data: { owner, requestsOpen: open, requestsCompanyConfirmed: confirmed } });
      expect(await readOwnedRequestCounts(client, owner)).toEqual({ requestsOpen: open, requestsCompanyConfirmed: confirmed });
    }
    expect(mocks.rpc).toHaveBeenLastCalledWith("read_my_request_counts");
    for (const result of [{ data: null, error: { code: "PGRST202" } },
      { data: { owner: foreign, requestsOpen: 0, requestsCompanyConfirmed: 0 } }, { data: null }]) {
      mocks.rpc.mockResolvedValueOnce(result);
      await expect(readOwnedRequestCounts(client, owner)).rejects.toThrow("Request counts unavailable");
    }
  });
});

it("binds pagination cursors to their filter", () => {
  const filters = parseRequestPage(new URL(base + "?limit=1&status=PREPARED"));
  if (!filters) throw new Error("Missing test page");
  const cursor = toRequestPage([item, older], filters).page.cursor;
  expect(parseRequestPage(new URL(base + "?cursor=" + cursor + "&status=PREPARED"))?.after).toEqual({ id: itemId, preparedAt });
  expect(parseRequestPage(new URL(base + "?cursor=" + cursor))).toBeNull();
});
