import { contractRequest } from "@/lib/client/api";
import { PreferencesPatch, routes, type Preferences, type Service } from "@/lib/contracts";

export function changedPreferences(saved: Preferences, draft: Preferences) {
  const patch = {
    ...(saved.allowExternalAi !== draft.allowExternalAi && { allowExternalAi: draft.allowExternalAi }),
    ...(saved.redactBeforeAi !== draft.redactBeforeAi && { redactBeforeAi: draft.redactBeforeAi }),
    ...(saved.notifyOnResponse !== draft.notifyOnResponse && { notifyOnResponse: draft.notifyOnResponse }),
  };
  const before = new Set(saved.protectedServiceIds);
  const after = new Set(draft.protectedServiceIds);
  if (after.size !== before.size || [...after].some(id => !before.has(id))) {
    return { ...patch, protectedServiceIds: [...after] };
  }
  return patch;
}

export function setServiceProtection(ids: string[], id: string, enabled: boolean): string[] {
  return enabled ? [...new Set([...ids, id])] : ids.filter(value => value !== id);
}

export const loadPreferences = () => contractRequest("preferences");

// contractRequest exposes the envelope message. MSW and shared auth use different messages.
export function isPreferencesAuthError(error: unknown) {
  return error instanceof Error &&
    (error.message === "UNAUTHORISED" || error.message === "Authentication required");
}

export async function savePreferences(saved: Preferences, draft: Preferences) {
  const patch = changedPreferences(saved, draft);
  if (Object.keys(patch).length === 0) return null;
  return contractRequest("updatePreferences", { body: PreferencesPatch.parse(patch) });
}

export async function loadServices(cancelled: () => boolean = () => false): Promise<Service[]> {
  const services = new Map<string, Service>();
  const seen = new Set<string>();
  let path = routes.services.path + "?limit=100";
  while (!cancelled()) {
    const { items, page } = await contractRequest("services", { path });
    for (const item of items) services.set(item.id, item);
    if (!page.hasMore) break;
    if (!page.cursor || seen.has(page.cursor)) throw new Error("Invalid service pagination");
    seen.add(page.cursor);
    path = routes.services.path + "?limit=100&cursor=" + encodeURIComponent(page.cursor);
  }
  return [...services.values()];
}
