import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/server/supabase/server";
import { safeDestination } from "@/lib/server/auth/redirect";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const supabase = await createSupabaseServerClient();
  let error = true;
  if (params.has("code")) {
    const result = await supabase.auth.exchangeCodeForSession(params.get("code")!);
    error = !!result.error;
  } else if (params.has("token_hash") && params.get("type") === "signup") {
    const result = await supabase.auth.verifyOtp({ token_hash: params.get("token_hash")!, type: "signup" });
    error = !!result.error;
  }
  return NextResponse.redirect(new URL(error ? "/auth/confirmation?status=error" : `/auth/confirmation?status=success&next=${encodeURIComponent(safeDestination(params.get("next")))}`, request.url));
}
