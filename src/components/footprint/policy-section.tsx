"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import type { PolicyAnalysis } from "@/lib/contracts";
import { contractRequest } from "@/lib/client/api";
function safeExternalUrl(value: string): string | null {
  try { const url = new URL(value); return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null; }
  catch { return null; }
}

export function PolicySection({ serviceId, mock }: { serviceId: string; mock: boolean }) {
  const [policy, setPolicy] = useState<PolicyAnalysis | null>(null);
  const [url, setUrl] = useState("");
  const [status, setStatus] = useState("Checking for an existing policy analysis...");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    setPolicy(null);
    setStatus("Checking for an existing policy analysis...");
    void contractRequest("policyResult", { path: `/api/policies/${encodeURIComponent(serviceId)}` })
      .then(result => { if (active) { setPolicy(result); setStatus("Policy analysis available."); } })
      .catch(() => { if (active) setStatus("No policy analysis is available for this service."); });
    return () => { active = false; };
  }, [serviceId]);
  async function analyze() {
    if (busy || !url.trim()) return;
    setBusy(true); setStatus("Starting policy analysis...");
    try {
      const { job } = await contractRequest("policy", { body: { serviceId, policyUrl: url.trim() } });
      let current = job;
      for (let i = 0; i < 8 && current.status !== "SUCCEEDED" && current.status !== "FAILED"; i++) {
        setStatus(`Policy analysis ${current.status.toLowerCase()}...`);
        await new Promise(resolve => setTimeout(resolve, 1000));
        current = await contractRequest("job", { path: `/api/jobs/${encodeURIComponent(job.id)}` });
      }
      if (current.status !== "SUCCEEDED") throw new Error("Analysis incomplete");
      setPolicy(await contractRequest("policyResult", { path: `/api/policies/${encodeURIComponent(serviceId)}` }));
      setStatus("Policy analysis complete.");
    } catch { setStatus("Policy analysis is unavailable or failed. Confirm the URL, AI consent, and production availability."); }
    finally { setBusy(false); }
  }
  return <section aria-label="Policy intelligence" className="space-y-3 rounded border p-3">
    <h3 className="font-semibold">Policy intelligence</h3>
    {mock && <p>Synthetic policy demonstration. No website or AI provider is contacted.</p>}
    <p>Enter an explicit policy URL associated with this service. A service name is not a verified website.</p>
    <label className="block">Privacy policy URL <input className="w-full rounded border p-2" type="url" value={url} onChange={event => setUrl(event.target.value)} placeholder="https://example.com/privacy" /></label>
    <button className="rounded border p-2" type="button" disabled={busy || !url.trim()} onClick={() => void analyze()}>{busy ? "Analyzing..." : "Analyze policy"}</button>
    <p role="status">{status}</p>
    {policy && <div className="space-y-2"><p>Analyzed: {new Date(policy.analysedAt).toLocaleString()}. Policy declarations do not verify personal data holdings.</p>
      {policy.policyUrl && safeExternalUrl(policy.policyUrl) && <p>Source: <a className="underline" href={safeExternalUrl(policy.policyUrl) || undefined} target="_blank" rel="noopener noreferrer">Policy document</a></p>}
      {policy.findings.length ? <ul className="space-y-2">{policy.findings.map(finding => <li className="rounded border p-2" key={finding.id}><p>{finding.classification}: {finding.claim}</p><p>{finding.explanation}</p><p>{finding.limitations}</p><p>Passage reference: {finding.source}</p></li>)}</ul> : <p>No grounded findings were available.</p>}
      <p>Only cited excerpts are available through the current contract; complete policy coverage and effective date are unavailable.</p>
    </div>}
    {!mock && <p>External AI requires consent in <Link className="underline" href="/preferences">privacy preferences</Link>.</p>}
  </section>;
}
