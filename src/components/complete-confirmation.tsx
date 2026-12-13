"use client";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { createSupabaseBrowserClient } from "@/lib/client/supabase";
import { safeDestination } from "@/lib/server/auth/redirect";

export function CompleteConfirmation() {
  const router = useRouter();
  const next = safeDestination(useSearchParams().get("next"));
  const [message, setMessage] = useState("Confirming your email…");
  useEffect(() => {
    let active = true;
    async function complete() {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data: { user }, error } = await supabase.auth.getUser();
        if (!active) return;
        if (error || !user) { setMessage("This confirmation link is invalid or expired. Try logging in."); return; }
        router.replace(next);
        router.refresh();
      } catch { if (active) setMessage("Confirmation could not be completed. Try logging in."); }
    }
    void complete();
    return () => { active = false; };
  }, [next, router]);
  return <div className="space-y-4"><Link className="ay-brand text-lg" href="/">AfterYou ✳</Link><h1>Email confirmation</h1><p role="status">{message}</p><Link className="ay-pill ay-pill-primary" href="/login">Log in</Link></div>;
}
