"use client";

import Link from "next/link";
import { ActionButton, StatusLabel, SurfaceCard } from "@/components/ui/afteryou";
import styles from "../decision-action.module.css";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { loadPreferences, loadServices } from "@/components/preferences/api";
import { isMockApiEnabled } from "@/lib/client/config";
import type { Job, Preferences, Recommendation, Service } from "@/lib/contracts";
import { listRecommendations, readRecommendationJob, startRecommendations, submitRecommendationDecision } from "./api";

const actionLabels: Record<Recommendation["action"], string> = {
  ACCESS: "Review an access request", WITHDRAW_CONSENT: "Review consent withdrawal", REVOKE_PERMISSION: "Review app permissions",
  OPT_OUT: "Review opt-out options", ERASURE: "Review a data erasure request", DELETE_ACCOUNT: "Review account deletion",
  LOCAL_CLEANUP: "Review local browser data", NONE: "Keep under review",
};
const reviewStatus: Record<Recommendation["status"], string> = {
  PROPOSED: "Proposed for review", APPROVED: "Approved", REJECTED: "Rejected",
};

function RecommendationCard({ item, service, protectedService, canDecide, onDecision, simulated }: {
  simulated: boolean;
  item: Recommendation;
  service?: Service;
  protectedService: boolean;
  canDecide: boolean;
  onDecision: (item: Recommendation) => void;
}) {
  const [choice, setChoice] = useState<"approve" | "reject">();
  const [requestId, setRequestId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [decisionError, setDecisionError] = useState(false);
  const inFlight = useRef(false);
  const confirmButton = useRef<HTMLButtonElement>(null);
  const approveButton = useRef<HTMLButtonElement>(null);
  const rejectButton = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef<"approve" | "reject" | undefined>(undefined);
  const allowApproval = Boolean(service) && item.action !== "NONE" && (!protectedService || item.action === "ACCESS");
  const confirmDisabled = saving || (choice === "approve" && !allowApproval);

  useEffect(() => {
    if (choice) {
      confirmButton.current?.focus();
    } else if (returnFocus.current) {
      (returnFocus.current === "approve" ? approveButton : rejectButton).current?.focus();
      returnFocus.current = undefined;
    }
  }, [choice]);

  async function confirmDecision() {
    if (!choice || !canDecide || item.status !== "PROPOSED" || confirmDisabled || inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setDecisionError(false);
    try {
      const result = await submitRecommendationDecision(item.id, choice);
      const approved = choice === "approve";
      if (result.recommendation.id !== item.id || result.recommendation.status !== (approved ? "APPROVED" : "REJECTED") ||
          !result.recommendation.decidedAt || (result.requestId !== null) !== approved) throw new Error("Unexpected decision");
      setRequestId(result.requestId);
      onDecision(result.recommendation);
      setChoice(undefined);
    } catch {
      setDecisionError(true);
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <SurfaceCard className="min-w-0 space-y-3">
      <div className="flex flex-wrap gap-2">
        <StatusLabel tone={item.status === "APPROVED" ? "success" : item.status === "REJECTED" ? "warning" : "info"}>{reviewStatus[item.status]}</StatusLabel>
        {simulated && <span className="ay-demo-label">Simulated</span>}
      </div>
      <h3 className={styles.cardTitle}>{actionLabels[item.action]}</h3>
      <p className="break-words text-sm text-slate-700">{service?.name ?? `Service ${item.serviceId}`}</p>
      {protectedService && <p className={styles.warning}>Protected or essential service. Review any consequences for access before changing settings.</p>}
      <p className="break-words">{item.rationale}</p>
      <p className={styles.notice}>Historical evidence leaves current account status and provider retention uncertain.</p>
      {item.evidenceIds.length ? (
        <details className={styles.disclosure + " text-sm"}>
          <summary className="cursor-pointer font-medium">Supporting evidence ({item.evidenceIds.length})</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {item.evidenceIds.map(id => <li key={id} className="break-all font-mono">{id}</li>)}
          </ul>
        </details>
      ) : <p className="text-sm text-slate-700">No evidence links supplied.</p>}
      {canDecide && item.status === "PROPOSED" && (
        <div className={choice ? styles.notice + " space-y-3" : "space-y-3 border-t border-slate-200 pt-3"}>
          {choice ? (
            <>
              <p>{choice === "approve" ? "Approve this action and record a prepared request for later review?" : "Reject this recommendation?"}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={choice === "approve" ? "ay-action ay-action-primary" : "ay-action ay-action-danger"} ref={confirmButton} disabled={confirmDisabled} onClick={confirmDecision}>
                  {choice === "approve" ? "Confirm approval" : "Confirm rejection"}
                </button>
                <ActionButton type="button" variant="secondary" disabled={saving} onClick={() => { returnFocus.current = choice; setChoice(undefined); setDecisionError(false); }}>Cancel</ActionButton>
              </div>
            </>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button type="button" className="ay-action ay-action-primary" ref={approveButton} disabled={!allowApproval} onClick={() => setChoice("approve")}>Approve</button>
              <button type="button" className="ay-action ay-action-danger" ref={rejectButton} onClick={() => setChoice("reject")}>Reject</button>
            </div>
          )}
          {decisionError && <p role="alert" className={styles.error}>The decision could not be confirmed. Retry the same decision or refresh to check its status.</p>}
        </div>
      )}
      {item.status !== "PROPOSED" && (
        <div className="space-y-1 text-sm">
          <p role="status" className="break-words">
            {item.status === "REJECTED" ? "Rejected. No request created."
              : requestId ? `Approved. Prepared request reference: ${requestId}.` : "Approval recorded."}
          </p>
          {requestId && <Link className={styles.actionLink} href={`/requests/${requestId}`}>Review prepared request</Link>}
        </div>
      )}
    </SurfaceCard>
  );
}

export function RecommendationsPanel({ generationEnabled = false, decisionsEnabled = false }: {
  generationEnabled?: boolean; decisionsEnabled?: boolean;
}) {
  const mock = isMockApiEnabled();
  const canGenerate = mock || generationEnabled;
  const canDecide = mock || decisionsEnabled;
  const attempt = useRef<{ id: string; selection: string } | null>(null);
  const [services, setServices] = useState<Service[] | null>();
  const [preferences, setPreferences] = useState<Preferences>();
  const [items, setItems] = useState<Recommendation[]>([]);
  const [decisions, setDecisions] = useState<Record<string, Recommendation>>({});
  const [cursor, setCursor] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [revision, setRevision] = useState(0);
  const [initial, setInitial] = useState(true);
  const [listError, setListError] = useState(false);
  const [moreBusy, setMoreBusy] = useState(false);
  const [starting, setStarting] = useState(false);
  const [job, setJob] = useState<Job>();
  const [jobError, setJobError] = useState("");
  const [pollCount, setPollCount] = useState(0);
  const pending = job?.status === "QUEUED" || job?.status === "RUNNING";

  useEffect(() => {
    let active = true;
    void loadServices(() => !active).then(result => { if (active) setServices(result); }).catch(() => { if (active) setServices(null); });
    void loadPreferences().then(result => { if (active) setPreferences(result); }).catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    void listRecommendations().then(result => {
      if (!active) return;
      setItems(result.items);
      setCursor(result.page.hasMore ? result.page.cursor : null);
      setListError(false);
    }).catch(() => { if (active) setListError(true); }).finally(() => { if (active) setInitial(false); });
    return () => { active = false; };
  }, [revision]);

  useEffect(() => {
    if (!job || !pending || jobError || pollCount >= 20) return;
    let active = true;
    const timer = setTimeout(() => {
      void readRecommendationJob(job.id).then(result => {
        if (!active) return;
        if (result.id !== job.id || result.type !== "RECOMMENDATIONS") throw new Error("Unexpected job");
        setJob(result);
        setPollCount(count => count + 1);
        if (result.status === "SUCCEEDED") setRevision(value => value + 1);
      }).catch(() => { if (active) setJobError("Job status could not be read. Check again before starting another run."); });
    }, Math.min(5000, 1000 * 1.4 ** pollCount));
    return () => { active = false; clearTimeout(timer); };
  }, [job, jobError, pending, pollCount]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canGenerate || starting || pending || !selected.length) return;
    const selection = [...selected].sort().join(",");
    if (!attempt.current || attempt.current.selection !== selection || job?.status === "FAILED" || job?.status === "SUCCEEDED") {
      attempt.current = { id: crypto.randomUUID(), selection };
    }
    const runId = attempt.current.id;
    setStarting(true);
    setJob(undefined);
    setJobError("");
    setPollCount(0);
    try {
      const { job: next } = await startRecommendations(selected, runId);
      if (next.type !== "RECOMMENDATIONS") throw new Error("Unexpected job");
      setJob(next);
      if (next.status === "SUCCEEDED") setRevision(value => value + 1);
    } catch {
      setJobError("The recommendation run could not be confirmed. Retry the same selection to check this run.");
    } finally {
      setStarting(false);
    }
  }

  async function more() {
    if (!cursor || moreBusy) return;
    setMoreBusy(true);
    try {
      const result = await listRecommendations(cursor);
      if (result.page.hasMore && result.page.cursor === cursor) throw new Error("Invalid recommendation pagination");
      setItems(current => [...new Map([...current, ...result.items].map(item => [item.id, item])).values()]);
      setCursor(result.page.hasMore ? result.page.cursor : null);
      setListError(false);
    } catch {
      setListError(true);
    } finally {
      setMoreBusy(false);
    }
  }

  return (
    <main className={styles.page + " space-y-7"}>
      <header className={styles.masthead + " space-y-3"}>
        {mock && <span className="ay-demo-label">Synthetic demo</span>}
        <h1>Privacy recommendations</h1>
        <p>Review options, supporting evidence, and uncertainty before taking any action.</p>
        <p className="text-sm">A recommendation alone never submits a privacy request.</p>
        <Link className={styles.actionLink} href="/preferences">Privacy preferences</Link>
      </header>

      {canGenerate ? (
        <form className={styles.card + " space-y-4"} onSubmit={submit}>
          <fieldset className="min-w-0 space-y-2" disabled={starting || pending}>
            <legend className={styles.cardTitle}>Services to review (up to 10)</legend>
            {services?.map(service => (
              <label className={styles.checkRow} key={service.id}>
                <input type="checkbox" className="mt-1" checked={selected.includes(service.id)}
                  disabled={selected.length >= 10 && !selected.includes(service.id)}
                  onChange={event => setSelected(current => event.target.checked ? [...current, service.id] : current.filter(id => id !== service.id))} />
                <span>{service.name}{service.isEssential || preferences?.protectedServiceIds.includes(service.id) ? " (protected or essential)" : ""}</span>
              </label>
            ))}
            {services === undefined && <p className="text-sm">Loading services…</p>}
            {services === null && <p className="text-sm">Services could not be loaded. {mock && <>Use the <Link href="/mock-smoke" className="underline">synthetic sign-in page</Link> and return here.</>}</p>}
            {services?.length === 0 && <p className="text-sm">No services are available to review.</p>}
          </fieldset>
          <ActionButton variant="primary" disabled={!selected.length || starting || pending}>{mock ? "Generate demo recommendations" : "Generate recommendations"}</ActionButton>
        </form>
      ) : <p className={styles.notice}>Generation is unavailable while recommendation job persistence is being verified.</p>}

      {job && <p className={styles.notice} role="status">{job.status === "SUCCEEDED" ? "Recommendation run completed." : job.status === "FAILED" ? "Recommendation run failed." : `Recommendation job ${job.status.toLowerCase()}.`}</p>}
      {jobError && <p className={styles.error} role="alert">{jobError}</p>}
      {pending && (jobError || pollCount >= 20) && (
        <ActionButton type="button" variant="secondary" onClick={() => { setPollCount(0); setJobError(""); }}>Check job status</ActionButton>
      )}

      <section className="space-y-3" aria-busy={initial || moreBusy}>
        <h2 className={styles.sectionTitle}>Saved recommendations</h2>
        {!canDecide && <p className="text-sm">Approval and rejection are unavailable while decision persistence is being verified.</p>}
        {initial && <p role="status">Loading recommendations…</p>}
        {listError && <div className="space-y-2"><p role="alert">Saved recommendations could not be loaded.</p>
          <ActionButton type="button" variant="secondary" onClick={() => setRevision(value => value + 1)}>Retry list</ActionButton></div>}
        {!initial && !listError && !items.length && <p>No recommendations to review.</p>}
        <div className={styles.grid}>
          {items.map(item => {
            const service = services?.find(service => service.id === item.serviceId);
            return <RecommendationCard key={item.id} simulated={mock} item={decisions[item.id] ?? item} service={service}
              protectedService={Boolean(service?.isEssential || preferences?.protectedServiceIds.includes(item.serviceId))}
              canDecide={canDecide} onDecision={decision => setDecisions(current => ({ ...current, [decision.id]: decision }))} />;
          })}
        </div>
        {cursor && <ActionButton type="button" variant="secondary" disabled={moreBusy} onClick={more}>Load more recommendations</ActionButton>}
      </section>
    </main>
  );
}
