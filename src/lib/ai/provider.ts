import type { z } from "zod";

export type AiTask = "reasoning" | "fast";
export type AiErrorCode = "CONFIGURATION" | "TIMEOUT" | "CANCELLED" | "RATE_LIMIT" | "INVALID_OUTPUT" | "UNAVAILABLE";
export class AiProviderError extends Error {
  constructor(public readonly code: AiErrorCode, message: string, public readonly retryable = false) { super(message); }
}
export interface AiRequest<T> {
  task: AiTask;
  prompt: string;
  schema: z.ZodType<T>;
  model?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  maxRetries?: number;
}
export interface AiProvider { generate<T>(request: AiRequest<T>): Promise<T>; }
export class MockAiProvider implements AiProvider {
  constructor(private readonly output: unknown) {}
  async generate<T>(request: AiRequest<T>): Promise<T> {
    if (request.signal?.aborted) throw new AiProviderError("CANCELLED", "AI request cancelled");
    const parsed = request.schema.safeParse(this.output);
    if (!parsed.success) throw new AiProviderError("INVALID_OUTPUT", "AI output failed schema validation");
    return parsed.data;
  }
}
