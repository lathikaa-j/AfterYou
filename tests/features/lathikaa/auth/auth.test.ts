import { describe, expect, it } from "vitest";
import { safeDestination } from "@/lib/server/auth/redirect";
import { credentials } from "@/lib/server/auth/validation";

describe("production authentication boundaries", () => {
  it("accepts only local destinations", () => {
    expect(safeDestination("/app?tab=one")).toBe("/app?tab=one");
    for (const value of ["https://evil.example", "//evil.example", "/\\evil", "login", "/app\nLocation: evil"]) expect(safeDestination(value)).toBe("/app");
  });
  it("validates credentials before contacting Supabase", () => {
    expect(credentials.safeParse({ email: "bad", password: "12345678" }).success).toBe(false);
    expect(credentials.safeParse({ email: "a@example.com", password: "short" }).success).toBe(false);
    expect(credentials.safeParse({ email: "a@example.com", password: "long-enough" }).success).toBe(true);
  });
});
