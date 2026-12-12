import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorEnvelope, Id, routes, type Preferences } from "@/lib/contracts";
import { syntheticServices } from "../../../../fixtures/synthetic";
import { GET as getPreferences, PATCH } from "@/app/api/preferences/route";
import { GET as getServices } from "@/app/api/services/route";
import { AuthenticationError } from "@/lib/server/auth";
import { requirePreferencesPageAccess } from "@/lib/server/preferences/page-access";

const dependencies = vi.hoisted(() => ({
  getUser: vi.fn(), rpc: vi.fn(), from: vi.fn(), select: vi.fn(), eq: vi.fn(), in: vi.fn(),
  listServices: vi.fn(),
  redirect: vi.fn((path: string) => { throw new Error(path); }),
}));

vi.mock("next/navigation", () => ({ redirect: dependencies.redirect }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/auth", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/server/auth")>(),
  getVerifiedUser: dependencies.getUser,
}));
vi.mock("@/lib/server/supabase/server", () => ({
  createSupabaseServerClient: async () => ({ rpc: dependencies.rpc, from: dependencies.from }),
}));
vi.mock("@/lib/server/discovery/persistence", () => ({
  listServicesForCurrentUser: dependencies.listServices,
}));

const userId = "00000000-0000-4000-8000-000000000001";
const [first, second] = syntheticServices;
const saved: Preferences = {
  userId, allowExternalAi: false, redactBeforeAi: true, notifyOnResponse: true,
  protectedServiceIds: [first.id], updatedAt: "2026-12-12T00:00:00Z",
};
const patch = (body: unknown) => PATCH(new Request("http://localhost/api/preferences", {
  method: "PATCH", body: JSON.stringify(body),
}));
const services = (query = "") => getServices(new Request("http://localhost/api/services" + query));

