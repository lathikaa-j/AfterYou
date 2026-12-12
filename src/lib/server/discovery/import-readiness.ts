import "server-only";

// Enable only after the fingerprint, jobs, and atomic import migrations and
// the owner-scoped hosted transaction checks have been jointly verified.
export function isProductionEvidenceImportReady(): boolean {
  return false;
}
