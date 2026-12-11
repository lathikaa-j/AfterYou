# Shared AI provider

`src/lib/ai/provider.ts` defines the unchanged `AiProvider.generate` interface and `MockAiProvider`. Thulasi Ram maintains the Groq implementation in `src/lib/server/ai/groq/`; a Next server-only marker prevents importing the provider into a Client Component. Both feature slices use the same lazy provider factory. Production feature prompts, evidence redaction, consent, authorization, deterministic decisions and persistence remain the feature owner's responsibility. This adapter performs no external privacy action.

## Server-side use

```ts
import { z } from "zod";
import { getGroqAiProvider } from "@/lib/server/ai/groq";
import { AiProviderError, MockAiProvider } from "@/lib/ai/provider";

const output = z.object({ finding: z.string(), uncertain: z.boolean() });
const request = { task: "fast" as const, prompt: "Classify this synthetic example", schema: output };
try {
  const value = await getGroqAiProvider().generate(request);
  // Validate evidence references and apply feature-specific rules before storing value.
  void value;
} catch (error) {
  if (error instanceof AiProviderError) {
    // Handle error.code: CONFIGURATION, TIMEOUT, CANCELLED, RATE_LIMIT,
    // INVALID_OUTPUT or UNAVAILABLE. Do not surface raw provider details.
  }
}
const offline = new MockAiProvider({ finding: "Synthetic", uncertain: true });
await offline.generate(request);
```

Use `task: "reasoning"` for complex analysis. An optional `model` override is restricted to `openai/gpt-oss-20b` or `openai/gpt-oss-120b`. `GROQ_API_KEY` is read only in server code; `GROQ_FAST_MODEL` and `GROQ_REASONING_MODEL` select those models, defaulting to 20B and 120B respectively. The key stays in private `.env.local` or deployment settings. The SDK is configured with `maxRetries: 0`; the provider owns all retry behavior. Routine tests inject a transport or use `MockAiProvider`, with no live calls.

## Behavior and limits

The adapter converts compatible Zod 4 object schemas to strict Groq JSON Schema, requires all properties and closed objects, supports nested objects, arrays, enums and nullable fields, and rejects optional fields, custom refinements, unsupported JSON Schema keywords and unrepresentable shapes before sending. It always validates parsed JSON against the original Zod schema. A caller should use required nullable fields where a value may be absent. The provider does not silently downgrade to best-effort JSON or fabricate success.

A fixed system message says imported evidence is untrusted; the existing interface has one `prompt` string, so feature code must clearly separate instructions from evidence, obtain consent, redact personal content and validate references. Prompt length is capped at 40,000 characters, completion tokens at 4,096, and returned content at 100,000 characters. These are implementation bounds, not provider quota guarantees.

Default request timeout is 15 seconds (maximum 60 seconds), covering queueing, transport and retries. The SDK receives an abort signal, and the provider also settles the caller promptly if a transport ignores it. Default retries are two (maximum three). HTTP 429 honors SDK response-header objects or `Headers.get()`, parsing `Retry-After` seconds or HTTP date and `retry-after-ms` milliseconds within the deadline; 5xx and network failures get bounded backoff. Authentication, request validation, unsupported schema and invalid output are not retried. User cancellation and timeout map to distinct `AiProviderError` codes. Error messages are sanitized; prompts, keys and raw provider responses are not logged. Groq SDK 0.37.0 can log request options and headers when `DEBUG=true`; the provider refuses requests in that mode.

One in-process semaphore limits concurrent calls to two across provider instances in a single server process. This is **not** an account-wide or distributed rate limiter across serverless instances. Both developers share Groq usage limits, so feature callers must keep batches small and avoid unnecessary calls. Model allocation (20B for simpler extraction/classification, 120B for complex reasoning) needs evaluation. No live smoke call was made for T1.

References: [Groq structured outputs](https://console.groq.com/docs/structured-outputs), [Groq rate limits](https://console.groq.com/docs/rate-limits), [Zod JSON Schema](https://zod.dev/json-schema), [security](security.md), [architecture](architecture.md).
