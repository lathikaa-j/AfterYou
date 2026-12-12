import { redirect } from "next/navigation";
import { getVerifiedUser } from "@/lib/server/auth";
import { EvidenceImportForm } from "@/components/discovery/evidence-import-form";
import { isMockApiEnabled } from "@/lib/client/config";
export default async function ImportPage() {
  if (!isMockApiEnabled() && !await getVerifiedUser()) redirect("/login");
  return <main className="mx-auto max-w-2xl p-6"><h1 className="text-2xl font-semibold">Import evidence</h1><p>Imported records are clues, not proof of an active account or current retention.</p><EvidenceImportForm /></main>;
}
