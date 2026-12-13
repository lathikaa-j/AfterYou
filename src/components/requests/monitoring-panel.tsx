"use client";

import { ActionButton, StatusLabel } from "@/components/ui/afteryou";
import styles from "../decision-action.module.css";

import { useRef, useState, type FormEvent } from "react";
import { routes } from "@/lib/contracts";
import {
  assessResponse, CompanyResponseInput, describeAssessment, MonitoringResponse, RESPONSE_LIMITATION, SubmissionInput,
  type Monitoring,
} from "@/lib/requests/monitoring";

const field = styles.field + " block w-full";
const postJson = (body: unknown) => ({
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
});

export async function loadMonitoring(id: string, simulated: boolean, init?: RequestInit) {
  const response = await fetch("/api/requests/" + encodeURIComponent(id) + "/monitoring", { cache: "no-store", ...init });
  if (!response.ok) throw new Error("Monitoring request unavailable");
  const envelope = MonitoringResponse.parse(await response.json());
  if (envelope.meta.simulated !== simulated || envelope.data.request.id !== id.toLowerCase()) throw new Error("Unexpected monitoring record");
  return envelope.data;
}

function iso(local: string) {
  const time = Date.parse(local);
  return Number.isFinite(time) ? new Date(time).toISOString() : "";
}

