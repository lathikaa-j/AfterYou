import { z } from "zod";
const config = z.object({
  url: z.string().url(),
  anonKey: z.string().min(1),
});
export function requireSupabaseConfig() {
  const parsed = config.safeParse({ url: process.env.NEXT_PUBLIC_SUPABASE_URL, anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY });
  if (!parsed.success) throw new Error("Supabase is not configured");
  return parsed.data;
}
