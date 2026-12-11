import type { Service, Recommendation, PrivacyRequest } from "../src/lib/contracts";
const at = "2026-01-01T00:00:00Z";
export const syntheticServices: Service[] = [
  ["00000000-0000-4000-8000-000000000101", "Northstar Careers", "ACCOUNT", false, "Old recruitment account"],
  ["00000000-0000-4000-8000-000000000102", "Juniper Market", "GUEST", false, "Guest browsing; no account inferred"],
  ["00000000-0000-4000-8000-000000000103", "Orbit Notes", "OAUTH", false, "Unused connected app"],
  ["00000000-0000-4000-8000-000000000104", "Cedar Letter", "SUBSCRIPTION", false, "Marketing subscription"],
  ["00000000-0000-4000-8000-000000000105", "Harbor Bank", "ACCOUNT", true, "Essential banking relationship"],
  ["00000000-0000-4000-8000-000000000106", "Elm Academy", "ACCOUNT", false, "Educational account"],
  ["00000000-0000-4000-8000-000000000107", "Unknown Site", "UNKNOWN", false, "Ambiguous and conflicting evidence"],
].map(([id,name,relationship,isEssential,summary]) => ({ id: id as string, name: name as string, relationship: relationship as Service["relationship"], isEssential: isEssential as boolean, summary: summary as string, lastObservedAt: at, evidenceIds: [] }));
export const syntheticRecommendations: Recommendation[] = [
  { id: "00000000-0000-4000-8000-000000000201", serviceId: syntheticServices[0].id, action: "ERASURE", rationale: "Consider a request; retention is unverified.", evidenceIds: [], status: "PROPOSED", createdAt: at, decidedAt: null },
  { id: "00000000-0000-4000-8000-000000000202", serviceId: syntheticServices[4].id, action: "NONE", rationale: "Essential service; review before any change.", evidenceIds: [], status: "PROPOSED", createdAt: at, decidedAt: null }
];
export const syntheticRequests: PrivacyRequest[] = [];
