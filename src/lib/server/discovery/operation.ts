import "server-only";
import { createHash, randomUUID } from "node:crypto";
import type { Evidence } from "@/lib/contracts";
import { DISCOVERY_PROMPT_VERSION } from "@/lib/agents/discovery/prompt";

export const DISCOVERY_ANALYSIS_VERSION = "discovery-analysis-v1";
export function prepareDiscoveryOperation(owner: string, evidence: Evidence[]) {
  const selected = [...evidence].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const serial = JSON.stringify(["afteryou.discovery.operation.v1", DISCOVERY_ANALYSIS_VERSION,
    DISCOVERY_PROMPT_VERSION, owner.toLowerCase(), selected.map(item => [item.id, item.sourceType,
      item.sourceLabel, item.observedAt, item.excerpt, item.synthetic])]);
  const bytes = createHash("sha256").update(serial).digest();
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.subarray(0, 16).toString("hex");
  const jobId = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  return { jobId, claimId: randomUUID(), selected };
}
