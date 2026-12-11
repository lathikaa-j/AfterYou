import { describe, expect, it } from "vitest";
import { Service, Finding, routes, ErrorCode, Job, RequestStatus, Relationship, PrivacyAction } from "../../src/lib/contracts";
import { syntheticServices } from "../../fixtures/synthetic";
describe("shared schemas", () => {
  it("accepts synthetic services", () => expect(Service.array().safeParse(syntheticServices).success).toBe(true));
  it("requires uncertainty in findings", () => expect(Finding.safeParse({}).success).toBe(false));
  it("defines every agreed endpoint with a response schema", () => {
    expect(Object.keys(routes)).toHaveLength(23);
    for (const route of Object.values(routes)) { expect(route.path.startsWith("/api/")).toBe(true); expect(["GET", "POST", "PATCH"]).toContain(route.method); expect(route.response.safeParse({}).success).toBe(false); }
  });
  it("rejects unknown enum values and incomplete jobs", () => {
    expect(ErrorCode.safeParse("SILENT_FAILURE").success).toBe(false);
    expect(RequestStatus.safeParse("DELETED_VERIFIED").success).toBe(false);
    expect(Relationship.safeParse("VISIT_PROVES_ACCOUNT").success).toBe(false);
    expect(PrivacyAction.safeParse("AUTO_DELETE").success).toBe(false);
    expect(Job.safeParse({ status: "SUCCEEDED" }).success).toBe(false);
  });
});
