import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { parseEmlFile } from "@/lib/server/discovery/parse-email";

describe("EML parsing", () => {
  it("extracts a safe synthetic summary without message contents", async () => {
    const eml = "From: Example <hello@example.test>\r\nSubject: Welcome and verify 123456\r\nDate: Sat, 12 Dec 2026 00:00:00 +0000\r\nContent-Type: text/html\r\n\r\n<img src=\"https://tracker.test/pixel\"><script>bad()</script>";
    const item = await parseEmlFile(new TextEncoder().encode(eml));
    expect(item.sourceLabel).toContain("example.test");
    expect(item.excerpt).not.toContain("123456");
    expect(item.excerpt).not.toContain("tracker.test");
  });
  it("rejects empty, oversized and incomplete mail", async () => {
    await expect(parseEmlFile(new Uint8Array())).rejects.toThrow();
    await expect(parseEmlFile(new Uint8Array(1024 * 1024 + 1))).rejects.toThrow();
    await expect(parseEmlFile(new TextEncoder().encode("Subject: Missing sender\r\n\r\nBody"))).rejects.toThrow();
  });
});
