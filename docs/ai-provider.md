# AI provider

`AiProvider.generate` accepts reasoning or fast tasks, schema, optional model, timeout, abort signal and bounded retry count. `MockAiProvider` supports tests for both full-stack feature slices. Groq key access is server-side in `src/lib/server/ai/config.ts`; missing key raises a sanitized configuration error. Thulasi Ram owns the common Groq adapter and reusable orchestration utilities; both developers review changes to the provider-independent interface.

Both developers will use the same Groq API key, so their activity shares the applicable account limits. Keep the key only in separate local `.env.local` files and deployment settings. Frontend development should stay in mock mode. The later backend adapter should bound retries, honor `Retry-After`, limit concurrent calls, use small input batches, cache suitable results, and validate every response before use. Do not send real personal information to Groq during this phase.

Groq documents `openai/gpt-oss-120b` and `openai/gpt-oss-20b` as supported, each with a 131,072 token context and 65,536 maximum output tokens. The models support text input/output, JSON object and schema modes, reasoning and tool use; parallel tool use is listed as unsupported. The published free-plan table currently lists 30 RPM, 1,000 RPD, 8,000 TPM and 200,000 TPD for each. Account-specific limits and availability may differ; check the Groq limits page before deployment. Handle 429 and `retry-after`, bounded backoff, timeout, cancellation, malformed output and provider errors without logging secrets or private prompt data.

Sources: https://console.groq.com/docs/models ; https://console.groq.com/docs/rate-limits ; https://console.groq.com/docs/tool-use/overview ; https://console.groq.com/docs/api-reference
