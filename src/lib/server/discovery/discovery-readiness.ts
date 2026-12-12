import "server-only";

// Turn on only after the fingerprint, jobs, import and Discovery migrations,
// writer configuration, AI consent policy, and hosted owner/rollback checks pass.
export function isProductionDiscoveryReady(): boolean {
  return false;
}
