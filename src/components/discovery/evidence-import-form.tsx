"use client";
import { useState } from "react";
import { ImportInput } from "@/lib/contracts";
import { contractRequest } from "@/lib/client/api";
import { isMockApiEnabled } from "@/lib/client/config";
import { syntheticServices } from "../../../fixtures/synthetic";
import type { z } from "zod";

type Input = z.infer<typeof ImportInput>;
export function EvidenceImportForm() {
  const [source, setSource] = useState<"EMAIL" | "BROWSER" | "MANUAL">("MANUAL");
  const [file, setFile] = useState<File | null>(null);
  const [label, setLabel] = useState("");
  const [date, setDate] = useState("");
  const [note, setNote] = useState("");
  const [preview, setPreview] = useState<Input | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [result, setResult] = useState("");

  async function prepare() {
    if (busy) return;
    setBusy(true); setMessage(""); setResult(""); setPreview(null);
    try {
      if (source === "MANUAL") {
        const parsed = ImportInput.parse({ sourceType: "MANUAL", items: [{ sourceLabel: label.trim(), observedAt: new Date(date).toISOString(), excerpt: note.trim() }] });
        setPreview(parsed);
      } else {
        if (!file) throw new Error("Select a file");
        const form = new FormData(); form.set("sourceType", source); form.set("file", file);
        const response = await fetch("/api/discovery/import/preview", { method: "POST", body: form });
        const raw: unknown = await response.json();
        if (!response.ok) throw new Error("File could not be previewed");
        const parsed = ImportInput.safeParse((raw as { data?: unknown }).data);
        if (!parsed.success) throw new Error("Invalid preview response");
        setPreview(parsed.data);
      }
    } catch { setMessage("Check the selected file, label and date, then try again."); }
    finally { setBusy(false); }
  }

  async function confirm() {
    if (!preview || busy) return;
    setBusy(true); setMessage(""); setResult("");
    try {
      const data = await contractRequest("import", { body: preview });
      if (isMockApiEnabled()) { sessionStorage.setItem("afteryou-demo-evidence-ids", JSON.stringify(data.evidence.map(item => item.id))); sessionStorage.setItem("afteryou-demo-evidence", JSON.stringify(data.evidence)); }
      let job = data.job;
      for (let attempt = 0; attempt < 8 && job.status !== "SUCCEEDED" && job.status !== "FAILED"; attempt++) {
        await new Promise(resolve => setTimeout(resolve, 1000));
        job = await contractRequest("job", { path: `/api/jobs/${job.id}` });
      }
      if (job.status !== "SUCCEEDED") throw new Error("Import is not complete");
      setResult(`${data.evidence.length} evidence item(s) saved or reused. Matching evidence from an earlier import may be included.`);
      setPreview(null);
    } catch { setMessage("Import was not completed. Your preview remains available; retry after the service is ready."); }
    finally { setBusy(false); }
  }

  return <section className="mt-6 space-y-4">
    <label className="block">Source<select className="ml-2 rounded border p-2" value={source} onChange={event => { setSource(event.target.value as typeof source); setPreview(null); }}><option value="MANUAL">Manual declaration</option><option value="EMAIL">Email .eml</option><option value="BROWSER">Chrome Takeout BrowserHistory.json</option></select></label>
    {source === "MANUAL" ? <div className="space-y-3"><label className="block">Service or source label<input className="mt-1 block w-full rounded border p-2" value={label} onChange={event => setLabel(event.target.value)} maxLength={500} required /></label><label className="block">Date observed<input className="mt-1 block rounded border p-2" type="datetime-local" value={date} onChange={event => setDate(event.target.value)} required /></label><label className="block">Your note (optional)<textarea className="mt-1 block w-full rounded border p-2" value={note} onChange={event => setNote(event.target.value)} maxLength={20000} /></label><p>Manual entries are your declaration, not independently verified.</p></div> : <label className="block">Choose {source === "EMAIL" ? "an .eml file (1 MB max)" : "a Chrome Takeout BrowserHistory.json file (2 MB, 100 visits max)"}<input className="mt-1 block w-full" type="file" accept={source === "EMAIL" ? ".eml" : ".json"} onChange={event => setFile(event.target.files?.[0] || null)} /></label>}
    <button type="button" className="rounded border p-2" disabled={busy} onClick={prepare}>{busy ? "Processing…" : "Preview"}</button>
    {isMockApiEnabled() && <button type="button" className="ml-2 rounded border p-2" onClick={() => setPreview({ sourceType: "MANUAL", items: [{ sourceLabel: syntheticServices[0].name, observedAt: "2026-12-12T00:00:00Z", excerpt: "Synthetic demo data; relationship unknown." }] })}>Use synthetic demo evidence</button>}
    {preview && <div className="rounded border p-3"><h2 className="font-semibold">Preview</h2><p>{preview.items.length} item(s). No evidence has been saved.</p><ul className="list-disc pl-5">{preview.items.slice(0, 10).map((item, index) => <li key={index}>{item.sourceLabel} — {item.observedAt}</li>)}</ul><button type="button" className="mt-2 rounded border p-2" disabled={busy} onClick={confirm}>Confirm import</button></div>}
    {message && <p role="alert">{message}</p>}{result && <p role="status">{result}</p>}
  </section>;
}
