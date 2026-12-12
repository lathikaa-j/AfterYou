import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/auth", () => ({ requireVerifiedUser: vi.fn() }));
vi.mock("@/lib/server/supabase/server", () => ({ createSupabaseServerClient: vi.fn() }));
import { requireVerifiedUser } from "@/lib/server/auth";
import { createSupabaseServerClient } from "@/lib/server/supabase/server";
import { listServicesForCurrentUser, mapEvidence, mapService, PersistenceError } from "@/lib/server/discovery/persistence";

const owner = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const serviceId = "33333333-3333-4333-8333-333333333333";
const evidenceId = "44444444-4444-4444-8444-444444444444";
const service = { id: serviceId, user_id: owner, name: "Example", relationship: "ACCOUNT" as const, last_observed_at: null, is_essential: false, summary: "Historical signup" };
const link = { user_id: owner, service_id: serviceId, evidence_id: evidenceId };
beforeEach(() => vi.clearAllMocks());

describe("Lathikaa persistence foundation", () => {
  it("maps manual rows to approved contract values", () => {
    expect(mapService(service, [link]).evidenceIds).toEqual([evidenceId]);
    expect(mapEvidence({ id: evidenceId, user_id: owner, source_type: "EMAIL", source_label: "Synthetic signup", observed_at: "2026-12-12T00:00:00Z", captured_at: "2026-12-12T00:00:00Z", excerpt: "Synthetic", synthetic: true }).sourceType).toBe("EMAIL");
  });
  it("does not map cross-owner links", () => {
    expect(mapService(service, [{ ...link, user_id: other }]).evidenceIds).toEqual([]);
  });
  it("requires verified server identity before querying", async () => {
    vi.mocked(requireVerifiedUser).mockRejectedValueOnce(new Error("Authentication required"));
    await expect(listServicesForCurrentUser()).rejects.toThrow("Authentication required");
    expect(createSupabaseServerClient).not.toHaveBeenCalled();
  });
  it("normalizes database failures without exposing details", async () => {
    vi.mocked(requireVerifiedUser).mockResolvedValueOnce({ id: owner } as Awaited<ReturnType<typeof requireVerifiedUser>>);
    const order = vi.fn().mockResolvedValue({ data: null, error: { message: "private database details" } });
    const eq = vi.fn(() => ({ order }));
    vi.mocked(createSupabaseServerClient).mockResolvedValueOnce({ from: () => ({ select: () => ({ eq }) }) } as unknown as Awaited<ReturnType<typeof createSupabaseServerClient>>);
    await expect(listServicesForCurrentUser()).rejects.toThrow(PersistenceError);
  });
});
