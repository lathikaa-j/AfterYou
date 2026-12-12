import { z } from "zod";
import { envelope, Id, PrivacyAction, Timestamp } from "@/lib/contracts";

export const DRAFT_SUBJECT_MAX = 160;
export const DRAFT_BODY_MAX = 6000;
const version = z.number().int().min(0).max(2_147_483_647);

export const DraftContent = z.strictObject({
  subject: z.string().max(DRAFT_SUBJECT_MAX)
    .refine(value => value.trim().length > 0 && !/[\u0000-\u001f\u007f-\u009f\ud800-\udfff]/u.test(value)),
  body: z.string().max(DRAFT_BODY_MAX)
    .refine(value => value.trim().length > 0 && !/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\ud800-\udfff]/u.test(value)),
});

export const SaveRequestDraft = DraftContent.extend({ expectedVersion: version });
export const SavedRequestDraft = DraftContent.extend({ version: version.min(1) });
export const DraftApproval = z.strictObject({
  requestId: Id,
  serviceId: Id,
  serviceName: z.string(),
  action: PrivacyAction.exclude(["NONE"]),
  rationale: z.string(),
  evidenceIds: z.array(Id),
  preparedAt: Timestamp,
  status: z.literal("PREPARED"),
});
export const RequestDraft = z.strictObject({ approval: DraftApproval, draft: SavedRequestDraft.nullable() });
export const RequestDraftResponse = envelope(RequestDraft);

export type DraftContent = z.infer<typeof DraftContent>;
export type DraftApproval = z.infer<typeof DraftApproval>;
export type RequestDraft = z.infer<typeof RequestDraft>;
export type SaveRequestDraft = z.infer<typeof SaveRequestDraft>;
export type SavedRequestDraft = z.infer<typeof SavedRequestDraft>;
