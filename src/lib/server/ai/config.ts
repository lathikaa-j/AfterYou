import { AiProviderError } from "@/lib/ai/provider";
export const groqModels = {
  reasoning: process.env.GROQ_REASONING_MODEL || "openai/gpt-oss-120b",
  fast: process.env.GROQ_FAST_MODEL || "openai/gpt-oss-20b",
};
export function requireGroqKey(): string {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new AiProviderError("CONFIGURATION", "AI provider is not configured");
  return key;
}
