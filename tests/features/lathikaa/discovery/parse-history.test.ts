import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { parseChromeTakeoutHistory } from "@/lib/server/discovery/parse-history";

const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
describe("Chrome Takeout history parsing", () => {
  it("retains a visit timestamp and host, not sensitive URL parts or page title", () => {
    const items = parseChromeTakeoutHistory(bytes({ "Browser History": [{ url: "https://user:secret@example.test/private?token=abc#fragment", title: "Private search", time_usec: "1797033600000000" }] }));
    expect(items[0].sourceLabel).toBe("example.test");
    expect(items[0].excerpt).not.toContain("secret");
    expect(items[0].excerpt).not.toContain("Private search");
  });
  it("rejects invalid structures, URLs, timestamps and excessive records", () => {
    expect(() => parseChromeTakeoutHistory(bytes([]))).toThrow();
    expect(() => parseChromeTakeoutHistory(bytes({ "Browser History": [{ url: "file:///etc/passwd", time_usec: "1" }] }))).toThrow();
    expect(() => parseChromeTakeoutHistory(bytes({ "Browser History": [{ url: "https://example.test", time_usec: "bad" }] }))).toThrow();
    expect(() => parseChromeTakeoutHistory(bytes({ "Browser History": Array.from({ length: 101 }, () => ({ url: "https://example.test", time_usec: "1" })) }))).toThrow();
  });
});
