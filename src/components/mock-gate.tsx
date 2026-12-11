"use client";
import { useEffect, useState } from "react";
import { isMockApiEnabled } from "@/lib/client/config";
export function MockGate({ children }: { children: React.ReactNode }) {
  const enabled = isMockApiEnabled();
  const [state, setState] = useState<"starting" | "ready" | "failed">(enabled ? "starting" : "ready");
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    import("@/mocks/browser").then(({ worker }) => worker.start({ onUnhandledRequest: "bypass" })).then(() => { if (active) setState("ready"); }).catch(() => { if (active) setState("failed"); });
    return () => { active = false; };
  }, [enabled]);
  if (state === "starting") return <p role="status">Starting synthetic mock API…</p>;
  if (state === "failed") return <p role="alert">Synthetic mock API failed to start. Reload or inspect the service worker.</p>;
  return <>{children}</>;
}
