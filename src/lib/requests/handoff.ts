import { ExecuteInput, PrivacyRequest } from "@/lib/contracts";

export const HANDOFF_DETAIL = "User confirmed preparation for manual handoff. Request remains unsent.";
export const HandoffInput = ExecuteInput.strict().refine(
  ({ idempotencyKey }) => !/[\u0000-\u001f\u007f-\u009f\ud800-\udfff]/u.test(idempotencyKey),
);

export function readHandoffVersion(ifMatch: string | null) {
  const match = /^"([1-9]\d{0,9})"$/.exec(ifMatch ?? "");
  const version = Number(match?.[1]);
  return version <= 2_147_483_647 ? version : null;
}

export const handoffKey = (id: string, version: number) => "handoff:" + id + ":" + version;

export function isHandoffReceipt(request: PrivacyRequest, id: string, key: string, simulated: boolean) {
  return request.id === id && request.idempotencyKey === key && request.action !== "NONE" &&
    request.status === "PREPARED" && request.submittedAt === null && request.confirmedAt === null &&
    request.timeline.every(event => event.status === "PREPARED" && event.simulated === simulated) &&
    request.timeline.some(event => event.detail === HANDOFF_DETAIL);
}
