"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { contractRequest } from "@/lib/client/api";
import type { z } from "zod";
import { Dashboard } from "@/lib/contracts";

export function MockDashboard() {
  const [data, setData] = useState<z.infer<typeof Dashboard> | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { contractRequest("dashboard").then(setData).catch(() => setError("Synthetic dashboard unavailable. Sign in through the mock demo and reload.")); }, []);
  return <main className="mx-auto max-w-5xl space-y-5 p-4 sm:p-6"><p className="rounded border p-2">Synthetic demo data</p><h1 className="text-2xl font-semibold">Privacy dashboard</h1>
    {error && <p role="alert">{error}</p>}{!data && !error && <p role="status">Loading dashboard…</p>}
    {data && <><div className="grid gap-3 sm:grid-cols-2">{[["Discovered services", data.services], ["Recommendations awaiting review", data.recommendationsPending], ["Open requests", data.requestsOpen], ["Company confirmed requests (unverified)", data.requestsCompanyConfirmed]].map(([label, value]) => <div className="rounded border p-4" key={label}><h2>{label}</h2><p className="text-2xl font-semibold">{value}</p></div>)}</div><p>Evidence and policy coverage are unavailable in the frozen dashboard response.</p></>}
    <nav aria-label="Dashboard actions" className="flex flex-wrap gap-4"><Link className="underline" href="/app/discovery/import">Import evidence</Link><Link className="underline" href="/app/discovery">Discovery</Link><Link className="underline" href="/app/footprint">Digital footprint</Link><Link className="underline" href="/recommendations">Recommendations</Link><Link className="underline" href="/requests">Request tracker</Link></nav>
  </main>;
}
