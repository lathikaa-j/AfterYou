"use client";

import { ActionButton, StatusLabel } from "@/components/ui/afteryou";
import styles from "../decision-action.module.css";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { DRAFT_BODY_MAX, DRAFT_SUBJECT_MAX, DraftContent, type RequestDraft } from "@/lib/requests/draft-contract";
import { draftActionLabels, prepareRequestDraft } from "@/lib/requests/draft-template";
import { DraftRequestError, fetchRequestDraft } from "./draft-api";
import { RequestHandoff } from "./handoff";
import { loadMonitoring, RequestMonitoringPanel } from "./monitoring-panel";
import type { Monitoring } from "@/lib/requests/monitoring";

const field = styles.field + " block w-full";

function getText({ approval, draft }: RequestDraft): DraftContent {
  return draft ? { subject: draft.subject, body: draft.body } : prepareRequestDraft(approval.action);
}

function Editor({ initial, canSave, canHandoff, simulated }: {
  initial: RequestDraft; canSave: boolean; canHandoff: boolean; simulated: boolean;
}) {
  const [saved, setSaved] = useState(initial);
  const [text, setText] = useState(() => getText(initial));
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const [latest, setLatest] = useState<RequestDraft>();
  const working = useRef(false);
  const { approval } = saved;
  const valid = DraftContent.safeParse(text).success;
  const baseline = getText(saved);
  const dirty = text.subject !== baseline.subject || text.body !== baseline.body;

  function edit(field: keyof DraftContent, value: string) {
    setText(current => ({ ...current, [field]: value }));
    setNote("");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave || !valid || conflict || working.current) return;
    working.current = true;
    setBusy(true);
    setNote("");
    setError("");
    try {
      const result = await fetchRequestDraft(approval.requestId, { ...text, expectedVersion: saved.draft?.version ?? 0 });
      setSaved(result);
      setNote("Draft saved.");
    } catch (failure) {
      if (failure instanceof DraftRequestError && failure.status === 409) {
        setConflict(true);
        setError("Another session saved a newer draft. Your edits are still here.");
      } else {
        setError("The save could not be confirmed. Your edits are still here. Retry to check the save.");
      }
    } finally {
      setBusy(false);
      working.current = false;
    }
  }

  async function reviewLatest() {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    try {
      setLatest(await fetchRequestDraft(approval.requestId));
      setError("");
    } catch {
      setError("The saved version could not be loaded. Your edits are still here.");
    } finally {
      setBusy(false);
      working.current = false;
    }
  }

  function resolveConflict(useLatest: boolean) {
    if (!latest) return;
    if (useLatest) setText(getText(latest));
    setSaved(latest);
    setLatest(undefined);
    setConflict(false);
    setError("");
    setNote(useLatest ? "Loaded the saved draft." : "Your edits are ready to review and save against the newer version.");
  }

  return <>
    <section className={styles.card + " space-y-3"} aria-labelledby="approval-context">
      <h2 className={styles.sectionTitle} id="approval-context">{approval.serviceName}</h2>
      <p className="font-medium">{draftActionLabels[approval.action]}</p>
      <p className="break-words">{approval.rationale}</p>
      <p className="text-sm text-slate-700">Current account status and company data retention are unverified.</p>
      {approval.evidenceIds.length ? <details className={styles.disclosure + " text-sm"}>
        <summary className="cursor-pointer font-medium">Approved evidence references ({approval.evidenceIds.length})</summary>
        <ul className="mt-2 list-disc pl-5">{approval.evidenceIds.map(id => <li key={id} className="break-all font-mono">{id}</li>)}</ul>
      </details> : <p className="text-sm text-slate-700">No evidence references were included in the approval.</p>}
    </section>
    <form onSubmit={save} className={styles.card + " space-y-4"} aria-label="Request draft">
      <h2 className={styles.sectionTitle}>Draft text</h2>
      <p className="text-sm text-slate-700">Keep the wording within the approved action. Review any destination yourself before sharing.</p>
      {!canSave && <p className="text-sm">Saving is unavailable. You can edit and copy the draft on this page.</p>}
      <label className="block space-y-1">
        <span className="font-medium">Subject</span>
        <input className={field} value={text.subject} maxLength={DRAFT_SUBJECT_MAX} disabled={busy}
          onChange={event => edit("subject", event.target.value)} required />
      </label>
      <label className="block space-y-1">
        <span className="font-medium">Body</span>
        <textarea className={field} rows={10} value={text.body} maxLength={DRAFT_BODY_MAX} disabled={busy}
          onChange={event => edit("body", event.target.value)} required />
      </label>
      <div className="flex flex-wrap gap-2">
        {canSave && <ActionButton variant="primary" disabled={busy || conflict || !valid}>{busy ? "Please wait" : "Save draft"}</ActionButton>}
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {note && <p className={styles.success} role="status">{note}</p>}
    </form>
    <RequestHandoff key={dirty || conflict ? "unreviewed" : saved.draft?.version ?? 0}
      approval={approval} draft={saved.draft} text={text} dirty={dirty} valid={valid}
      blocked={busy || conflict} enabled={canHandoff} simulated={simulated} />
    {conflict && <section className={styles.card + " space-y-3"} aria-label="Conflicting draft">
      {latest ? <>
        <h2 className="text-lg font-semibold">Newer saved draft</h2>
        <p className="break-words font-medium">{getText(latest).subject}</p>
        <p className="whitespace-pre-wrap break-words">{getText(latest).body}</p>
        <div className="flex flex-wrap gap-2">
          <ActionButton type="button" variant="secondary" onClick={() => resolveConflict(true)}>Use saved draft</ActionButton>
          <ActionButton type="button" variant="secondary" onClick={() => resolveConflict(false)}>Keep my edits</ActionButton>
        </div>
      </> : <ActionButton type="button" variant="secondary" onClick={reviewLatest} disabled={busy}>Review saved version</ActionButton>}
    </section>}
  </>;
}

