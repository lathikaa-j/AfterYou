"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/client/supabase";
export function LogoutButton() {
  const router = useRouter(); const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  return <><button className="rounded border p-2" disabled={busy} onClick={async () => {
    setBusy(true); setError("");
    const { error } = await createSupabaseBrowserClient().auth.signOut();
    if (error) { setError("Sign out failed. Try again."); setBusy(false); return; }
    router.replace("/"); router.refresh();
  }}>{busy ? "Signing out…" : "Log out"}</button>{error && <p role="alert">{error}</p>}</>;
}
