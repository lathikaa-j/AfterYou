import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { safeDestination } from "@/lib/server/auth/redirect";

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });
  const mock = process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_USE_MOCK_API === "true";
  if (mock) return response;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return response;
  const client = createServerClient(url, key, { cookies: {
    getAll() { return request.cookies.getAll(); },
    setAll(items) {
      items.forEach(({ name, value }) => request.cookies.set(name, value));
      response = NextResponse.next({ request });
      items.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
    },
  } });
  const { data: { user } } = await client.auth.getUser();
  if (request.nextUrl.pathname.startsWith("/app") && !user) {
    const login = new URL("/login", request.url);
    login.searchParams.set("next", safeDestination(request.nextUrl.pathname + request.nextUrl.search));
    const redirect = NextResponse.redirect(login);
    response.cookies.getAll().forEach(({ name, value, ...options }) => redirect.cookies.set(name, value, options));
    return redirect;
  }
  return response;
}

export const config = { matcher: ["/app/:path*"], runtime: "nodejs" };
