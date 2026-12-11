import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { MockAiProvider } from "../../src/lib/ai/provider";
import { GroqAiProvider, getGroqAiProvider, type GroqTransport } from "../../src/lib/server/ai/groq";

vi.mock("next/dist/compiled/server-only", () => ({}));

const schema = z.object({ answer: z.string() });
const input = { task: "fast" as const, prompt: "Synthetic question", schema };
const result = (content: string | null) => ({ choices: [{ message: { content } }] });
const provider = (transport: GroqTransport) => new GroqAiProvider(transport);
afterEach(() => vi.unstubAllEnvs());

describe("GroqAiProvider", () => {
  it("selects fast and reasoning models with strict output and an allowed override", async () => {
    const send = vi.fn<GroqTransport>(async () => result('{"answer":"ok"}'));
    const groq = provider(send);
    await expect(groq.generate(input)).resolves.toEqual({ answer: "ok" });
    expect(send.mock.calls[0][0].model).toBe("openai/gpt-oss-20b");
    expect(send.mock.calls[0][0].response_format).toMatchObject({ type: "json_schema", json_schema: { strict: true, schema: { required: ["answer"], additionalProperties: false } } });
    expect(send.mock.calls[0][0].messages[0]).toMatchObject({ role: "system" });
    await groq.generate({ ...input, task: "reasoning" });
    expect(send.mock.calls[1][0].model).toBe("openai/gpt-oss-120b");
    await groq.generate({ ...input, model: "openai/gpt-oss-120b" });
    expect(send.mock.calls[2][0].model).toBe("openai/gpt-oss-120b");
    await expect(groq.generate({ ...input, model: "unsupported" })).rejects.toMatchObject({ code: "CONFIGURATION" });
    expect(send).toHaveBeenCalledTimes(3);
  });

  it("accepts nested arrays, enums and nullable values", async () => {
    const nested = z.object({ items: z.array(z.object({ kind: z.enum(["A", "B"]), note: z.string().nullable() })) });
    const send = vi.fn<GroqTransport>(async () => result('{"items":[{"kind":"A","note":null}]}'));
    await expect(provider(send).generate({ ...input, schema: nested })).resolves.toEqual({ items: [{ kind: "A", note: null }] });
    expect(send.mock.calls[0][0].response_format).toMatchObject({ json_schema: { schema: { properties: { items: { items: { required: ["kind", "note"], additionalProperties: false } } } } } });
  });

  it("rejects invalid, malformed and missing model output", async () => {
    for (const content of ['{"answer":1}', "not json", null, ""]) {
      await expect(provider(async () => result(content)).generate(input)).rejects.toMatchObject({ code: "INVALID_OUTPUT" });
    }
    await expect(provider(async () => ({ choices: [] })).generate(input)).rejects.toMatchObject({ code: "INVALID_OUTPUT" });
    await expect(provider(async () => ({ choices: [{ finish_reason: "length", message: { content: '{"answer":"ok"}' } }] })).generate(input)).rejects.toMatchObject({ code: "INVALID_OUTPUT" });
  });

  it("rejects optional and unrepresentable schemas before transport", async () => {
    const send = vi.fn<GroqTransport>(async () => result('{"answer":"ok"}'));
    const groq = provider(send);
    await expect(groq.generate({ ...input, schema: z.object({ answer: z.string().optional() }) })).rejects.toMatchObject({ code: "INVALID_OUTPUT" });
    await expect(groq.generate({ ...input, schema: z.object({ when: z.date() }) })).rejects.toMatchObject({ code: "INVALID_OUTPUT" });
    await expect(groq.generate({ ...input, schema: z.object({ answer: z.string().refine(value => value.length > 2) }) })).rejects.toMatchObject({ code: "INVALID_OUTPUT" });
    expect(send).not.toHaveBeenCalled();
  });

  it("fails safely for missing or invalid configuration", async () => {
    vi.stubEnv("GROQ_API_KEY", "");
    expect(() => new GroqAiProvider()).toThrow("AI provider is not configured");
    vi.stubEnv("GROQ_API_KEY", "invalid-secret");
    expect(() => new GroqAiProvider()).toThrow("AI provider is not configured");
    vi.stubEnv("GROQ_FAST_MODEL", "unknown-model");
    const send = vi.fn<GroqTransport>(async () => result('{"answer":"ok"}'));
    await expect(provider(send).generate(input)).rejects.toMatchObject({ code: "CONFIGURATION" });
    vi.stubEnv("GROQ_FAST_MODEL", "openai/gpt-oss-20b");
    await expect(provider(send).generate({ ...input, maxRetries: 99 })).rejects.toMatchObject({ code: "CONFIGURATION" });
    expect(send).not.toHaveBeenCalled();
  });

  it("normalizes rate limits and bounds retries", async () => {
    const send = vi.fn<GroqTransport>(async () => { throw { status: 429, headers: { get: () => "0" }, message: "private provider data" }; });
    await expect(provider(send).generate({ ...input, maxRetries: 2 })).rejects.toMatchObject({ code: "RATE_LIMIT", retryable: true });
    expect(send).toHaveBeenCalledTimes(3);
  });

  it("uses SDK-style Retry-After seconds before retrying", async () => {
    const send = vi.fn<GroqTransport>()
      .mockRejectedValueOnce({ status: 429, headers: { "retry-after": "0.03" } })
      .mockResolvedValueOnce(result('{"answer":"ok"}'));
    const started = Date.now();
    await expect(provider(send).generate(input)).resolves.toEqual({ answer: "ok" });
    expect(send).toHaveBeenCalledTimes(2);
    expect(Date.now() - started).toBeGreaterThanOrEqual(20);
  });

  it("uses SDK-style retry-after-ms when present", async () => {
    const send = vi.fn<GroqTransport>()
      .mockRejectedValueOnce({ status: 429, headers: { "retry-after-ms": "30", "retry-after": "10" } })
      .mockResolvedValueOnce(result('{"answer":"ok"}'));
    await expect(provider(send).generate({ ...input, timeoutMs: 500 })).resolves.toEqual({ answer: "ok" });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("parses an HTTP-date Retry-After against the deadline", async () => {
    const date = new Date(Date.now() + 5000).toUTCString();
    const send = vi.fn<GroqTransport>(async () => { throw { status: 429, headers: { "retry-after": date } }; });
    await expect(provider(send).generate({ ...input, timeoutMs: 500 })).rejects.toMatchObject({ code: "TIMEOUT" });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("does not retry past the timeout budget in Retry-After", async () => {
    const send = vi.fn<GroqTransport>(async () => { throw { status: 429, headers: { get: (name: string) => name === "retry-after" ? "10" : null } }; });
    await expect(provider(send).generate({ ...input, timeoutMs: 50 })).rejects.toMatchObject({ code: "TIMEOUT" });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("does not retry permanent errors and recovers from a transient error", async () => {
    const permanent = vi.fn<GroqTransport>(async () => { throw { status: 400, message: "private" }; });
    await expect(provider(permanent).generate(input)).rejects.toMatchObject({ code: "INVALID_OUTPUT", retryable: false });
    expect(permanent).toHaveBeenCalledTimes(1);
    const transient = vi.fn<GroqTransport>().mockRejectedValueOnce({ status: 503 }).mockResolvedValueOnce(result('{"answer":"recovered"}'));
    await expect(provider(transient).generate(input)).resolves.toEqual({ answer: "recovered" });
    expect(transient).toHaveBeenCalledTimes(2);
  });

  it("redacts authentication failures and never retries them", async () => {
    const send = vi.fn<GroqTransport>(async () => { throw { status: 401, message: "private key and prompt" }; });
    let caught: unknown;
    try { await provider(send).generate(input); } catch (error) { caught = error; }
    expect(caught).toMatchObject({ code: "CONFIGURATION", retryable: false });
    expect(String(caught)).not.toContain("private key and prompt");
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("refuses SDK debug mode before sending private content", async () => {
    vi.stubEnv("DEBUG", "true");
    const send = vi.fn<GroqTransport>(async () => result('{"answer":"ok"}'));
    await expect(provider(send).generate(input)).rejects.toMatchObject({ code: "CONFIGURATION" });
    expect(send).not.toHaveBeenCalled();
  });

  it("times out an in-flight request", async () => {
    const send: GroqTransport = (_body, signal) => new Promise((_resolve, reject) => {
      signal.addEventListener("abort", () => reject(new Error("transport aborted")), { once: true });
    });
    await expect(provider(send).generate({ ...input, timeoutMs: 20 })).rejects.toMatchObject({ code: "TIMEOUT" });
  });

  it("settles on timeout even if transport ignores abort", async () => {
    const send: GroqTransport = () => new Promise(() => {});
    await expect(provider(send).generate({ ...input, timeoutMs: 20 })).rejects.toMatchObject({ code: "TIMEOUT" });
  });

  it("cancels before and during a request", async () => {
    const before = new AbortController(); before.abort();
    const send = vi.fn<GroqTransport>((_body, signal) => new Promise((_resolve, reject) => {
      signal.addEventListener("abort", () => reject(new Error("transport aborted")), { once: true });
    }));
    const groq = provider(send);
    await expect(groq.generate({ ...input, signal: before.signal })).rejects.toMatchObject({ code: "CANCELLED" });
    expect(send).not.toHaveBeenCalled();
    const during = new AbortController();
    const pending = groq.generate({ ...input, signal: during.signal });
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    during.abort();
    await expect(pending).rejects.toMatchObject({ code: "CANCELLED" });
  });

  it("cancels during Retry-After without another transport call", async () => {
    const controller = new AbortController();
    const send = vi.fn<GroqTransport>(async () => { throw { status: 429, headers: { "retry-after": "10" } }; });
    const pending = provider(send).generate({ ...input, signal: controller.signal });
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    controller.abort();
    await expect(pending).rejects.toMatchObject({ code: "CANCELLED" });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("removes a cancelled queued request and frees capacity", async () => {
    const releases: Array<() => void> = [];
    const held = vi.fn<GroqTransport>(async () => {
      await new Promise<void>(resolve => releases.push(resolve));
      return result('{"answer":"ok"}');
    });
    const groq = provider(held);
    const first = groq.generate(input), second = groq.generate(input);
    await vi.waitFor(() => expect(releases).toHaveLength(2));
    const controller = new AbortController();
    const queued = groq.generate({ ...input, signal: controller.signal });
    controller.abort();
    await expect(queued).rejects.toMatchObject({ code: "CANCELLED" });
    expect(held).toHaveBeenCalledTimes(2);
    releases.splice(0).forEach(release => release());
    await expect(Promise.all([first, second])).resolves.toHaveLength(2);
    await expect(provider(async () => result('{"answer":"free"}')).generate(input)).resolves.toEqual({ answer: "free" });
  });

  it("times out a queued request without consuming a slot", async () => {
    const releases: Array<() => void> = [];
    const held = vi.fn<GroqTransport>(async () => {
      await new Promise<void>(resolve => releases.push(resolve));
      return result('{"answer":"ok"}');
    });
    const groq = provider(held);
    const first = groq.generate(input), second = groq.generate(input);
    await vi.waitFor(() => expect(releases).toHaveLength(2));
    await expect(groq.generate({ ...input, timeoutMs: 20 })).rejects.toMatchObject({ code: "TIMEOUT" });
    expect(held).toHaveBeenCalledTimes(2);
    releases.splice(0).forEach(release => release());
    await expect(Promise.all([first, second])).resolves.toHaveLength(2);
  });

  it("limits concurrent calls across provider instances", async () => {
    let active = 0, peak = 0;
    const releases: Array<() => void> = [];
    const send: GroqTransport = async () => {
      active++; peak = Math.max(peak, active);
      await new Promise<void>(resolve => releases.push(resolve));
      active--;
      return result('{"answer":"ok"}');
    };
    const requests = [provider(send).generate(input), provider(send).generate(input), provider(send).generate(input)];
    await vi.waitFor(() => expect(releases).toHaveLength(2));
    expect(peak).toBe(2);
    releases.shift()?.();
    await vi.waitFor(() => expect(releases).toHaveLength(2));
    releases.shift()?.(); releases.shift()?.();
    await expect(Promise.all(requests)).resolves.toHaveLength(3);
    expect(peak).toBe(2);
  });

  it("does not expose provider messages or keys in errors", async () => {
    const secret = "SENSITIVE_SENTINEL";
    const send: GroqTransport = async () => { throw { status: 500, message: `failed ${secret}` }; };
    let caught: unknown;
    try { await provider(send).generate({ ...input, maxRetries: 0 }); } catch (error) { caught = error; }
    expect(caught).toMatchObject({ code: "UNAVAILABLE" });
    expect(String(caught)).not.toContain(secret);
    expect(String(caught)).not.toContain("failed");
  });

  it("preserves the existing MockAiProvider", async () => {
    await expect(new MockAiProvider({ answer: "offline" }).generate(input)).resolves.toEqual({ answer: "offline" });
  });

  it("reuses one lazy production provider under concurrent access", async () => {
    vi.stubEnv("GROQ_API_KEY", `gsk_${"a".repeat(24)}`);
    const instances = await Promise.all(Array.from({ length: 8 }, async () => getGroqAiProvider()));
    expect(new Set(instances).size).toBe(1);
  });
});
