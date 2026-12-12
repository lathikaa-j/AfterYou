import Link from "next/link";
import { safeDestination } from "@/lib/server/auth/redirect";
export default async function Confirmation({ searchParams }: { searchParams: Promise<{ status?: string; next?: string }> }) {
  const { status, next } = await searchParams;
  return <main className="mx-auto max-w-md p-8"><h1 className="text-2xl font-semibold">Email confirmation</h1>
    <p role="status" className="my-4">{status === "success" ? "Your email is confirmed. You can continue to your account." : "This confirmation link is invalid, expired, or already used. Try logging in or sign up again."}</p>
    <Link className="underline" href={status === "success" ? safeDestination(next) : "/login"}>{status === "success" ? "Continue" : "Log in"}</Link>
  </main>;
}
