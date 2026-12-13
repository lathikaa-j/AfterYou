import "server-only";
import { errorEnvelope, Id, routes } from "@/lib/contracts";
import {
  assessResponse, CompanyResponseInput, describeAssessment, Monitoring, MonitoringResponse, ResponseAssessment, SubmissionInput, toResponseAnalysis,
} from "@/lib/requests/monitoring";
import { getVerifiedUser, unauthorisedResponse } from "@/lib/server/auth";
import { readBoundedJson } from "@/lib/server/http/read-json";
import { createSupabaseServerClient } from "@/lib/server/supabase/server";
import { requireRequestWriteProof } from "@/lib/server/requests/write-proof";

const headers = { "Cache-Control": "private, no-store" };
const meta = () => ({ requestId: crypto.randomUUID(), simulated: false });
const errors = {
  400: { code: "VALIDATION", message: "Enter a valid statement and event time." },
  404: { code: "NOT_FOUND", message: "No approved request was found." },
  409: { code: "CONFLICT", message: "This declaration or response conflicts with the current request record." },
  503: { code: "INTERNAL", message: "Request monitoring is currently unavailable." },
} as const;
const failure = (status: keyof typeof errors) => Response.json(errorEnvelope.parse({
  data: null, error: errors[status], meta: meta(),
}), { status, headers });
const ownedRecord = Monitoring.extend({ owner: Id, assessment: ResponseAssessment.optional() });
type Operation = "read" | "submit" | "response";

export function areMonitoringWritesEnabled() {
  return process.env.AFTERYOU_ENABLE_REQUEST_MONITORING === "true";
}

export async function serveRequestMonitoring(request: Request, id: string, operation: Operation) {
  try {
    const user = await getVerifiedUser();
    if (!user) {
      const response = unauthorisedResponse();
      response.headers.set("Cache-Control", headers["Cache-Control"]);
      return response;
    }
    if (!Id.safeParse(id).success) return failure(404);
    if (operation !== "read" && !areMonitoringWritesEnabled()) return failure(503);
    const requestId = id.toLowerCase();
    const client = await createSupabaseServerClient();
    let responseBody: string | undefined;
    let result;
    if (operation === "read") {
      result = await client.rpc("read_my_request_monitoring", { p_id: requestId });
    } else {
      const mediaType = request.headers.get("Content-Type")?.split(";", 1)[0]?.trim().toLowerCase();
      if (mediaType !== "application/json" || request.headers.get("Sec-Fetch-Site") === "cross-site") return failure(400);
      const body = await readBoundedJson(request, operation === "submit" ? 1024 : 310_000).catch(() => null);
      if (operation === "submit") {
        const input = SubmissionInput.safeParse(body);
        if (!input.success) return failure(400);
        result = await client.rpc("mutate_my_request_with_proof",
          requireRequestWriteProof(user.id, { operation: "declare-submission", id: requestId, ...input.data }));
      } else {
        const input = CompanyResponseInput.safeParse(body);
        if (!input.success) return failure(400);
        responseBody = input.data.body;
        result = await client.rpc("mutate_my_request_with_proof",
          requireRequestWriteProof(user.id, { operation: "import-response", id: requestId, ...input.data }));
      }
    }
    const { data, error } = result;
    if (error?.code === "PT404") return failure(404);
    if (error?.code === "PT409") return failure(409);
    if (error?.code === "22023" || error?.code === "23514") return failure(400);
    if (error) return failure(503);
    if (operation === "read" && data === null) return failure(404);
    const parsed = ownedRecord.safeParse(data);
    if (!parsed.success || parsed.data.owner !== user.id || parsed.data.request.id !== requestId) return failure(503);
    const { assessment, request: privacyRequest, submission, latestResponse } = parsed.data;
    const record = { request: privacyRequest, submission, latestResponse };
    const expectedStatus = record.latestResponse ? describeAssessment(record.latestResponse).status : record.submission ? "SUBMITTED" : "PREPARED";
    if (record.request.status !== expectedStatus || record.request.submittedAt !== (record.submission?.submittedAt ?? null) ||
        record.request.confirmedAt !== null || record.request.timeline.some(event => event.simulated) ||
        (!record.submission && (operation !== "read" || record.latestResponse))) return failure(503);
    if (latestResponse && latestResponse.outcome !== "AMBIGUOUS" &&
        (!latestResponse.excerpt || assessResponse(latestResponse.excerpt, privacyRequest.action).outcome !== latestResponse.outcome)) {
      return failure(503);
    }
    if (latestResponse?.outcome === "AMBIGUOUS" && latestResponse.excerpt !== null) return failure(503);
    if (operation === "response" && responseBody !== undefined) {
      const expectedAssessment = assessResponse(responseBody, privacyRequest.action);
      if (!assessment || !record.latestResponse || assessment.outcome !== expectedAssessment.outcome ||
          assessment.excerpt !== expectedAssessment.excerpt) return failure(503);
      const data = { analysis: toResponseAnalysis(requestId, assessment), request: record.request };
      return Response.json(routes.response.response.parse({ data, error: null, meta: meta() }), { status: 202, headers });
    }
    return Response.json(MonitoringResponse.parse({ data: record, error: null, meta: meta() }), { headers });
  } catch {
    return failure(503);
  }
}
