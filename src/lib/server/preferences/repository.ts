import "server-only";
import { Preferences } from "@/lib/contracts";
import type { createSupabaseServerClient } from "@/lib/server/supabase/server";
import { PreferencesError, type PreferencesRepository } from "./service";

type Client = Awaited<ReturnType<typeof createSupabaseServerClient>>;

export function createSupabasePreferencesRepository(client: Client, signal?: AbortSignal): PreferencesRepository {
  return {
    async readForOwner() {
      const request = client.rpc("read_my_privacy_preferences");
      const { data, error } = await (signal ? request.abortSignal(signal) : request);
      if (error) throw error;
      return data === null ? null : Preferences.parse(data);
    },
    async canAccessServices(userId, ids) {
      // Bound each URL and result set independently of the service listing cap.
      const uniqueIds = [...new Set(ids.map(id => id.toLowerCase()))];
      for (let offset = 0; offset < uniqueIds.length; offset += 100) {
        const batch = uniqueIds.slice(offset, offset + 100);
        const { data, error } = await client.from("services").select("id")
          .eq("user_id", userId).in("id", batch);
        if (error) throw error;
        const visible = new Set(data.map(row => row.id));
        if (batch.some(id => !visible.has(id))) return false;
      }
      return true;
    },
    async patchForOwner(_userId, patch) {
      // The database derives the owner and timestamp, and saves both tables in one call.
      const { data, error } = await client.rpc("patch_my_privacy_preferences", { patch });
      if (error?.code === "22023" || error?.code === "22P02" || error?.code === "23503") {
        throw new PreferencesError("VALIDATION", "The preferences or selected services are no longer valid.");
      }
      if (error) throw error;
      return Preferences.parse(data);
    },
  };
}
