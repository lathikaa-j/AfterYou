import { AiProviderError } from "@/lib/ai/provider";
export const groqModels = {
  reasoning: "openai/gpt-oss-120b",
  fast: "openai/gpt-oss-20b",
} as const;

const supportedModels = new Set<string>(Object.values(groqModels));

export function resolveGroqModel(task: "reasoning" | "fast", override?: string): string {
  if (task !== "reasoning" && task !== "fast") throw new AiProviderError("CONFIGURATION", "AI task is not supported");
  const configured = task === "reasoning" ? process.env.GROQ_REASONING_MODEL : process.env.GROQ_FAST_MODEL;
  const model = override ?? (configured || groqModels[task]);
  if (!supportedModels.has(model)) throw new AiProviderError("CONFIGURATION", "AI model is not supported");
  return model;
}

export function requireGroqKey(): string {
  const key = process.env.GROQ_API_KEY;
  if (!key || !/^gsk_[A-Za-z0-9_-]{16,}$/.test(key)) {
    throw new AiProviderError("CONFIGURATION", "AI provider is not configured");
  }
  return key;
}
