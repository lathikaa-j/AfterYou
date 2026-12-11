import { expect, it } from "vitest";
import { z } from "zod";
import { MockAiProvider } from "../../src/lib/ai/provider";
it("validates provider output", async () => {
  const provider = new MockAiProvider({ answer: 42 });
  await expect(provider.generate({ task: "fast", prompt: "test", schema: z.object({ answer: z.string() }) })).rejects.toMatchObject({ code: "INVALID_OUTPUT" });
});
