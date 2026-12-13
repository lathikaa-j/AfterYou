import { afterEach, describe, expect, it, vi } from "vitest";
import { isProductionDiscoveryReady } from "@/lib/server/discovery/discovery-readiness";
import { isProductionEvidenceImportReady } from "@/lib/server/discovery/import-readiness";

vi.mock("server-only", () => ({}));

const pilot = "123e4567-e89b-42d3-a456-426614174000";
const foreign = "123e4567-e89b-42d3-a456-426614174001";

afterEach(() => vi.unstubAllEnvs());

describe.each([
  ["AFTERYOU_ENABLE_EVIDENCE_IMPORT", isProductionEvidenceImportReady],
  ["AFTERYOU_ENABLE_DISCOVERY", isProductionDiscoveryReady],
] as const)("%s", (flag, isReady) => {
  it("requires both an explicit gate and the one verified pilot owner", () => {
    vi.stubEnv(flag, "");
    vi.stubEnv("AFTERYOU_AGENT_PILOT_OWNER_ID", pilot);
    expect(isReady(pilot)).toBe(false);
    vi.stubEnv(flag, "true");
    expect(isReady(foreign)).toBe(false);
    expect(isReady(pilot)).toBe(true);
    vi.stubEnv("AFTERYOU_AGENT_PILOT_OWNER_ID", "malformed");
    expect(isReady(pilot)).toBe(false);
  });
});
