import { afterEach, expect, it, vi } from "vitest";
import { requireGroqKey } from "../../src/lib/server/ai/config";
import { isMockApiEnabled } from "../../src/lib/client/config";
import { requireSupabaseConfig } from "../../src/lib/server/supabase/config";
afterEach(() => vi.unstubAllEnvs());
it("fails safely when Groq key is missing", () => { vi.stubEnv("GROQ_API_KEY", ""); expect(() => requireGroqKey()).toThrow("AI provider is not configured"); });
it("prohibits production mock mode", () => { vi.stubEnv("NEXT_PUBLIC_USE_MOCK_API", "true"); vi.stubEnv("NODE_ENV", "production"); expect(() => isMockApiEnabled()).toThrow("Mock API is disabled in production"); });
it("allows development mock mode without credentials", () => { vi.stubEnv("NEXT_PUBLIC_USE_MOCK_API", "true"); vi.stubEnv("NODE_ENV", "development"); vi.stubEnv("GROQ_API_KEY", ""); expect(isMockApiEnabled()).toBe(true); });
it("fails safely when live Supabase config is missing", () => { vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", ""); vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", ""); expect(() => requireSupabaseConfig()).toThrow("Supabase is not configured"); });
