import { createHash, randomUUID } from "node:crypto";
import { POLICY_PROMPT_VERSION } from "@/lib/agents/policy";

export const POLICY_FRESHNESS_MS = 24 * 60 * 60 * 1000;
export const POLICY_OPERATION_VERSION = "policy-analysis-v1";

export function preparePolicyOperation(owner: string, serviceId: string, url: string, evidenceId: string, at = new Date()) {
  const bucket = Math.floor(at.valueOf() / POLICY_FRESHNESS_MS);
  const serial = JSON.stringify(["afteryou.policy.operation.v1", POLICY_OPERATION_VERSION, POLICY_PROMPT_VERSION,
    owner.toLowerCase(), serviceId.toLowerCase(), url, evidenceId.toLowerCase(), bucket]);
  const bytes = createHash("sha256").update(serial).digest();
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.subarray(0, 16).toString("hex");
  return { jobId: `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`,
    claimId: randomUUID(), bucket };
}
