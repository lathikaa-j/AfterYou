"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { contractRequest } from "@/lib/client/api";

type EvidenceOption = { id: string; sourceLabel: string; observedAt: string };
export function DiscoveryPanel({ evidence, mock, aiConsent }: { evidence: EvidenceOption[]; mock: boolean; aiConsent: boolean }) {
  const [ids, setIds] = useState(evidence.slice(0, 100).map(item => item.id));
  const [state, setState] = useState("Ready to analyze");
  const [busy, setBusy] = useState(false);
  const [services, setServices] = useState<{ name: string; relationship: string; evidenceIds: string[] }[]>([]);
  useEffect(() => {
    if (!mock) return;
    try { setIds(JSON.parse(sessionStorage.getItem("afteryou-demo-evidence-ids") || "[]")); }
    catch { setIds([]); }
  }, [mock]);

  async function analyze() {
    if (busy || !ids.length || (!mock && !aiConsent)) return;
    setBusy(true); setState("Starting analysis…"); setServices([]);
    try {
      const { job } = await contractRequest("discovery", { body: { evidenceIds: ids.slice(0, 100) } });
      let current = job;
      for (let attempt = 0; attempt < 8 && current.status !== "SUCCEEDED" && current.status !== "FAILED"; attempt++) {
        setState(`Analysis ${current.status.toLowerCase()}…`);
        await new Promise(resolve => setTimeout(resolve, 1000));
        current = await contractRequest("job", { path: `/api/jobs/${job.id}` });
      }
      if (current.status !== "SUCCEEDED") throw new Error("Analysis did not complete");
      const result = await contractRequest("services");
      setServices(result.items.map(item => ({ name: item.name, relationship: item.relationship, evidenceIds: item.evidenceIds })));
      setState("Analysis completed. Relationships are evidence-based and may be uncertain.");
    } catch { setState("Analysis failed or the shared job service is unavailable. Try again later."); }
    finally { setBusy(false); }
  }

  return <section className="mt-6 space-y-4">
    {mock && <p>Synthetic demo data and simulated analysis.</p>}
    {!mock && !aiConsent && <p>External AI is disabled. Enable it in <Link className="underline" href="/preferences">privacy preferences</Link> before Discovery analysis.</p>}
    <p role="status">{state}</p>
    {ids.length ? <p>{ids.length} evidence item(s) selected.</p> : <p>No evidence selected. <Link className="underline" href="/app/discovery/import">Import evidence</Link>.</p>}
    {!mock && evidence.length > 0 && <fieldset className="space-y-2"><legend>Select evidence for analysis (up to 100)</legend>{evidence.slice(0, 100).map(item => <label className="block" key={item.id}><input type="checkbox" checked={ids.includes(item.id)} onChange={event => setIds(current => event.target.checked ? [...current, item.id].slice(0, 100) : current.filter(id => id !== item.id))} /> {item.sourceLabel} — {item.observedAt}</label>)}</fieldset>}
    <button type="button" className="rounded border p-2" onClick={analyze} disabled={busy || !ids.length || (!mock && !aiConsent)}>{busy ? "Analyzing…" : "Analyze evidence"}</button>
    {services.length > 0 && <div><Link className="underline" href="/app/footprint">View digital footprint graph</Link><h2 className="font-semibold">Possible services</h2><ul className="list-disc pl-5">{services.map(item => <li key={item.name}>{item.name}: {item.relationship} ({item.evidenceIds.length} evidence link(s))</li>)}</ul><p>Open a service in the graph to inspect supporting evidence.</p></div>}
  </section>;
}
