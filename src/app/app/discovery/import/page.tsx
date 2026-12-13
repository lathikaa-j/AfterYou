import { redirect } from "next/navigation";
import { getVerifiedUser } from "@/lib/server/auth";
import { EvidenceImportForm } from "@/components/discovery/evidence-import-form";
import { isMockApiEnabled } from "@/lib/client/config";
export default async function ImportPage() {
  if (!isMockApiEnabled() && !await getVerifiedUser()) redirect("/login");
  return <main className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6"><header className="ay-masthead"><p className="ay-eyebrow">Start with a source</p><h1>Import evidence</h1><p>Imported records are clues, not proof of an active account or current retention.</p></header><EvidenceImportForm /></main>;
}
