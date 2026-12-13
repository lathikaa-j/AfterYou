import "server-only";
import { isAgentPilotOwner } from "./pilot";

// Turn on only after the fingerprint, jobs, import and Discovery migrations,
// writer configuration, AI consent policy, and hosted owner/rollback checks pass.
export function isProductionDiscoveryReady(owner: string): boolean {
  return process.env.AFTERYOU_ENABLE_DISCOVERY === "true" && isAgentPilotOwner(owner);
}
