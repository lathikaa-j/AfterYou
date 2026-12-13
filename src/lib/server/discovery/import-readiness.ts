import "server-only";
import { isAgentPilotOwner } from "./pilot";

// Enable only after the fingerprint, jobs, and atomic import migrations and
// the owner-scoped hosted transaction checks have been jointly verified.
export function isProductionEvidenceImportReady(owner: string): boolean {
  return process.env.AFTERYOU_ENABLE_EVIDENCE_IMPORT === "true" && isAgentPilotOwner(owner);
}
