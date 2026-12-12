import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { getUser } = vi.hoisted(() => ({ getUser: vi.fn() }));
vi.mock("@supabase/ssr", () => ({ createServerClient: () => ({ auth: { getUser } }) }));
import { middleware, config } from "@/middleware";

afterEach(() => {
  vi.unstubAllEnvs();
  getUser.mockReset();
});

describe("protected route middleware", () => {
  it("matches application routes only, leaving callbacks public", () => {
    expect(config.matcher).toEqual(["/app/:path*"]);
    expect(config.runtime).toBe("nodejs");
  });
  it("redirects guests after failed verification", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "publishable");
    vi.stubEnv("NEXT_PUBLIC_USE_MOCK_API", "false");
    getUser.mockResolvedValue({ data: { user: null }, error: new Error("invalid") });
    const response = await middleware(new NextRequest("http://localhost:3000/app?tab=one"));
    expect(response.headers.get("location")).toBe("http://localhost:3000/login?next=%2Fapp%3Ftab%3Done");
  });
  it("allows a verified user", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "publishable");
    vi.stubEnv("NEXT_PUBLIC_USE_MOCK_API", "false");
    getUser.mockResolvedValue({ data: { user: { id: "verified" } }, error: null });
    const response = await middleware(new NextRequest("http://localhost:3000/app"));
    expect(response.headers.get("location")).toBeNull();
  });
  it("does not accept a synthetic session in production", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "publishable");
    vi.stubEnv("NEXT_PUBLIC_USE_MOCK_API", "true");
    vi.stubEnv("NODE_ENV", "production");
    getUser.mockResolvedValue({ data: { user: null }, error: null });
    const response = await middleware(new NextRequest("http://localhost:3000/app", { headers: { cookie: "synthetic-user=1" } }));
    expect(response.headers.get("location")).toContain("/login");
  });
});
