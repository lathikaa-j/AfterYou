import { RequestDraftResponse, SaveRequestDraft } from "@/lib/requests/draft-contract";

export class DraftRequestError extends Error {
  constructor(public readonly status: number) {
    super("The request draft operation did not complete.");
  }
}

export async function fetchRequestDraft(id: string, input?: SaveRequestDraft, signal?: AbortSignal) {
  const response = await fetch(`/api/requests/${encodeURIComponent(id)}/draft`, input ? {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(SaveRequestDraft.parse(input)),
    cache: "no-store",
  } : { cache: "no-store", signal });
  if (!response.ok) throw new DraftRequestError(response.status);
  const { data } = RequestDraftResponse.parse(await response.json());
  if (data.approval.requestId !== id.toLowerCase()) throw new Error("Unexpected request");
  return data;
}
