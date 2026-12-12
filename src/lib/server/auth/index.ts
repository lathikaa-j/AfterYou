import "server-only";
import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/server/supabase/server";

export async function getVerifiedUser() {
  const client = await createSupabaseServerClient();
  const { data: { user }, error } = await client.auth.getUser();
  return error ? null : user;
}

export async function requireVerifiedUser() {
  const user = await getVerifiedUser();
  if (!user) throw new AuthenticationError();
  return user;
}

export class AuthenticationError extends Error {
  constructor() { super("Authentication required"); this.name = "AuthenticationError"; }
}

export function unauthorisedResponse() {
  return NextResponse.json({ data: null, error: { code: "UNAUTHORISED", message: "Authentication required" }, meta: { requestId: crypto.randomUUID(), simulated: false } }, { status: 401 });
}

export function isOwnedBy(userId: string, resourceUserId: string) {
  return userId === resourceUserId;
}
