import { describe, expect, it, vi } from "vitest";
import { listPolicyCitations } from "@/lib/server/policy/repository";
import { createSupabaseServerClient } from "@/lib/server/supabase/server";

const mocks = vi.hoisted(() => ({ client: vi.fn(), from: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/supabase/server", () => ({ createSupabaseServerClient: mocks.client }));
const owner = crypto.randomUUID();
const analysisId = crypto.randomUUID();
const findingId = crypto.randomUUID();
const quoted = "We retain data for 30 days.";
const link = { user_id: owner, analysis_id: analysisId, finding_id: findingId,
  passage_id: "p1-aaaaaaaa", exact_quote: quoted };
const passage = { user_id: owner, analysis_id: analysisId, id: "p1-aaaaaaaa", heading: "Retention",
  body: quoted, source_url: "https://example.com/privacy" };

function setup(links: unknown[], passages: unknown[]) {
  mocks.from.mockImplementation((name: string) => {
    const data = name === "policy_finding_passages" ? links : passages;
    const query = { select: vi.fn(), eq: vi.fn(), then: (resolve: (value: { data: unknown[]; error: null }) => void) => resolve({ data, error: null }) };
    query.select.mockReturnValue(query); query.eq.mockReturnValue(query);
    return query;
  });
  mocks.client.mockResolvedValue({ from: mocks.from });
}

describe("durable policy citation mapping", () => {
  it("retrieves exact quotes and supporting full passages for one owner and analysis", async () => {
    setup([link], [passage]);
    const result = await listPolicyCitations(await createSupabaseServerClient(), owner, analysisId);
    expect(result).toEqual([{ findingId, passageId: "p1-aaaaaaaa", quote: quoted,
      heading: "Retention", text: quoted, sourceUrl: "https://example.com/privacy" }]);
    expect(mocks.from).toHaveBeenCalledWith("policy_finding_passages");
    expect(mocks.from).toHaveBeenCalledWith("policy_passages");
  });
  it("rejects cross-owner and ungrounded persisted citations", async () => {
    setup([{ ...link, user_id: crypto.randomUUID() }], [passage]);
    await expect(listPolicyCitations(await createSupabaseServerClient(), owner, analysisId)).rejects.toThrow("owner");
    setup([link], [{ ...passage, body: "Unrelated passage" }]);
    await expect(listPolicyCitations(await createSupabaseServerClient(), owner, analysisId)).rejects.toThrow("Ungrounded");
  });
});
