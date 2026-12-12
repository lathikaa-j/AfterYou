import { describe, expect, it, vi } from "vitest";
import { createPreferencesService, type PreferencesRepository } from "@/lib/server/preferences/service";
import type { Preferences } from "@/lib/contracts";

const owner = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";
const serviceId = "00000000-0000-4000-8000-000000000101";
const updatedAt = "2026-12-12T00:00:00.000Z";
const saved: Preferences = {
  userId: owner, allowExternalAi: false, redactBeforeAi: true,
  notifyOnResponse: true, protectedServiceIds: [], updatedAt: "2026-12-11T00:00:00.000Z",
};

function setup(identity: string | null = owner, existing: Preferences | null = null) {
  const repository = {
    readForOwner: vi.fn<PreferencesRepository["readForOwner"]>().mockResolvedValue(existing),
    canAccessServices: vi.fn<PreferencesRepository["canAccessServices"]>().mockResolvedValue(true),
    patchForOwner: vi.fn<PreferencesRepository["patchForOwner"]>(async (userId, patch, initial, at) => ({
      ...(existing ?? initial), ...patch, userId, updatedAt: at,
    })),
  };
  return { repository, service: createPreferencesService(repository, async () => identity, () => new Date(updatedAt)) };
}

describe("owner-scoped preference logic", () => {
  it("returns privacy-preserving defaults for a user without a stored record", async () => {
    const { service, repository } = setup();
    await expect(service.load()).resolves.toEqual({ ...saved, updatedAt });
    expect(repository.readForOwner).toHaveBeenCalledWith(owner);
    expect(repository.patchForOwner).not.toHaveBeenCalled();
  });

  it("loads saved values and preserves untouched fields on a one-field update", async () => {
    const existing = { ...saved, allowExternalAi: true, protectedServiceIds: [serviceId] };
    const { service, repository } = setup(owner, existing);
    await expect(service.load()).resolves.toEqual(existing);
    await expect(service.update({ notifyOnResponse: false })).resolves.toEqual({ ...existing, notifyOnResponse: false, updatedAt });
    expect(repository.patchForOwner.mock.calls[0].slice(0, 2)).toEqual([owner, { notifyOnResponse: false }]);
    expect(repository.canAccessServices).not.toHaveBeenCalled();
  });

  it("deduplicates selected services before the owner check and writes multiple fields", async () => {
    const { service, repository } = setup();
    await expect(service.update({ allowExternalAi: true, protectedServiceIds: [serviceId, serviceId] }))
      .resolves.toEqual({ ...saved, allowExternalAi: true, protectedServiceIds: [serviceId], updatedAt });
    expect(repository.canAccessServices).toHaveBeenCalledExactlyOnceWith(owner, [serviceId]);
  });

  it("clears protected services when the last selection is removed", async () => {
    const { service } = setup(owner, { ...saved, protectedServiceIds: [serviceId] });
    await expect(service.update({ protectedServiceIds: [] })).resolves.toEqual({ ...saved, updatedAt });
  });

  it.each([
    {}, { protectedServiceIds: ["invalid"] }, { notifyOnResponse: "false" },
    { notifyOnResponse: false, userId: other }, { allowExternalAi: true, updatedAt },
    { notifyOnResponse: undefined }, { notifyOnResponse: false, unknown: true },
  ])("rejects invalid or server-owned input %j before writing", async input => {
    const { service, repository } = setup();
    await expect(service.update(input)).rejects.toMatchObject({ code: "VALIDATION" });
    expect(repository.patchForOwner).not.toHaveBeenCalled();
  });

  it("requires verified identity before reading or writing", async () => {
    const { service, repository } = setup(null);
    await expect(service.load()).rejects.toMatchObject({ code: "UNAUTHORISED" });
    await expect(service.update({ notifyOnResponse: false })).rejects.toMatchObject({ code: "UNAUTHORISED" });
    expect(repository.readForOwner).not.toHaveBeenCalled();
    expect(repository.patchForOwner).not.toHaveBeenCalled();
  });

  it("rejects inaccessible service references and mismatched repository ownership", async () => {
    const { service, repository } = setup(owner, { ...saved, userId: other });
    repository.canAccessServices.mockResolvedValue(false);
    await expect(service.load()).rejects.toMatchObject({ code: "INTERNAL" });
    await expect(service.update({ protectedServiceIds: [serviceId] })).rejects.toMatchObject({ code: "VALIDATION" });
    expect(repository.patchForOwner).not.toHaveBeenCalled();
    repository.patchForOwner.mockResolvedValue({ ...saved, userId: other });
    await expect(service.update({ notifyOnResponse: false })).rejects.toMatchObject({ code: "INTERNAL" });
  });

  it("sanitizes a persistence failure", async () => {
    const { service, repository } = setup();
    repository.patchForOwner.mockRejectedValue(new Error("private database details"));
    await expect(service.update({ notifyOnResponse: false })).rejects.toThrow("Privacy preferences are temporarily unavailable.");
  });
});
