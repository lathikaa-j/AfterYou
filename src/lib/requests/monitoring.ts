import { z } from "zod";
import { envelope, PrivacyRequest, ResponseInput, Timestamp, type ResponseAnalysis } from "@/lib/contracts";

export const SubmissionInput = z.strictObject({ confirmed: z.literal(true), submittedAt: Timestamp });
export const CompanyResponseInput = ResponseInput.strict().refine(({ body }) =>
  normalizeResponse(body).length > 0 && !/[\u0000\ud800-\udfff]/u.test(body));

const outcome = z.enum(["ACKNOWLEDGEMENT", "MORE_INFORMATION", "PARTIAL", "CLAIMED_COMPLETION", "REJECTION", "AMBIGUOUS", "FOLLOW_UP"]);
export const ResponseAssessment = z.strictObject({ outcome, excerpt: z.string().max(160).nullable() });
export const Monitoring = z.strictObject({
  request: PrivacyRequest,
  submission: z.strictObject({ source: z.literal("USER_REPORTED"), submittedAt: Timestamp, recordedAt: Timestamp }).nullable(),
  latestResponse: ResponseAssessment.extend({
    source: z.literal("USER_DECLARED"), receivedAt: Timestamp, recordedAt: Timestamp,
  }).nullable(),
});
export const MonitoringResponse = envelope(Monitoring);
export type Monitoring = z.infer<typeof Monitoring>;
export type ResponseAssessment = z.infer<typeof ResponseAssessment>;

export const SUBMISSION_DETAIL = "User reported submitting this request independently. Submission is unverified.";
export const RESPONSE_DETAIL = "User pasted a company response. Source and outcome are unverified.";

type Outcome = z.infer<typeof outcome>;
const descriptions = {
  ACKNOWLEDGEMENT: ["ACKNOWLEDGED", "ACKNOWLEDGEMENT", "Acknowledgement", "The message acknowledges receipt.", "Keep the acknowledgement and check for a later substantive reply."],
  MORE_INFORMATION: ["UNRESOLVED", "UNRESOLVED", "More information requested", "The message asks for more information.", "Verify the source and review what is necessary before sharing any information."],
  PARTIAL: ["PARTIAL", "PARTIAL", "Partial resolution", "The message claims only part of the request was completed.", "Review what the company says remains outstanding."],
  CLAIMED_COMPLETION: ["COMPANY_CONFIRMED", "COMPANY_CONFIRMED", "Company-claimed completion", "The message states that the company carried out the approved action.", "Review the scope of the statement and keep a copy if it addresses your request."],
  REJECTION: ["FAILED", "UNRESOLVED", "Rejection", "The message states that the company declined the request.", "Review the reasons and decide whether to seek clarification."],
  AMBIGUOUS: ["UNRESOLVED", "UNRESOLVED", "Ambiguous response", "The pasted text does not establish a clear outcome.", "Review the complete message and verify its source before deciding what to do next."],
  FOLLOW_UP: ["UNRESOLVED", "UNRESOLVED", "Follow-up needed", "The message says that review is still underway.", "Keep the reply and decide later whether to follow up."],
} as const satisfies Record<Outcome, [PrivacyRequest["status"], ResponseAnalysis["classification"], string, string, string]>;

export const RESPONSE_LIMITATION = "Source and outcome are user-declared and unverified. AfterYou cannot verify what the company did.";

export function describeAssessment(assessment: ResponseAssessment) {
  const [status, classification, label, explanation, next] = descriptions[assessment.outcome];
  return { status, classification, label, explanation, next };
}

export function normalizeResponse(body: string) {
  return body.replace(/\r\n?/g, "\n").replace(/^[ \t\n]+|[ \t\n]+$/g, "");
}

// Only isolated, recognized statements are assessed. Mixed, quoted, or directive text stays ambiguous.
export function assessResponse(body: string, action: PrivacyRequest["action"]): ResponseAssessment {
  const excerpt = normalizeResponse(body);
  // Match PostgreSQL lower(content collate "C") for the ASCII statement allowlist.
  const phrase = excerpt.replace(/[A-Z]/g, char => char.toLowerCase()).replace(/[.!]$/, "");
  let assessed: Outcome = "AMBIGUOUS";
  if (["we received your request", "we have received your request", "we acknowledge receipt of your request"].includes(phrase)) assessed = "ACKNOWLEDGEMENT";
  else if (["we need more information to process your request", "please provide more information to process your request"].includes(phrase)) assessed = "MORE_INFORMATION";
  else if (phrase === "we completed part of your request") assessed = "PARTIAL";
  else if (phrase === "we cannot fulfill your request" || phrase === "we have rejected your request") assessed = "REJECTION";
  else if (phrase === "your request is still under review") assessed = "FOLLOW_UP";
  else if ((action === "ERASURE" && phrase === "we have deleted all of your personal data") ||
      (action === "DELETE_ACCOUNT" && phrase === "we have closed your account")) assessed = "CLAIMED_COMPLETION";
  return { outcome: assessed, excerpt: assessed === "AMBIGUOUS" ? null : excerpt };
}

export function toResponseAnalysis(requestId: string, assessment: ResponseAssessment): ResponseAnalysis {
  const { classification, explanation, next } = describeAssessment(assessment);
  return {
    requestId, classification, evidenceIds: [], job: null,
    explanation: [explanation, assessment.excerpt ? 'Excerpt: "' + assessment.excerpt + '"' : "", RESPONSE_LIMITATION, next]
      .filter(Boolean).join(" "),
  };
}
