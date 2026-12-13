"use client";

import { ActionButton, StatusLabel, SurfaceCard } from "@/components/ui/afteryou";
import styles from "../decision-action.module.css";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { loadServices } from "@/components/preferences/api";
import { RequestStatus, routes, type PrivacyRequest } from "@/lib/contracts";
import { draftActionLabels } from "@/lib/requests/draft-template";
import { requestStatusLabels } from "@/lib/requests/tracker";


async function fetchPage(status: PrivacyRequest["status"] | null, simulated: boolean, cursor?: string, signal?: AbortSignal) {
  const query = new URLSearchParams({ limit: "20" });
  if (status) query.set("status", status);
  if (cursor) query.set("cursor", cursor);
  const response = await fetch(routes.requests.path + "?" + query, { cache: "no-store", signal });
  if (!response.ok) throw new Error("Request history unavailable");
  const { data, meta } = routes.requests.response.parse(await response.json());
  if (meta.simulated !== simulated || (data.page.hasMore && (!data.page.cursor || data.page.cursor === cursor))) {
    throw new Error("Invalid request history page");
  }
  return data;
}

function RequestResults({ status, simulated, names }: {
  status: PrivacyRequest["status"] | null; simulated: boolean; names: Map<string, string>;
}) {
  const [items, setItems] = useState<PrivacyRequest[]>();
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const moreRequest = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void fetchPage(status, simulated, undefined, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setItems(result.items);
      setCursor(result.page.cursor);
    }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => { controller.abort(); moreRequest.current?.abort(); };
  }, [status, simulated, revision]);

  async function more() {
    if (!cursor || moreRequest.current) return;
    const controller = new AbortController();
    moreRequest.current = controller;
    setBusy(true);
    setError(false);
    try {
      const result = await fetchPage(status, simulated, cursor, controller.signal);
      if (controller.signal.aborted) return;
      setItems(current => [...new Map([...(current ?? []), ...result.items].map(item => [item.id, item])).values()]);
      setCursor(result.page.cursor);
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      if (!controller.signal.aborted) setBusy(false);
      moreRequest.current = null;
    }
  }

  return <section aria-label="Request results" className="space-y-3">
    {error && <div className="space-y-2">
      <p className={styles.error} role="alert">{items ? "The next page could not be loaded." : "Request history could not be loaded."}</p>
      {!items && <ActionButton variant="secondary" type="button" onClick={() => { setError(false); setRevision(value => value + 1); }}>Retry</ActionButton>}
    </div>}
    {!error && items === undefined && <p className={styles.notice} role="status">Loading requests…</p>}
    {items?.length === 0 && <p className={styles.card}>{status ? "No requests match this status." : "No requests yet."}</p>}
    <div className={styles.grid}>
      {items?.map(item => {
        const last = item.timeline.at(-1);
        const action = item.action === "NONE" ? "No action" : draftActionLabels[item.action];
        return <SurfaceCard key={item.id} className="min-w-0 space-y-3">
          <h2 className={styles.cardTitle}>{names.get(item.serviceId) ?? "Service " + item.serviceId}</h2>
          <p>{action}</p>
          <div className="flex flex-wrap gap-2">
            <StatusLabel tone={item.status === "FAILED" ? "danger" : item.status === "UNRESOLVED" ? "warning" : "info"}>{requestStatusLabels[item.status]}</StatusLabel>
            {simulated && <span className="ay-demo-label">Simulated</span>}
          </div>
          {item.submittedAt && <p className="text-sm">Submission USER-REPORTED / UNVERIFIED</p>}
          {last && <p className="text-sm">{last.detail} <time dateTime={last.at}>{last.at}</time></p>}
          <Link className={styles.actionLink} href={"/requests/" + item.id}>View request and activity</Link>
        </SurfaceCard>;
      })}
    </div>
    {cursor && <ActionButton type="button" variant="secondary" onClick={more} disabled={busy}>{busy ? "Loading…" : "Load more requests"}</ActionButton>}
  </section>;
}

export function RequestTracker({ simulated }: { simulated: boolean }) {
  const [status, setStatus] = useState<PrivacyRequest["status"] | null>(null);
  const [names, setNames] = useState(new Map<string, string>());

  useEffect(() => {
    let active = true;
    void loadServices(() => !active).then(services => {
      if (active) setNames(new Map(services.map(service => [service.id, service.name])));
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  return <main className={styles.page + " space-y-6"}>
    <header className={styles.masthead + " space-y-3"}>
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/recommendations" className={styles.actionLink}>Privacy recommendations</Link>
        {simulated && <span className="ay-demo-label">Synthetic demo</span>}
      </div>
      <h1>Privacy request tracker</h1>
      <p>Review approved actions, reported submissions, and recorded company responses.</p>
    </header>
    <label className={styles.card + " flex flex-wrap items-center gap-3"}>
      <span>Status</span>
      <select className={styles.field} value={status ?? ""} onChange={event => {
        const selection = RequestStatus.safeParse(event.target.value);
        setStatus(selection.success ? selection.data : null);
      }}>
        <option value="">All statuses</option>
        {RequestStatus.options.map(value => <option key={value} value={value}>{requestStatusLabels[value]}</option>)}
      </select>
    </label>
    <RequestResults key={status ?? "all"} status={status} simulated={simulated} names={names} />
  </main>;
}