it("keeps the SQL RPC UUID predicate aligned with the shared Id contract", () => {
  const migration = readFileSync(new URL(
    "../../../../supabase/migrations/20261212120200_create_privacy_preferences.sql", import.meta.url,
  ), "utf8");
  const pattern = migration.match(/\(entry #>> '\{\}'\) !~ '([^']+)'/)?.[1];
  expect(pattern).toBeDefined();
  const sqlPattern = new RegExp(pattern!);
  for (const id of [
    "00000000-0000-4000-8000-aabbccddeeff",
    "00000000-0000-8000-B000-AABBCCDDEEFF",
    "00000000-0000-0000-0000-000000000000",
    "ffffffff-ffff-ffff-ffff-ffffffffffff",
    "00000000-0000-f000-8000-aabbccddeeff",
    "00000000-0000-4000-7000-aabbccddeeff",
  ]) {
    expect(sqlPattern.test(id), id).toBe(Id.safeParse(id).success);
  }
});

beforeEach(() => {
  vi.resetAllMocks();
  dependencies.getUser.mockResolvedValue({ id: userId });
  dependencies.from.mockReturnValue({ select: dependencies.select });
  dependencies.select.mockReturnValue({ eq: dependencies.eq });
  dependencies.eq.mockReturnValue({ in: dependencies.in });
});

describe("preferences authentication and HTTP", () => {
  it("redirects a signed-out production visitor even if the mock flag is set", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_USE_MOCK_API", "true");
    dependencies.getUser.mockResolvedValue(null);
    try {
      await expect(requirePreferencesPageAccess()).rejects.toThrow("/login?next=%2Fpreferences");
      expect(dependencies.getUser).toHaveBeenCalledOnce();
      expect(dependencies.redirect).toHaveBeenCalledExactlyOnceWith("/login?next=%2Fpreferences");
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("allows a verified session and preserves development MSW", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_USE_MOCK_API", "false");
    try {
      await expect(requirePreferencesPageAccess()).resolves.toBeUndefined();
      expect(dependencies.getUser).toHaveBeenCalledOnce();
      vi.stubEnv("NODE_ENV", "development");
      vi.stubEnv("NEXT_PUBLIC_USE_MOCK_API", "true");
      dependencies.getUser.mockClear();
      await expect(requirePreferencesPageAccess()).resolves.toBeUndefined();
      expect(dependencies.getUser).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("returns contract 401s for signed-out API calls before database access", async () => {
    dependencies.getUser.mockResolvedValue(null);
    for (const response of [await getPreferences(), await patch({ notifyOnResponse: false })]) {
      expect(response.status).toBe(401);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      expect(errorEnvelope.parse(await response.json()).error.code).toBe("UNAUTHORISED");
    }
    expect(dependencies.rpc).not.toHaveBeenCalled();
  });

  it("returns defaults without persisting a new row and returns existing values when present", async () => {
    dependencies.rpc.mockResolvedValueOnce({ data: null }).mockResolvedValueOnce({ data: saved });
    const defaults = routes.preferences.response.parse(await (await getPreferences()).json());
    expect(defaults.data).toMatchObject({
      userId, allowExternalAi: false, redactBeforeAi: true, notifyOnResponse: true, protectedServiceIds: [],
    });
    expect(defaults.meta.simulated).toBe(false);
    expect(routes.preferences.response.parse(await (await getPreferences()).json()).data).toEqual(saved);
    expect(dependencies.rpc.mock.calls).toEqual([["read_my_privacy_preferences"], ["read_my_privacy_preferences"]]);
  });

  it.each([{}, { userId, allowExternalAi: true }, { updatedAt: saved.updatedAt },
    { protectedServiceIds: ["bad"] }, { redactBeforeAi: null }])("rejects invalid JSON fields %j", async input => {
    const response = await patch(input);
    expect(response.status).toBe(400);
    expect(errorEnvelope.parse(await response.json()).error.code).toBe("VALIDATION");
    expect(dependencies.rpc).not.toHaveBeenCalled();
  });

  it("rejects invalid JSON before any persistence call", async () => {
    const response = await PATCH(new Request("http://localhost/api/preferences", { method: "PATCH", body: "{" }));
    expect(response.status).toBe(400);
    expect(dependencies.rpc).not.toHaveBeenCalled();
  });

  it("deduplicates mixed-case service IDs and sends one owner-checked partial write", async () => {
    const serviceId = "00000000-0000-4000-8000-aabbccddeeff";
    const persisted = { ...saved, notifyOnResponse: false, protectedServiceIds: [serviceId] };
    dependencies.in.mockResolvedValue({ data: [{ id: serviceId }] });
    dependencies.rpc.mockResolvedValue({ data: persisted });
    const response = await patch({ notifyOnResponse: false, protectedServiceIds: [serviceId.toUpperCase(), serviceId] });
    expect(response.status).toBe(200);
    expect(routes.updatePreferences.response.parse(await response.json()).data).toEqual(persisted);
    expect(dependencies.eq).toHaveBeenCalledExactlyOnceWith("user_id", userId);
    expect(dependencies.in).toHaveBeenCalledExactlyOnceWith("id", [serviceId]);
    expect(dependencies.rpc).toHaveBeenCalledExactlyOnceWith("patch_my_privacy_preferences", {
      patch: { notifyOnResponse: false, protectedServiceIds: [serviceId] },
    });
  });

  it("forwards an explicit empty protected-services list without looking up any services", async () => {
    const persisted = { ...saved, protectedServiceIds: [] };
    dependencies.rpc.mockResolvedValue({ data: persisted });
    const response = await patch({ protectedServiceIds: [] });
    expect(response.status).toBe(200);
    expect(routes.updatePreferences.response.parse(await response.json()).data).toEqual(persisted);
    expect(dependencies.from).not.toHaveBeenCalled();
    expect(dependencies.rpc).toHaveBeenCalledExactlyOnceWith("patch_my_privacy_preferences", {
      patch: { protectedServiceIds: [] },
    });
  });

  it("rejects inaccessible services before RPC and sanitizes a raced database rejection", async () => {
    dependencies.in.mockResolvedValueOnce({ data: [] }).mockResolvedValueOnce({ data: [{ id: first.id }] });
    expect((await patch({ protectedServiceIds: [first.id] })).status).toBe(400);
    expect(dependencies.rpc).not.toHaveBeenCalled();
    dependencies.rpc.mockResolvedValue({ error: { code: "23503", message: "private constraint details" } });
    const response = await patch({ notifyOnResponse: false, protectedServiceIds: [first.id] });
    expect(response.status).toBe(400);
    expect(errorEnvelope.parse(await response.json()).error.message).not.toContain("private");
    expect(dependencies.rpc).toHaveBeenCalledOnce();
  });

  it("returns a sanitized error when the atomic write fails or returns another owner", async () => {
    dependencies.rpc.mockResolvedValueOnce({ error: { code: "XX000", message: "private details" } })
      .mockResolvedValueOnce({ data: { ...saved, userId: "00000000-0000-4000-8000-000000000002" } });
    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await patch({ notifyOnResponse: false });
      expect(response.status).toBe(500);
      expect(errorEnvelope.parse(await response.json()).error.message).toBe("Privacy preferences are temporarily unavailable.");
    }
    expect(dependencies.rpc).toHaveBeenCalledTimes(2);
  });
});

describe("production service listing", () => {
  it("uses the shared verified-owner helper and returns a contract 401", async () => {
    dependencies.listServices.mockRejectedValue(new AuthenticationError());
    const response = await services();
    expect(response.status).toBe(401);
    expect(errorEnvelope.parse(await response.json()).error.code).toBe("UNAUTHORISED");
  });

  it("serves deterministic pages with a validated cursor and default limit", async () => {
    dependencies.listServices.mockResolvedValue([second, first]);
    const page = routes.services.response.parse(await (await services("?limit=1")).json()).data;
    expect(page).toEqual({ items: [first], page: { cursor: expect.any(String), hasMore: true, limit: 1 } });
    const next = "?limit=1&cursor=" + encodeURIComponent(page.page.cursor!);
    expect(routes.services.response.parse(await (await services(next)).json()).data)
      .toEqual({ items: [second], page: { cursor: null, limit: 1, hasMore: false } });
    expect(routes.services.response.parse(await (await services()).json()).data.page.limit).toBe(20);
  });

  it.each(["?limit=0", "?limit=101", "?limit=1e1", "?limit=1&limit=2", "?cursor=1"])("rejects malformed pagination %s", async query => {
    expect((await services(query)).status).toBe(400);
    expect(dependencies.listServices).not.toHaveBeenCalled();
  });
});
