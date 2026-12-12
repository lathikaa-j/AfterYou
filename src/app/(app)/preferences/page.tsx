import { PreferencesForm } from "@/components/preferences/preferences-form";
import { requirePreferencesPageAccess } from "@/lib/server/preferences/page-access";

export default async function PreferencesPage() {
  await requirePreferencesPageAccess();
  return <PreferencesForm />;
}