export function RequestMonitoringPanel({ record, onChange, enabled, simulated }: {
  record: Monitoring; onChange: (record: Monitoring) => void; enabled: boolean; simulated: boolean;
}) {
  const [submittedAt, setSubmittedAt] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [receivedAt, setReceivedAt] = useState("");
  const [body, setBody] = useState("");
  const [preview, setPreview] = useState<{ receivedAt: string; body: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const working = useRef(false);
  const { request, submission, latestResponse } = record;
  const outcome = latestResponse && describeAssessment(latestResponse);
  const isCompanyRequest = request.action !== "LOCAL_CLEANUP" && request.action !== "REVOKE_PERMISSION";
  const proposed = preview && assessResponse(preview.body, request.action);
  const explanation = proposed && describeAssessment(proposed);

  async function declare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!enabled || !isCompanyRequest || submission || working.current) return;
    const input = SubmissionInput.safeParse({ confirmed, submittedAt: iso(submittedAt) });
    if (!input.success) return;
    working.current = true;
    setBusy(true);
    setError("");
    setNote("");
    try {
      const updated = await loadMonitoring(request.id, simulated, postJson(input.data));
      if (!updated.submission) throw new Error("Missing declaration");
      onChange(updated);
      setNote("Submission recorded as user-reported and unverified.");
    } catch {
      setError("Submission could not be confirmed. Check the date and retry the same declaration.");
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!enabled || !submission || busy) return;
    const input = CompanyResponseInput.safeParse({ receivedAt: iso(receivedAt), body });
    setNote("");
    if (!input.success) {
      setError("Enter response text and a valid received time.");
      return;
    }
    setError("");
    setPreview(input.data);
  }

  async function saveResponse() {
    if (!enabled || !submission || !preview || working.current) return;
    working.current = true;
    setBusy(true);
    setError("");
    setNote("");
    try {
      const url = "/api/requests/" + encodeURIComponent(request.id) + "/responses";
      const response = await fetch(url, { ...postJson(routes.response.request.parse(preview)), cache: "no-store" });
      if (!response.ok) throw new Error("Response was not recorded");
      const { data, meta } = routes.response.response.parse(await response.json());
      if (data.request.id !== request.id || data.analysis.requestId !== request.id || meta.simulated !== simulated) throw new Error("Unexpected response");
      onChange(await loadMonitoring(request.id, simulated));
      setPreview(undefined);
      setBody("");
      setReceivedAt("");
      setNote("Response recorded as user-declared and unverified.");
    } catch {
      setError("The import could not be confirmed. Check the received time and retry. Your preview is still here.");
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  return <section className={styles.card + " space-y-5"} aria-labelledby="monitoring-heading">
    <h2 className={styles.sectionTitle} id="monitoring-heading">Submission and company responses</h2>
    {submission ? <div className="space-y-1">
      <StatusLabel tone="warning">USER-REPORTED / UNVERIFIED</StatusLabel>
      <p>Reported submission time <time dateTime={submission.submittedAt}>{submission.submittedAt}</time></p>
      <p>Recorded <time dateTime={submission.recordedAt}>{submission.recordedAt}</time></p>
    </div> : isCompanyRequest && enabled ? <form aria-label="Report submission" className="space-y-2" onSubmit={declare}>
      <p>Report submission after you have sent the request through a channel you verified yourself.</p>
      <label className="block">
        <span>Actual submission time (local time)</span>
        <input className={field} type="datetime-local" step="0.001" value={submittedAt} disabled={busy}
          onChange={event => setSubmittedAt(event.target.value)} required />
      </label>
      <label className={styles.checkRow}><input type="checkbox" checked={confirmed} disabled={busy}
        onChange={event => setConfirmed(event.target.checked)} />I submitted this request myself.</label>
      <ActionButton variant="primary" disabled={!confirmed || !submittedAt || busy}>Record submission</ActionButton>
    </form> : enabled ? <p>This approved action is a personal review note.</p> : null}
    {!enabled && <p>Monitoring writes are currently unavailable.</p>}

    {latestResponse && outcome && <div className="space-y-1 border-t border-slate-300 pt-3">
      <h3 className={styles.cardTitle}>{outcome.label}</h3>
      <p>Source: user-declared pasted response</p>
      <p>Reported receipt time <time dateTime={latestResponse.receivedAt}>{latestResponse.receivedAt}</time></p>
      <p>Recorded <time dateTime={latestResponse.recordedAt}>{latestResponse.recordedAt}</time></p>
      {latestResponse.excerpt && <blockquote className="border-l-2 pl-3">{latestResponse.excerpt}</blockquote>}
      <p>{outcome.explanation} {RESPONSE_LIMITATION}</p>
      <p>{outcome.next}</p>
    </div>}
    <div className="space-y-2 border-t border-slate-300 pt-3">
      <h3 className={styles.cardTitle}>Recorded activity</h3>
      <ol className="space-y-3 border-l-2 border-[var(--ay-border,#ccd8e8)] pl-4">
        {request.timeline.map(event => <li key={event.id} className="space-y-1 py-1">
          <time className={styles.muted} dateTime={event.at}>{event.at}</time>
          {event.simulated && <span className="ay-demo-label ml-2">Simulated</span>}
          <p>{event.detail}</p>
        </li>)}
      </ol>
    </div>
    {submission && enabled && <form aria-label="Import company response" className="space-y-2" onSubmit={review}>
      <p>Paste the response as plain text. Remove any personal details that are unnecessary for your review.</p>
      <label className="block">
        <span>Response received time (local time)</span>
        <input className={field} type="datetime-local" step="0.001" value={receivedAt} disabled={busy}
          onChange={event => { setReceivedAt(event.target.value); setPreview(undefined); }} required />
      </label>
      <label className="block">
        <span>Company response text</span>
        <textarea className={field} rows={6} value={body} maxLength={50000} disabled={busy}
          onChange={event => { setBody(event.target.value); setPreview(undefined); }} required />
      </label>
      <ActionButton variant="secondary" disabled={busy}>Preview response</ActionButton>
    </form>}
    {preview && explanation && <div className={styles.notice + " space-y-3"} aria-label="Response preview" role="region">
      <h3 className={styles.cardTitle}>Preview pasted response</h3>
      <p>Source: user-declared pasted response</p>
      <pre className="max-h-60 overflow-auto whitespace-pre-wrap break-words text-sm">{preview.body}</pre>
      <p>{explanation.label}. {explanation.explanation}</p>
      <p>{RESPONSE_LIMITATION} {explanation.next}</p>
      <ActionButton type="button" variant="primary" disabled={busy} onClick={saveResponse}>Confirm and save response</ActionButton>
      <ActionButton type="button" variant="secondary" disabled={busy} onClick={() => setPreview(undefined)}>Cancel preview</ActionButton>
    </div>}
    {error && <p className={styles.error} role="alert">{error}</p>}
    {note && <p className={styles.notice} role="status">{note}</p>}
  </section>;
}
