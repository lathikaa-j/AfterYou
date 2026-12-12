import { Id, Preferences, PreferencesPatch } from "@/lib/contracts";
import type { z } from "zod";

type Patch = z.infer<typeof PreferencesPatch>;
type Values = Pick<Preferences, keyof Patch>;

const defaults = (): Values => ({
  allowExternalAi: false,
  redactBeforeAi: true,
  notifyOnResponse: true,
  protectedServiceIds: [],
});

export interface PreferencesRepository {
  readForOwner(userId: string): Promise<Preferences | null>;
  canAccessServices(userId: string, ids: readonly string[]): Promise<boolean>;
  // Atomically merge only the supplied fields, using initial values for a new row.
  // Recheck service ownership within the write or via same-owner foreign keys.
  patchForOwner(userId: string, patch: Patch, initial: Values, updatedAt: string): Promise<Preferences>;
}

export class PreferencesError extends Error {
  constructor(public readonly code: "UNAUTHORISED" | "VALIDATION" | "INTERNAL", message: string) {
    super(message);
  }
}

const editable = new Set(Object.keys(defaults()));

function parsePatch(input: unknown): Patch {
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).some(key => !editable.has(key))) {
    throw new PreferencesError("VALIDATION", "Only editable preferences can be updated.");
  }
  const parsed = PreferencesPatch.safeParse(input);
  if (!parsed.success || Object.values(parsed.data).some(value => value === undefined)) {
    throw new PreferencesError("VALIDATION", "Provide at least one valid preference change.");
  }
  const patch = parsed.data;
  return patch.protectedServiceIds === undefined ? patch : {
    ...patch,
    protectedServiceIds: [...new Set(patch.protectedServiceIds.map(id => id.toLowerCase()))],
  };
}

export function createPreferencesService(
  repository: PreferencesRepository,
  getVerifiedUserId: () => Promise<string | null>,
  now: () => Date = () => new Date(),
) {
  async function forOwner<T>(run: (userId: string) => Promise<T>): Promise<T> {
    try {
      const identity = Id.safeParse(await getVerifiedUserId());
      if (!identity.success) throw new PreferencesError("UNAUTHORISED", "Sign in to manage privacy preferences.");
      return await run(identity.data);
    } catch (error) {
      if (error instanceof PreferencesError) throw error;
      throw new PreferencesError("INTERNAL", "Privacy preferences are temporarily unavailable.");
    }
  }

  function response(userId: string, data: unknown): Preferences {
    const parsed = Preferences.safeParse(data);
    if (!parsed.success || parsed.data.userId !== userId) {
      throw new PreferencesError("INTERNAL", "Privacy preferences are temporarily unavailable.");
    }
    return parsed.data;
  }

  return {
    load: () => forOwner(async userId => {
      const saved = await repository.readForOwner(userId);
      return response(userId, saved ?? { ...defaults(), userId, updatedAt: now().toISOString() });
    }),
    update: (input: unknown) => forOwner(async userId => {
      const patch = parsePatch(input);
      if (patch.protectedServiceIds?.length && !await repository.canAccessServices(userId, patch.protectedServiceIds)) {
        throw new PreferencesError("VALIDATION", "Choose only services you can access.");
      }
      return response(userId, await repository.patchForOwner(userId, patch, defaults(), now().toISOString()));
    }),
  };
}
