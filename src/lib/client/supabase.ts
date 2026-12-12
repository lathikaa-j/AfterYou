import { createBrowserClient } from "@supabase/ssr";
import { requireSupabaseConfig } from "@/lib/server/supabase/config";

export function createSupabaseBrowserClient() {
  const { url, anonKey } = requireSupabaseConfig();
  return createBrowserClient(url, anonKey);
}
