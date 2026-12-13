"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/client/supabase";
import { safeDestination } from "@/lib/server/auth/redirect";
import { credentials } from "@/lib/server/auth/validation";

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const next = safeDestination(useSearchParams().get("next"));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const parsed = credentials.safeParse({ email: form.get("email"), password: form.get("password") });
    if (!parsed.success) { setMessage("Enter a valid email and a password of at least 8 characters."); return; }
    setBusy(true); setMessage("");
    try {
      const supabase = createSupabaseBrowserClient();
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({ ...parsed.data, options: { emailRedirectTo: `${location.origin}/auth/complete?next=${encodeURIComponent(next)}` } });
        if (error) throw error;
        if (data.session) { router.replace(next); router.refresh(); }
        else setMessage("Check your email for a confirmation link. If an account already exists, use the login page.");
      } else {
        const { error } = await supabase.auth.signInWithPassword(parsed.data);
        if (error) throw error;
        router.replace(next); router.refresh();
      }
    } catch (error) {
      const status = typeof error === "object" && error && "status" in error ? Number(error.status) : 0;
      setMessage(status === 429 ? "Too many attempts. Please wait and try again." : mode === "login" ? "Sign in failed. Check your credentials and confirm your email." : "Signup could not be completed. Please try again later.");
    } finally { setBusy(false); }
  }
  return <form onSubmit={submit} className="mx-auto flex max-w-sm flex-col gap-4 p-8">
    <Link className="ay-brand text-lg" href="/">AfterYou ✳</Link>
    <p className="ay-eyebrow text-ay-cobalt">Your privacy workspace</p>
    <h1>{mode === "login" ? "Welcome back" : "Create your account"}</h1>
    <p className="text-ay-muted">{mode === "login" ? "Sign in to continue your evidence and decision journey." : "We will ask you to confirm your email before opening your workspace."}</p>
    <label className="flex flex-col gap-1">Email<input className="rounded border p-2 focus-visible:outline-2" name="email" type="email" autoComplete="email" required maxLength={254} /></label>
    <label className="flex flex-col gap-1">Password<input className="rounded border p-2 focus-visible:outline-2" name="password" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} required minLength={8} maxLength={72} /></label>
    <button className="rounded border p-2 focus-visible:outline-2 disabled:opacity-50" disabled={busy}>{busy ? "Please wait…" : mode === "login" ? "Log in" : "Sign up"}</button>
    {message && <p role="status" aria-live="polite">{message}</p>}
    <a className="underline" href={mode === "login" ? "/signup" : "/login"}>{mode === "login" ? "Create an account" : "Already have an account? Log in"}</a>
  </form>;
}