export function RequestDraftEditor({ requestId, canSave, canHandoff, canMonitor, simulated }: {
  requestId: string; canSave: boolean; canHandoff: boolean; canMonitor: boolean; simulated: boolean;
}) {
  const [result, setResult] = useState<RequestDraft>();
  const [error, setError] = useState<number>();
  const [revision, setRevision] = useState(0);
  const [monitoring, setMonitoring] = useState<Monitoring | null>();
  const prepared = monitoring?.request.status === "PREPARED";
  const historicalDraft = monitoring === null && !canMonitor;
  const showDraft = prepared || historicalDraft;

  useEffect(() => {
    const controller = new AbortController();
    void fetchRequestDraft(requestId, undefined, controller.signal)
      .then(data => { if (!controller.signal.aborted) setResult(data); })
      .catch(failure => {
        if (!controller.signal.aborted) setError(failure instanceof DraftRequestError ? failure.status : 503);
      });
    return () => controller.abort();
  }, [requestId, revision]);

  useEffect(() => {
    const controller = new AbortController();
    void loadMonitoring(requestId, simulated, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setMonitoring(data); })
      .catch(() => { if (!controller.signal.aborted) setMonitoring(null); });
    return () => controller.abort();
  }, [requestId, revision, simulated]);

  return <main className={styles.page + " space-y-6"}>
    <header className={styles.masthead + " space-y-3"}>
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/requests" className={styles.actionLink}>Back to request tracker</Link>
        {simulated && <span className="ay-demo-label">Synthetic demo</span>}
      </div>
      <h1>Privacy request draft</h1>
      {monitoring && <StatusLabel>
        {prepared ? "PREPARED / NOT SENT" : monitoring.request.status}
      </StatusLabel>}
      {historicalDraft && result && <p className="text-sm">Current status is unavailable. Showing the approved draft snapshot.</p>}
    </header>
    {result && <div className="space-y-5" hidden={!showDraft}>
      <Editor initial={result} canSave={prepared && canSave} canHandoff={prepared && canHandoff} simulated={simulated} />
    </div>}
    {showDraft && !result && (error ? <div className="space-y-2">
      <p className={styles.error} role="alert">{error === 404 ? "No approved prepared request was found."
        : error === 401 ? "Sign in to review this draft." : "The draft could not be loaded."}</p>
      {error !== 404 && <ActionButton type="button" variant="secondary" onClick={() => { setError(undefined); setRevision(value => value + 1); }}>Retry</ActionButton>}
    </div> : <p className={styles.notice} role="status">Loading draft…</p>)}
    {monitoring === undefined && <p className={styles.notice} role="status">Loading request status…</p>}
    {monitoring === null && canMonitor && <div className="space-y-2">
      <p role="alert">Request monitoring could not be loaded.</p>
      <ActionButton variant="secondary" type="button" onClick={() => { setMonitoring(undefined); setRevision(value => value + 1); }}>Retry request status</ActionButton>
    </div>}
    {monitoring && <RequestMonitoringPanel record={monitoring} onChange={setMonitoring} enabled={canMonitor} simulated={simulated} />}
  </main>;
}
