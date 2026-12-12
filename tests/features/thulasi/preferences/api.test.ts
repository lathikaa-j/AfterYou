import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { isPreferencesAuthError, loadPreferences, loadServices, savePreferences, setServiceProtection } from "@/components/preferences/api";
import { createHandlers } from "@/mocks/handlers";
import { MockState } from "@/mocks/state";

const origin = "http://localhost";
const server = setupServer();
let state: MockState;
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
beforeEach(() => {
  state = new MockState();
  server.resetHandlers(...createHandlers(state));
  const fetchForNode = globalThis.fetch;
  vi.spyOn(globalThis, "fetch").mockImplementation((target, init) =>
    fetchForNode(typeof target === "string" ? new URL(target, origin) : target, init));
});
afterEach(() => vi.restoreAllMocks());
afterAll(() => server.close());

it("rejects signed-out GET and PATCH through the existing handlers", async () => {
  await expect(loadPreferences()).rejects.toThrow("UNAUTHORISED");
  await expect(savePreferences(state.preferences, { ...state.preferences, notifyOnResponse: false }))
    .rejects.toThrow("UNAUTHORISED");
});

it("recognizes the production 401 message through contractRequest", async () => {
  server.use(http.get(origin + "/api/preferences", () => HttpResponse.json({
    data: null, error: { code: "UNAUTHORISED", message: "Authentication required" },
    meta: { requestId: "production-401", simulated: false },
  }, { status: 401 })));
  const error = await loadPreferences().catch((error: unknown) => error);
  expect(isPreferencesAuthError(error)).toBe(true);
});

it("loads saved values, saves selection and deselection, and uses the confirmed response", async () => {
  state.signIn();
  const saved = await loadPreferences();
  expect(saved).toEqual(state.preferences);
  const [first] = await loadServices();
  const ids = setServiceProtection(saved.protectedServiceIds, first.id, true);
  const confirmed = await savePreferences(saved, { ...saved, notifyOnResponse: false, protectedServiceIds: ids });
  expect(confirmed).toEqual({ ...saved, notifyOnResponse: false, protectedServiceIds: [first.id], updatedAt: state.preferences.updatedAt });
  if (!confirmed) throw new Error("Expected a saved response");
  expect(await loadPreferences()).toEqual(confirmed);
  const cleared = await savePreferences(confirmed, { ...confirmed, protectedServiceIds: setServiceProtection(ids, first.id, false) });
  expect(cleared?.protectedServiceIds).toEqual([]);
  expect(cleared?.notifyOnResponse).toBe(false);
});

it("loads every service page and handles an empty list", async () => {
  state.signIn();
  const example = state.services[0];
  state.services = Array.from({ length: 102 }, (_, index) => ({
    ...example, id: `00000000-0000-4000-8000-${index.toString().padStart(12, "0")}`,
  }));
  expect(await loadServices()).toEqual(state.services);
  state.scenario = "empty";
  expect(await loadServices()).toEqual([]);
});

it("skips semantically empty patches and rejects malformed save responses", async () => {
  state.signIn();
  const saved = await loadPreferences();
  const send = vi.fn(() => HttpResponse.json({ data: { notifyOnResponse: false } }));
  server.use(http.patch(origin + "/api/preferences", send));
  await expect(savePreferences(saved, saved)).resolves.toBeNull();
  expect(send).not.toHaveBeenCalled();
  await expect(savePreferences(saved, { ...saved, notifyOnResponse: false })).rejects.toThrow();
  expect(send).toHaveBeenCalledOnce();
});
