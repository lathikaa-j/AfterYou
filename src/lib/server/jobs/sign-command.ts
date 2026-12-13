import "server-only";
import { createHmac } from "node:crypto";

export function signJobCommand(scope: "afteryou.agent_jobs.v1" | "afteryou.recommendation_jobs.v1" | "afteryou.evidence_import.v1" | "afteryou.discovery_jobs.v1" | "afteryou.policy_jobs.v1" | "afteryou.request_writes.v1", owner: string, command: object) {
  const key = process.env.AFTERYOU_JOB_WRITER_KEY;
  if (!key || !/^[a-f0-9]{64}$/.test(key)) return null;
  const payload = JSON.stringify({ ...command, scope, owner, expires: Math.floor(Date.now() / 1000) + 30 });
  return { p_payload: payload, p_signature: createHmac("sha256", Buffer.from(key, "hex")).update(payload).digest("hex") };
}
